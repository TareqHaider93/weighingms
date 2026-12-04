import {
  createScaleProfile,
  createScaleSelectionRule,
  quantityFromMilligrams,
} from "@weighingms/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import type { AuditEvent } from "../audit/audit-event";
import type { AuditService } from "../audit/audit-service";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createSupervisorAuthorizer } from "../auth/supervisor-authorization";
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

/** Yellow RGB: 94.0 g ± 0.5 g, lot 2026-0387. A second component, so the "not active" case is real. */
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
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        target: quantityFromMilligrams(24_000_000),
        tolerance: quantityFromMilligrams(120_000),
        lotNumber: "2026-0112",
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
  events: AuditEvent[];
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
  await operators.save({
    operatorId: "sup-1",
    name: "S. Rahman",
    badgeId: "B-2001",
    role: "SUPERVISOR",
    pinHash: await hasher.hash("7391"),
    active: true,
  });

  const clock = new TestClock(new Date("2026-12-04T09:00:00.000Z"));
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock,
    sessionTtlMinutes: 480,
  });
  const supervisorAuthorizer = createSupervisorAuthorizer({
    operators,
    hasher,
    clock,
  });

  const sessions = new InMemoryWeighingSessionRepository();
  const events: AuditEvent[] = [];

  const audit: AuditService = {
    async record(input) {
      const event: AuditEvent = {
        eventId: `event-${String(events.length + 1)}`,
        type: input.type,
        actorId: input.actorId,
        ...(input.sessionId === undefined
          ? {}
          : { sessionId: input.sessionId }),
        detail: input.detail,
        occurredAt: new Date("2026-12-04T09:30:00.000Z"),
      };
      events.push(event);
      return event;
    },
    async query() {
      return [...events].reverse();
    },
  };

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
    audit,
    weighingSession: createWeighingSessionService({
      sessions,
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
      supervisorAuthorizer,
      audit,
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
    events,
  };
}

/** Opens a session, makes Yellow RGB active and establishes every precondition. */
async function ready(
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

const OVERRIDE = {
  badgeId: "B-2001",
  pin: "7391",
  reason: "Customer approved the short weight",
  netMg: 92_000,
};

const URL = "/weighing-session/sessions/session-1/components/DYE-4471/override";

describe("POST /weighing-session/sessions/:sessionId/components/:chemicalId/override", () => {
  it("answers 401 without a token", async () => {
    const { app } = await build();

    const response = await request(app).post(URL).send(OVERRIDE);

    expect(response.status).toBe(401);
  });

  it("answers 200 with the result OVERRIDDEN for a valid supervisor PIN", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.status).toBe(200);
    expect(response.body.accepted).toBe(true);
    expect(response.body.result).toBe("OVERRIDDEN");
  });

  it("carries the supervisor, the reason, the time and the reading", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.body.override).toEqual({
      supervisorId: "sup-1",
      supervisorName: "S. Rahman",
      reason: "Customer approved the short weight",
      authorizedAt: "2026-12-04T09:00:00.000Z",
      netMg: 92_000,
    });
  });

  it("shows the component as OVERRIDDEN in the session", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    const session = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);

    expect(session.body.active.state).toBe("OVERRIDDEN");
    expect(session.body.active.override.netMg).toBe(92_000);
  });

  it("answers 403 for an operator's PIN", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, badgeId: "B-1001", pin: "4821" });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("SUPERVISOR_AUTHORIZATION_REFUSED");
  });

  it("answers 403 for a wrong PIN", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, pin: "0000" });

    expect(response.status).toBe(403);
  });

  it("answers 403 for an unknown badge", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, badgeId: "B-9999" });

    expect(response.status).toBe(403);
  });

  it("answers 400 for a body that names no reason", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ badgeId: "B-2001", pin: "7391", netMg: 92_000 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });

  it("answers 400 for a blank reason", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, reason: "   " });

    expect(response.status).toBe(400);
  });

  it("answers 400 for a body that names no PIN", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ badgeId: "B-2001", reason: "because", netMg: 92_000 });

    expect(response.status).toBe(400);
  });

  it("answers 400 for a reading that is not a whole number of milligrams", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, netMg: 92_000.5 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_WEIGHT");
  });

  it("answers 404 for an unknown session", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/nope/components/DYE-4471/override")
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("SESSION_NOT_FOUND");
  });

  it("answers 404 for another operator's session", async () => {
    const { app, authorization, otherAuthorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", otherAuthorization)
      .send(OVERRIDE);

    expect(response.status).toBe(404);
  });

  it("answers 409 for a component that is not the active one", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/AUX-0101/override")
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("COMPONENT_NOT_ACTIVE");
  });

  it("answers 404 for a component that is not in the recipe", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-1180/override")
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("COMPONENT_NOT_FOUND");
  });

  it("answers 409 for a component that is already overridden", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);
    await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("OVERRIDE_NOT_PENDING");
  });

  it("answers 422 for a reading within the tolerance", async () => {
    const { app, authorization } = await build();
    await ready(app, authorization);

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, netMg: 94_000 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("OVERRIDE_NOT_ALLOWED");
  });

  it("answers 422 when the identity has not been verified", async () => {
    const { app, authorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/select")
      .set("Authorization", authorization)
      .send();

    const response = await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(response.status).toBe(422);
    expect(response.body.error.details.reasons).toContain(
      "IDENTITY_UNVERIFIED",
    );
  });

  it("leaves the component untouched when the attempt is refused", async () => {
    const { app, authorization, sessions } = await build();
    await ready(app, authorization);

    await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, badgeId: "B-1001", pin: "4821" });

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.state).toBe("ACTIVE");
    expect(stored?.components[0]?.override).toBeNull();
  });

  it("writes an OVERRIDE audit event", async () => {
    const { app, authorization, events } = await build();
    await ready(app, authorization);

    await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send(OVERRIDE);

    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("OVERRIDE");
    expect(events[0]?.actorId).toBe("sup-1");
  });

  it("writes no audit event for a refused attempt", async () => {
    const { app, authorization, events } = await build();
    await ready(app, authorization);

    await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, badgeId: "B-1001", pin: "4821" });

    expect(events).toHaveLength(0);
  });

  it("never records a refused attempt as acceptable", async () => {
    const { app, authorization, sessions, events } = await build();
    await ready(app, authorization);

    await request(app)
      .post(URL)
      .set("Authorization", authorization)
      .send({ ...OVERRIDE, badgeId: "B-1001", pin: "4821" });

    const stored = await sessions.findById("session-1");
    expect(stored?.components[0]?.state).not.toBe("WEIGHED");
    expect(stored?.components[0]?.state).not.toBe("OVERRIDDEN");
    expect(events).toHaveLength(0);
  });

  it("does not change the scale of a component", async () => {
    const { app } = await build();

    // Every route of the module, so the assertion covers the whole surface and not one path.
    const routes = (
      app.router.stack as unknown as {
        route?: { path: string; methods: Record<string, boolean> };
      }[]
    )
      .map((layer) => layer.route)
      .filter((route) => route !== undefined);

    const paths = routes.map((route) => route.path);
    expect(paths.filter((path) => path.includes("scale"))).toHaveLength(0);
  });
});
