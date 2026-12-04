import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuditService } from "../audit/audit-service";
import { InMemoryAuditRepository } from "../audit/testing/in-memory-audit-repository";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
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

function recipe(): OrgatexRecipe {
  return {
    batchId: "B-24187",
    shade: "Teal 4C",
    components: [
      {
        position: 1,
        code: "DYE-1180",
        name: "Blue RSPL",
        kind: "DYE",
        target: 1_240_000 as OrgatexRecipe["components"][number]["target"],
        tolerance: 6_000 as OrgatexRecipe["components"][number]["tolerance"],
        lotNumber: "2026-0387",
      },
      {
        position: 2,
        code: "DYE-1181",
        name: "Red RB",
        kind: "DYE",
        target: 386_000 as OrgatexRecipe["components"][number]["target"],
        tolerance: 2_000 as OrgatexRecipe["components"][number]["tolerance"],
        lotNumber: "2026-0388",
      },
    ],
  };
}

interface Built {
  app: ReturnType<typeof createApp>;
  authorization: string;
  otherAuthorization: string;
  sessions: InMemoryWeighingSessionRepository;
  records: InMemoryWeighingRecordRepository;
  audit: InMemoryAuditRepository;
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
  const auditRepository = new InMemoryAuditRepository();
  const audit = createAuditService({
    repository: auditRepository,
    clock: { now: () => new Date("2026-12-04T09:00:00.000Z") },
  });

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
      clock: { now: () => Date.parse("2026-12-04T09:00:00.000Z") },
      newSessionId: () => "session-1",
      newRecordId: () => "rec-1",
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
    audit: auditRepository,
  };
}

/**
 * A session interrupted mid-weighing: the operator opened the batch, selected the first
 * component, established its preconditions and closed the browser.
 */
async function interrupt(built: Built, authorization: string): Promise<void> {
  await request(built.app)
    .post("/weighing-session/sessions")
    .set("Authorization", authorization)
    .send({ batchId: "B-24187" });
  await request(built.app)
    .post("/weighing-session/sessions/session-1/components/DYE-1180/select")
    .set("Authorization", authorization);
  await request(built.app)
    .post("/weighing-session/sessions/session-1/components/DYE-1180/identity")
    .set("Authorization", authorization)
    .send({ code: "DYE-1180" });
  await request(built.app)
    .post("/weighing-session/sessions/session-1/components/DYE-1180/lot")
    .set("Authorization", authorization)
    .send({ lot: "2026-0387" });
}

describe("POST /weighing-session/sessions/:sessionId/resume", () => {
  it("answers 200 for an interrupted session", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(response.status).toBe(200);
  });

  it("says that it was a resume", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(response.body.resumed).toBe(true);
  });

  it("puts the operator back on the component in progress", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(response.body.active.chemicalId).toBe("DYE-1180");
    expect(response.body.active.state).toBe("ACTIVE");
    expect(response.body.session.activeChemicalId).toBe("DYE-1180");
  });

  it("clears the preconditions of the interrupted attempt", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    const active = response.body.active;
    expect(active.preconditions.identity.state).toBe("UNVERIFIED");
    expect(active.preconditions.lot.state).toBe("UNCONFIRMED");
    expect(active.preconditions.container.state).toBe("UNCONFIRMED");
  });

  it("writes no weighing record", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(built.records.all()).toHaveLength(0);
  });

  it("leaves a confirmed component weighed, with its record", async () => {
    const built = await build();
    await interrupt(built, built.authorization);
    await request(built.app)
      .post("/weighing-session/sessions/session-1/components/DYE-1181/select")
      .set("Authorization", built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(response.body.active.chemicalId).toBe("DYE-1181");
    const first = response.body.session.components.find(
      (component: { chemicalId: string }) =>
        component.chemicalId === "DYE-1180",
    );
    expect(first.state).toBe("PENDING");
  });

  it("answers 409 for a session with nothing in progress", async () => {
    const built = await build();
    await request(built.app)
      .post("/weighing-session/sessions")
      .set("Authorization", built.authorization)
      .send({ batchId: "B-24187" });

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("NO_ATTEMPT_TO_RESUME");
  });

  it("answers 404 for a session that does not exist", async () => {
    const built = await build();

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-999/resume")
      .set("Authorization", built.authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("SESSION_NOT_FOUND");
  });

  it("answers 401 without a signed-in user", async () => {
    const built = await build();

    const response = await request(built.app).post(
      "/weighing-session/sessions/session-1/resume",
    );

    expect(response.status).toBe(401);
  });

  it("answers 400 when the path names no session", async () => {
    const built = await build();

    const response = await request(built.app)
      .post("/weighing-session/sessions/%20/resume")
      .set("Authorization", built.authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });

  it("lets a different operator resume the batch", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.otherAuthorization);

    expect(response.status).toBe(200);
    expect(response.body.handedOver).toBe(true);
    expect(response.body.session.operatorId).toBe("op-2");
  });

  it("names the previous operator when the session changed hands", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.otherAuthorization);

    expect(response.body.previousOperatorId).toBe("op-1");
    expect(response.body.previousOperatorName).toBe("R. Karim");
  });

  it("names no previous operator when nobody changed", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(response.body.handedOver).toBe(false);
    expect(response.body.previousOperatorId).toBeUndefined();
    expect(response.body.previousOperatorName).toBeUndefined();
  });

  it("leaves the start route refusing a batch another operator is weighing", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    const response = await request(built.app)
      .post("/weighing-session/sessions")
      .set("Authorization", built.otherAuthorization)
      .send({ batchId: "B-24187" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SESSION_OWNED_BY_ANOTHER_OPERATOR");
  });

  it("has no path that changes a component's scale", async () => {
    const built = await build();

    const paths = (built.app.router.stack as { route?: { path: string } }[])
      .map((layer) => layer.route?.path)
      .filter((path): path is string => path !== undefined);

    expect(paths.some((path) => path.includes("scale"))).toBe(false);
  });
});

describe("the RESUME audit event", () => {
  it("is written when the resume is accepted", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    const events = built.audit.all();
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("RESUME");
  });

  it("names the resuming operator as the actor", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.otherAuthorization);

    expect(built.audit.all()[0]?.actorId).toBe("op-2");
  });

  it("names the previous operator when the session changed hands", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.otherAuthorization);

    expect(built.audit.all()[0]?.detail["previousOperatorId"]).toBe("op-1");
  });

  it("names no previous operator when nobody changed", async () => {
    const built = await build();
    await interrupt(built, built.authorization);

    await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(built.audit.all()[0]?.detail["previousOperatorId"]).toBeUndefined();
  });

  it("is not written for a refused resume", async () => {
    const built = await build();
    await request(built.app)
      .post("/weighing-session/sessions")
      .set("Authorization", built.authorization)
      .send({ batchId: "B-24187" });

    await request(built.app)
      .post("/weighing-session/sessions/session-1/resume")
      .set("Authorization", built.authorization);

    expect(built.audit.all()).toHaveLength(0);
  });
});
