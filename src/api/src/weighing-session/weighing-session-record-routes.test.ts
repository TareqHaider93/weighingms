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
import type { AuditEvent, AuditEventType } from "../audit/audit-event";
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
    componentCount: 2,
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

/** An audit service that keeps what it was given. */
class RecordingAudit {
  readonly events: {
    type: AuditEventType;
    actorId: string;
    detail: Record<string, unknown>;
  }[] = [];

  async record(
    input: Parameters<
      import("../audit/audit-service").AuditService["record"]
    >[0],
  ): Promise<AuditEvent> {
    this.events.push({
      type: input.type,
      actorId: input.actorId,
      detail: input.detail as Record<string, unknown>,
    });
    return {
      eventId: `event-${String(this.events.length)}`,
      type: input.type,
      actorId: input.actorId,
      detail: input.detail,
      occurredAt: new Date("2026-12-04T09:12:33.000Z"),
    };
  }
}

interface Built {
  app: ReturnType<typeof createApp>;
  authorization: string;
  otherAuthorization: string;
  sessions: InMemoryWeighingSessionRepository;
  records: InMemoryWeighingRecordRepository;
  audit: RecordingAudit;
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
  const records = new InMemoryWeighingRecordRepository();
  const audit = new RecordingAudit();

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
      records,
      audit,
      orgatex,
      orgatexWrite,
      queue: { assertStartable: () => Promise.resolve() },
      clock: { now: () => Date.parse("2026-12-04T09:12:33.000Z") },
      newSessionId: () => "session-1",
      newRecordId: () => "rec-1",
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
    records,
    audit,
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

describe("POST /weighing-session/sessions/:sessionId/confirm", () => {
  it("answers with the record that was written", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    expect(response.status).toBe(200);
    expect(response.body.record.recordId).toBe("rec-1");
    expect(response.body.record.chemicalId).toBe("DYE-4471");
    expect(response.body.record.actualMg).toBe(94_000);
    expect(response.body.record.toleranceMinMg).toBe(93_500);
    expect(response.body.record.toleranceMaxMg).toBe(94_500);
    expect(response.body.record.result).toBe("ACCEPTABLE");
    expect(response.body.record.lot).toBe("2026-0387");
    expect(response.body.record.containerId).toBe("C-12");
    expect(response.body.record.tareMg).toBe(214_000);
    expect(response.body.record.scaleId).toBe("precision");
    expect(response.body.record.operatorId).toBe("op-1");
    expect(response.body.record.confirmedAt).toBe("2026-12-04T09:12:33.000Z");
  });

  it("stores the record before the answer is sent", async () => {
    const { app, authorization, records } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    expect(records.all()).toHaveLength(1);
  });

  it("shows the component as WEIGHED after the confirmation", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    const read = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);
    const component = read.body.session.components.find(
      (entry: { chemicalId: string }) => entry.chemicalId === "DYE-4471",
    );
    expect(component.state).toBe("WEIGHED");
    expect(component.recordId).toBe("rec-1");
  });

  it("creates no second record for a second confirmation", async () => {
    const { app, authorization, records } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });
    await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    expect(records.all()).toHaveLength(1);
  });

  it("answers 409 for a confirmation of a component that already has a record", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);
    await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    // The component is weighed now, so it cannot be selected again.
    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_000 });

    expect(response.status).toBe(409);
  });

  it("writes no record for a refused confirmation", async () => {
    const { app, authorization, records } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/confirm")
      .set("Authorization", authorization)
      .send({ netMg: 94_600 });

    expect(response.status).toBe(422);
    expect(records.all()).toHaveLength(0);
  });
});

describe("POST /weighing-session/sessions/:sessionId/components/:chemicalId/quit", () => {
  it("puts the component back to PENDING", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    expect(response.status).toBe(200);
    const component = response.body.session.components.find(
      (entry: { chemicalId: string }) => entry.chemicalId === "DYE-4471",
    );
    expect(component.state).toBe("PENDING");
  });

  it("resets the measurement", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    expect(response.body.session.measurement).toBeNull();
  });

  it("resets the verification", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    const component = response.body.session.components.find(
      (entry: { chemicalId: string }) => entry.chemicalId === "DYE-4471",
    );
    expect(component.preconditions.identity.state).toBe("UNVERIFIED");
  });

  it("writes no weighing record", async () => {
    const { app, authorization, records } = await build();
    await open(app, authorization);
    await establish(app, authorization);

    await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    expect(records.all()).toHaveLength(0);
  });

  it("writes an ABANDON audit event", async () => {
    const { app, authorization, audit } = await build();
    await open(app, authorization);

    await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    expect(audit.events).toHaveLength(1);
    expect(audit.events[0]?.type).toBe("ABANDON");
  });

  it("does not leave the batch", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    expect(response.body.session.status).toBe("ACTIVE");
    expect(response.body.session.batchId).toBe("B-24187");
  });

  it("answers 409 for a component that is not the active one", async () => {
    const { app, authorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/AUX-0101/quit")
      .set("Authorization", authorization)
      .send();

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("NO_ATTEMPT_TO_QUIT");
  });

  it("answers 404 for an unknown session", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/nope/components/DYE-4471/quit")
      .set("Authorization", authorization)
      .send();

    expect(response.status).toBe(404);
  });

  it("answers 404 for another operator's session", async () => {
    const { app, authorization, otherAuthorization } = await build();
    await open(app, authorization);

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .set("Authorization", otherAuthorization)
      .send();

    expect(response.status).toBe(404);
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-4471/quit")
      .send();

    expect(response.status).toBe(401);
  });
});
