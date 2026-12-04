import {
  createScaleProfile,
  createScaleSelectionRule,
  quantityFromMilligrams,
} from "@weighingms/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import type { RuleConfiguration } from "../configuration/configuration-service";
import { createLogger } from "../logging/logger";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type {
  OrgatexBatchSummary,
  OrgatexRecipe,
} from "../orgatex/orgatex-types";

import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import { createWeighingSessionService } from "./weighing-session-service";

const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

const HEAVY_DUTY = createScaleProfile({
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1000,
  displayDecimals: 3,
});

function batch(): OrgatexBatchSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 2,
    status: "RELEASED",
  };
}

/** Yellow RGB: 94.0 g ± 0.5 g, and Soda Ash: 1.500 kg ± 7.5 g. */
function recipe(): OrgatexRecipe {
  return {
    batchId: "B-24187",
    shade: "Teal 4C",
    components: [
      {
        position: 1,
        code: "DYE-4471",
        name: "Remazol Yellow RGB",
        kind: "DYE",
        target: quantityFromMilligrams(94_000),
        tolerance: quantityFromMilligrams(500),
        lotNumber: "2026-0387",
      },
      {
        position: 2,
        code: "AUX-0101",
        name: "Soda Ash",
        kind: "AUXILIARY",
        target: quantityFromMilligrams(1_500_000),
        tolerance: quantityFromMilligrams(7_500),
        lotNumber: "2026-0155",
      },
    ],
  };
}

function configuration(): RuleConfiguration {
  return {
    scaleSelection: createScaleSelectionRule({
      thresholdMg: 3_000_000,
      atOrBelow: PRECISION,
      above: HEAVY_DUTY,
    }),
    approachingPercentageBasisPoints: 1000,
    scales: [],
  };
}

interface Built {
  app: ReturnType<typeof createApp>;
  authorization: string;
  otherAuthorization: string;
  sessions: InMemoryWeighingSessionRepository;
}

async function build(): Promise<Built> {
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  await operators.save({
    operatorId: "op-2",
    name: "S. Rahman",
    badgeId: "B-1002",
    role: "OPERATOR",
    pinHash: await hasher.hash("4822"),
    active: true,
  });

  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-04T09:00:00.000Z")),
    sessionTtlMinutes: 480,
  });

  const sessions = new InMemoryWeighingSessionRepository();

  const orgatex: OrgatexPort = {
    async getAllBatches() {
      return [batch()];
    },
    async getReleasedBatches() {
      return [batch()];
    },
    async getRecipe() {
      return recipe();
    },
  };
  const orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus"> = {
    async updateBatchStatus() {
      // The status request is not this harness's business.
    },
  };

  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    weighingSession: createWeighingSessionService({
      sessions,
      orgatex,
      orgatexWrite,
      queue: { assertStartable: () => Promise.resolve() },
      clock: { now: () => Date.parse("2026-12-04T09:00:00.000Z") },
      newSessionId: () => "session-1",
      containers: {
        async lookup() {
          return {
            containerId: "C-12",
            type: "BUCKET" as const,
            tag: "CT-C-12",
            tareMg: quantityFromMilligrams(214_000),
          };
        },
      },
      configuration: {
        async getRuleConfiguration() {
          return configuration();
        },
      },
      scales: {
        async getConfirmationGate(scaleId: string) {
          return {
            scaleId,
            canConfirm: true,
            reasons: [],
            message: "",
            scaleName: "Precision Scale",
          };
        },
        async attemptConfirmation(scaleId: string) {
          return {
            scaleId,
            canConfirm: true,
            reasons: [],
            message: "",
            scaleName: "Precision Scale",
          };
        },
      },
    }),
  });

  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const otherSignIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1002", pin: "4822" });

  return {
    app,
    authorization: `Bearer ${(signIn.body as { token: string }).token}`,
    otherAuthorization: `Bearer ${(otherSignIn.body as { token: string }).token}`,
    sessions,
  };
}

/** Opens a session and makes Yellow RGB the active component. */
async function open(
  app: ReturnType<typeof createApp>,
  authorization: string,
): Promise<void> {
  await request(app)
    .post("/weighing-session/sessions")
    .set("Authorization", authorization)
    .send({ batchId: "B-24187" });
  await request(app)
    .post("/weighing-session/sessions/session-1/components/DYE-4471/select")
    .set("Authorization", authorization)
    .send();
}

describe("GET /weighing-session/sessions/:sessionId/overshoot", () => {
  it("reports the surplus of 96.4 g for a 94.0 g target", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.state.isOvershooting).toBe(true);
    expect(response.body.state.surplus).toEqual({
      amountMg: 2_400,
      percentOfTarget: 2.55,
    });
    expect(response.body.state.netMg).toBe(96_400);
  });

  it("reports the band of the active component", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", authorization);

    expect(response.body.targetMg).toBe(94_000);
    expect(response.body.toleranceMg).toBe(500);
    expect(response.body.minMg).toBe(93_500);
    expect(response.body.maxMg).toBe(94_500);
    expect(response.body.scaleId).toBe("precision");
  });

  it("reports no surplus for a reading inside the band", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 94_000 })
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.state.isOvershooting).toBe(false);
    expect(response.body.state.surplus).toBeNull();
  });

  it("returns to ACCEPTABLE when the weight comes back into range", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 94_100 })
      .set("Authorization", authorization);

    expect(response.body.state.classification).toBe("ACCEPTABLE");
    expect(response.body.state.surplus).toBeNull();
  });

  it("answers with the session's own facts when no reading is given", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.state.classification).toBeNull();
    expect(response.body.state.surplus).toBeNull();
    expect(response.body.targetMg).toBe(94_000);
  });

  it("changes no other component's target", async () => {
    const { app, authorization, sessions } = await build();
    await open(app, authorization);

    await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", authorization);

    const stored = await sessions.findById("session-1");
    const other = stored?.components.find(
      (component) => component.chemicalId === "AUX-0101",
    );
    expect(other?.targetMg).toBe(1_500_000);
    expect(other?.state).toBe("PENDING");
  });

  it("is not cached", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", authorization);

    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("answers 400 for a reading that is not a whole number of milligrams", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: "96.4" })
      .set("Authorization", authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_WEIGHT");
  });

  it("answers 400 for a negative reading", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: -1 })
      .set("Authorization", authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_WEIGHT");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 });

    expect(response.status).toBe(401);
  });

  it("answers 404 for an unknown session", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/weighing-session/sessions/nope/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
  });

  it("answers 404 for another operator's session", async () => {
    const { app, authorization, otherAuthorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/overshoot")
      .query({ netMg: 96_400 })
      .set("Authorization", otherAuthorization);

    expect(response.status).toBe(404);
  });

  it("has no route that changes a component's target", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    // Every route of the module, so the assertion covers the whole surface and not one path. An
    // overshoot changes no other component's target, and this module holds no route that could.
    const routes = (
      app.router.stack as unknown as {
        route?: { path: string; methods: Record<string, boolean> };
      }[]
    )
      .map((layer) => layer.route)
      .filter((route) => route !== undefined);

    const paths = routes.map((route) => route.path);
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((path) => path.includes("target"))).toHaveLength(0);
    expect(paths.filter((path) => path.includes("recalculate"))).toHaveLength(
      0,
    );
    expect(paths.filter((path) => path.includes("compensate"))).toHaveLength(0);
  });
});
