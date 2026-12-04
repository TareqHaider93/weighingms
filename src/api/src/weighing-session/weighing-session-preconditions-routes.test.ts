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

import { InMemoryWeighingRecordRepository } from "./testing/in-memory-weighing-record-repository";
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
    componentCount: 1,
    status: "RELEASED",
  };
}

/** Yellow RGB: 94.0 g ± 0.5 g, lot 2026-0387. */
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
      // The station always has a record store: a confirmation writes the weighing record before
      // the component is reported as weighed (bolt 023).
      records: new InMemoryWeighingRecordRepository(),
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

/** Establishes every precondition of the active component. */
async function establish(
  app: ReturnType<typeof createApp>,
  authorization: string,
): Promise<void> {
  await request(app)
    .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
    .set("Authorization", authorization)
    .send({ code: "DYE-4471" });
  await request(app)
    .post("/weighing-session/sessions/session-1/components/DYE-4471/lot")
    .set("Authorization", authorization)
    .send({ lot: "2026-0387" });
  await request(app)
    .post("/weighing-session/sessions/session-1/components/DYE-4471/container")
    .set("Authorization", authorization)
    .send({ containerId: "C-12" });
}

describe("POST /weighing-session/sessions/:sessionId/components/:chemicalId/identity", () => {
  it("verifies the identity when the component's own barcode is scanned", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
      .set("Authorization", authorization)
      .send({ code: "DYE-4471" });

    expect(response.status).toBe(200);
    expect(response.body.active.preconditions.identity).toEqual({
      state: "VERIFIED",
      verifiedChemicalId: "DYE-4471",
    });
  });

  it("answers 422 for a scan of a different chemical", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
      .set("Authorization", authorization)
      .send({ code: "DYE-1180" });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("IDENTITY_MISMATCH");
  });

  it("leaves the identity unverified after a mismatch", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
      .set("Authorization", authorization)
      .send({ code: "DYE-1180" });

    const read = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);
    expect(read.body.active.preconditions.identity.state).toBe("UNVERIFIED");
  });

  it("answers 400 for a body that names no code", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
      .set("Authorization", authorization)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
      .send({ code: "DYE-4471" });

    expect(response.status).toBe(401);
  });

  it("answers 404 for an unknown session", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/nope/components/DYE-4471/identity")
      .set("Authorization", authorization)
      .send({ code: "DYE-4471" });

    expect(response.status).toBe(404);
  });

  it("answers 404 for another operator's session", async () => {
    const { app, authorization, otherAuthorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/identity")
      .set("Authorization", otherAuthorization)
      .send({ code: "DYE-4471" });

    expect(response.status).toBe(404);
  });
});

describe("POST /weighing-session/sessions/:sessionId/components/:chemicalId/lot", () => {
  it("confirms the lot", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/lot")
      .set("Authorization", authorization)
      .send({ lot: "2026-0387" });

    expect(response.status).toBe(200);
    expect(response.body.active.preconditions.lot).toEqual({
      state: "CONFIRMED",
      lot: "2026-0387",
    });
  });

  it("shows the proposed lot so the operator can confirm it", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const read = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);

    expect(read.body.active.proposedLot).toBe("2026-0387");
    expect(read.body.active.preconditions.lot.state).toBe("UNCONFIRMED");
  });

  it("answers 400 for a body that names no lot", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/lot")
      .set("Authorization", authorization)
      .send({});

    expect(response.status).toBe(400);
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/lot")
      .send({ lot: "2026-0387" });

    expect(response.status).toBe(401);
  });
});

describe("POST /weighing-session/sessions/:sessionId/components/:chemicalId/container", () => {
  it("confirms the container with its tare", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post(
        "/weighing-session/sessions/session-1/components/DYE-4471/container",
      )
      .set("Authorization", authorization)
      .send({ containerId: "C-12" });

    expect(response.status).toBe(200);
    expect(response.body.active.preconditions.container).toEqual({
      state: "CONFIRMED",
      containerId: "C-12",
      tag: "CT-C-12",
      type: "BUCKET",
      tareMg: 214_000,
    });
  });

  it("accepts the container's tag", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post(
        "/weighing-session/sessions/session-1/components/DYE-4471/container",
      )
      .set("Authorization", authorization)
      .send({ tag: "CT-C-12" });

    expect(response.status).toBe(200);
    expect(response.body.active.preconditions.container.containerId).toBe(
      "C-12",
    );
  });

  it("answers 400 for a body that names no container", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post(
        "/weighing-session/sessions/session-1/components/DYE-4471/container",
      )
      .set("Authorization", authorization)
      .send({});

    expect(response.status).toBe(400);
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post(
        "/weighing-session/sessions/session-1/components/DYE-4471/container",
      )
      .send({ containerId: "C-12" });

    expect(response.status).toBe(401);
  });
});

