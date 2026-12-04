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
import { createLogger } from "../logging/logger";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type {
  OrgatexBatchSummary,
  OrgatexRecipe,
} from "../orgatex/orgatex-types";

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
  statusRequests: { batchId: string; status: string }[];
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
  const statusRequests: { batchId: string; status: string }[] = [];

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
    async updateBatchStatus(batchId: string, status) {
      statusRequests.push({ batchId, status });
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
    statusRequests,
  };
}

describe("POST /weighing-session/sessions", () => {
  it("opens a session for the signed-in operator and the named batch", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    expect(response.status).toBe(200);
    expect(response.body.session).toMatchObject({
      sessionId: "session-1",
      batchId: "B-24187",
      operatorId: "op-1",
      operatorName: "R. Karim",
      status: "ACTIVE",
      activeChemicalId: null,
      measurement: null,
    });
    expect(response.body.session.components).toHaveLength(2);
  });

  it("asks the outside system to move the batch to WEIGHING", async () => {
    const { app, authorization, statusRequests } = await build();

    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    expect(statusRequests).toEqual([
      { batchId: "B-24187", status: "WEIGHING" },
    ]);
  });

  it("suggests the first pending component in recipe order", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    expect(response.body.suggested.chemicalId).toBe("DYE-1180");
    expect(response.body.active).toBeNull();
  });

  it("returns the existing session for a second start, not a second one", async () => {
    const { app, authorization, sessions } = await build();

    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    const second = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    expect(second.status).toBe(200);
    expect(second.body.session.sessionId).toBe("session-1");
    expect(sessions.all()).toHaveLength(1);
  });

  it("answers 409 with the owner for a batch another operator is weighing", async () => {
    const { app, authorization, otherAuthorization } = await build();

    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    const refused = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", otherAuthorization)
      .send({ batchId: "B-24187" });

    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("SESSION_OWNED_BY_ANOTHER_OPERATOR");
    expect(refused.body.error.details.operatorName).toBe("R. Karim");
  });

  it("answers 400 when the request names no batch", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });

  it("answers 400 for a body that names no batch as a string", async () => {
    const { app, authorization } = await build();

    // A body that carries no batch id at all, or one that is not a string, is refused at the
    // boundary rather than passed on as an empty id.
    const response = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: 1234 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });

  it("answers 400 for a body that is not an object", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .set("Content-Type", "application/json")
      .send("[]");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions")
      .send({ batchId: "B-24187" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("GET /weighing-session/sessions/:sessionId", () => {
  it("returns the session with its components and its suggestion", async () => {
    const { app, authorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    const response = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.session.sessionId).toBe("session-1");
    expect(response.body.suggested.chemicalId).toBe("DYE-1180");
  });

  it("answers 404 for a session that does not exist", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/weighing-session/sessions/session-999")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("SESSION_NOT_FOUND");
  });

  it("answers 404 for a session that belongs to another operator", async () => {
    const { app, authorization, otherAuthorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    const response = await request(app)
      .get("/weighing-session/sessions/session-1")
      .set("Authorization", otherAuthorization);

    expect(response.status).toBe(404);
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).get(
      "/weighing-session/sessions/session-1",
    );

    expect(response.status).toBe(401);
  });
});

describe("POST /weighing-session/sessions/:sessionId/components/:chemicalId/select", () => {
  it("makes the component the only ACTIVE one", async () => {
    const { app, authorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-1181/select")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.session.activeChemicalId).toBe("DYE-1181");
    const active = response.body.session.components.filter(
      (component: { state: string }) => component.state === "ACTIVE",
    );
    expect(active).toHaveLength(1);
    expect(active[0].chemicalId).toBe("DYE-1181");
  });

  it("suggests the next pending component after the selection", async () => {
    const { app, authorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-1180/select")
      .set("Authorization", authorization);

    expect(response.body.suggested.chemicalId).toBe("DYE-1181");
  });

  it("answers 404 for a component that is not in the recipe", async () => {
    const { app, authorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/DYE-9999/select")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("COMPONENT_NOT_FOUND");
  });

  it("answers 404 for a session that does not exist", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/weighing-session/sessions/session-999/components/DYE-1180/select")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("SESSION_NOT_FOUND");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).post(
      "/weighing-session/sessions/session-1/components/DYE-1180/select",
    );

    expect(response.status).toBe(401);
  });

  it("answers 400 when the path names no component", async () => {
    const { app, authorization } = await build();
    await request(app)
      .post("/weighing-session/sessions")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    // An empty path segment carries no id, so the request is refused at the boundary rather than
    // asking the service about a component that was never named.
    const response = await request(app)
      .post("/weighing-session/sessions/session-1/components/%20/select")
      .set("Authorization", authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SESSION_REQUEST");
  });
});

describe("createApp without the weighing session service", () => {
  it("does not expose the route without the service", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app)
      .post("/weighing-session/sessions")
      .send({ batchId: "B-24187" });

    expect(response.status).toBe(404);
  });
});