describe("GET /weighing-session/sessions/:sessionId/gate", () => {
  it("reports the scale the rule selected", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/gate")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.scaleId).toBe("precision");
    expect(response.body.scaleName).toBe("Precision Scale");
  });

  it("names the conditions that are missing", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/gate")
      .set("Authorization", authorization);

    expect(response.body.canConfirm).toBe(false);
    expect(response.body.reasons).toEqual([
      "IDENTITY_UNVERIFIED",
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
    ]);
  });

  it("reports that nothing is missing when everything holds", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1/gate")
      .set("Authorization", authorization);

    expect(response.body.canConfirm).toBe(true);
    expect(response.body.reasons).toEqual([]);
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).get(
      "/weighing-session/sessions/session-1/gate",
    );

    expect(response.status).toBe(401);
  });
});

describe("POST /weighing-session/sessions/:sessionId/confirm", () => {
  it("accepts a confirmation when everything holds", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    expect(response.status).toBe(200);
    expect(response.body.accepted).toBe(true);
  });

  it("refuses a direct confirmation of 94.6 g for Yellow RGB", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_600 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("WEIGHT_OUT_OF_TOLERANCE");
  });

  it("refuses a reading of 93.4 g", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 93_400 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("WEIGHT_OUT_OF_TOLERANCE");
  });

  it("accepts the reading on the tolerance boundary", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_500 });

    expect(response.status).toBe(200);
  });

  it("names every missing condition in the refusal", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_600 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("CONFIRMATION_REFUSED");
    expect(response.body.error.details.reasons).toEqual([
      "IDENTITY_UNVERIFIED",
      "LOT_UNCONFIRMED",
      "CONTAINER_UNCONFIRMED",
      "WEIGHT_OUT_OF_TOLERANCE",
    ]);
  });

  it("refuses a confirmation that names the Heavy-Duty Scale", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000, scaleId: "heavy-duty" });

    expect(response.status).toBe(422);
    expect(response.body.error.details.reasons).toEqual(["WRONG_SCALE"]);
  });

  it("accepts a confirmation that names the selected scale", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000, scaleId: "precision" });

    expect(response.status).toBe(200);
  });

  it("answers 400 for a reading that is not a whole number of milligrams", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94.5 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_WEIGHT");
  });

  it("answers 400 for a body that names no reading", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_WEIGHT");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .send({ netMg: 94_000 });

    expect(response.status).toBe(401);
  });

  it("answers 404 for another operator's session", async () => {
    const { app, authorization, otherAuthorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", otherAuthorization)
      .send({ netMg: 94_000 });

    expect(response.status).toBe(404);
  });
});

describe("the scale of a component", () => {
  it("is chosen by the rule and cannot be changed by a request", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    // Every route of the module, so the assertion covers the whole surface and not one path.
    const routes = (
      app.router.stack as unknown as {
        route?: { path: string; methods: Record<string, boolean> };
      }[]
    )
      .map((layer) => layer.route)
      .filter((route) => route !== undefined);

    const paths = routes.map((route) => route.path);
    expect(paths).not.toContain(
      "/sessions/:sessionId/components/:chemicalId/scale",
    );
    expect(paths.filter((path) => path.includes("scale"))).toHaveLength(0);
  });

  it("is the Precision Scale for Yellow RGB", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);

    expect(response.body.selectedScale.id).toBe("precision");
    expect(response.body.selectedScale.name).toBe("Precision Scale");
  });

  it("is not a field of the component", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);

    expect(response.body.active.scaleId).toBeUndefined();
    expect(response.body.active.scale).toBeUndefined();
  });
});
