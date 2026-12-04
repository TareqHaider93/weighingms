import { WeightClassification } from "@weighingms/shared";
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
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import type { PrintJobService } from "../tickets/print-job-service";
import type { WritebackService } from "../writeback/writeback-service";

import { InMemoryWeighingRecordRepository } from "./testing/in-memory-weighing-record-repository";
import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import { createWeighingRecord, type WeighingRecord } from "./weighing-record";
import { createCompletionService } from "./weighing-session-completion-service";
import { createWeighingSessionCompletionRouter } from "./weighing-session-completion-routes";
import type { WeighingSessionCompletionService } from "./weighing-session-completion-service";
import { startSession, type WeighingSession } from "./weighing-session";

const COMPLETED_AT = "2026-12-04T09:41:00.000Z";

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

/** A session of one component, already weighed. */
function session(): WeighingSession {
  const started = startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: { operatorId: "op-1", operatorName: "R. Karim" },
    startedAt: "2026-12-04T09:15:00.000Z",
    components: [
      {
        chemicalId: "DYE-1180",
        name: "Blue RSPL",
        kind: "DYE",
        sequence: 1,
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        proposedLot: "2026-0387",
      },
    ],
  });
  return {
    ...started,
    components: started.components.map((component) => ({
      ...component,
      state: "WEIGHED" as const,
      recordId: "rec-DYE-1180",
    })),
  };
}

/** The record of the session's one component. */
function records(): WeighingRecord[] {
  return [
    createWeighingRecord("rec-DYE-1180", {
      sessionId: "session-1",
      batchId: "B-24187",
      recipeId: "B-24187",
      recipeName: "Teal 4C",
      chemicalId: "DYE-1180",
      chemicalName: "Blue RSPL",
      targetMg: 1_240_000,
      actualMg: 1_240_000,
      toleranceMinMg: 1_234_000,
      toleranceMaxMg: 1_246_000,
      scaleId: "heavy-duty",
      scaleName: "Heavy-Duty Scale",
      result: WeightClassification.ACCEPTABLE,
      lot: "2026-0387",
      containerId: "C-12",
      containerTag: "CT-C-12",
      tareMg: 214_000,
      operatorId: "op-1",
      operatorName: "R. Karim",
      confirmedAt: "2026-12-04T09:20:00.000Z",
      override: null,
    }),
  ];
}

interface Built {
  readonly app: ReturnType<typeof createApp>;
  readonly authorization: string;
  readonly sessions: InMemoryWeighingSessionRepository;
}

interface Options {
  /** When true, the write-back throws. */
  readonly writebackFails?: boolean;
  /** When true, the printer throws. */
  readonly printFails?: boolean;
  /** When true, no session is stored. */
  readonly withoutSession?: boolean;
  /** When true, the component is still outstanding. */
  readonly outstanding?: boolean;
}

async function build(options: Options = {}): Promise<Built> {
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

  const clock = new TestClock(new Date("2026-12-04T09:00:00.000Z"));
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock,
    sessionTtlMinutes: 480,
  });

  const sessions = new InMemoryWeighingSessionRepository();
  if (options.withoutSession !== true) {
    const theSession = session();
    await sessions.save(
      options.outstanding === true
        ? {
            ...theSession,
            components: theSession.components.map((component) => ({
              ...component,
              state: "PENDING" as const,
              recordId: null,
            })),
          }
        : theSession,
    );
  }

  const recordStore = new InMemoryWeighingRecordRepository();
  for (const record of records()) {
    await recordStore.append(record);
  }

  const writeback: Pick<
    WritebackService,
    "postConsumption" | "getWritebackState"
  > = {
    async postConsumption(_sessionId, posting) {
      if (options.writebackFails === true) {
        throw new Error("OrgaTEX is down");
      }
      return {
        batchId: posting.batchId,
        state: "CONFIRMED",
        confirmedAt: new Date(COMPLETED_AT),
        idempotencyKey: "key-1",
      };
    },
    async getWritebackState() {
      return null;
    },
  };

  const tickets: Pick<PrintJobService, "print" | "listJobs"> = {
    async print(summary) {
      if (options.printFails === true) {
        throw new Error("the printer is down");
      }
      return {
        batchId: summary.batchId,
        state: "PRINTED",
        idempotencyKey: "print-key-1",
        isReprint: false,
        printedAt: new Date(COMPLETED_AT),
        ticket: {
          batchId: summary.batchId,
          orderNumber: summary.orderNumber,
          machine: summary.machine,
          shade: summary.shade,
          date: summary.date,
          operator: summary.operator,
          statusLine: "All within tolerance",
          barcode: summary.batchId,
          isReprint: false,
          components: [],
          fullNames: [],
        },
      };
    },
    async listJobs() {
      return [];
    },
  };

  const orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus"> = {
    async updateBatchStatus() {
      // The status request is not this harness's business.
    },
  };

  const orgatex: Pick<OrgatexPort, "getAllBatches"> = {
    async getAllBatches() {
      return [batch()];
    },
  };

  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    weighingSessionCompletion: createCompletionService({
      sessions,
      records: recordStore,
      writeback,
      tickets,
      orgatexWrite,
      orgatex,
      clock: { now: () => Date.parse(COMPLETED_AT) },
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
    }),
  });

  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });

  return {
    app,
    authorization: `Bearer ${(signIn.body as { token: string }).token}`,
    sessions,
  };
}

const COMPLETE_URL = "/weighing-session/sessions/session-1/complete";
const SUMMARY_URL = "/weighing-session/sessions/session-1/summary";
const BATCH_SUMMARY_URL = "/weighing-session/batches/B-24187/summary";

describe("POST /weighing-session/sessions/:sessionId/complete", () => {
  it("answers 401 without a token", async () => {
    const { app } = await build();

    const response = await request(app).post(COMPLETE_URL);

    expect(response.status).toBe(401);
  });

  it("answers 200 for a finished batch", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
  });

  it("completes the session", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.body.session.status).toBe("COMPLETED");
  });

  it("carries the summary", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.body.summary.components).toHaveLength(1);
    expect(response.body.summary.totalDispensedMg).toBe(1_240_000);
  });

  it("carries the write-back's and the print's own state", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.body.writeback.state).toBe("CONFIRMED");
    expect(response.body.print.state).toBe("PRINTED");
  });

  it("answers 404 for an unknown session", async () => {
    const { app, authorization } = await build({ withoutSession: true });

    const response = await request(app)
      .post("/weighing-session/sessions/nope/complete")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("SESSION_NOT_FOUND");
  });

  it("answers 409 for a batch that is not finished", async () => {
    const { app, authorization } = await build({ outstanding: true });

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SESSION_NOT_COMPLETABLE");
  });

  it("still completes the batch when the outside system is down", async () => {
    const { app, authorization } = await build({ writebackFails: true });

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.writeback.state).toBe("PENDING");
  });

  it("still completes the batch when the printer is down", async () => {
    const { app, authorization } = await build({ printFails: true });

    const response = await request(app)
      .post(COMPLETE_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.print.state).toBe("FAILED");
  });
});

describe("GET /weighing-session/sessions/:sessionId/summary", () => {
  it("answers 401 without a token", async () => {
    const { app } = await build();

    const response = await request(app).get(SUMMARY_URL);

    expect(response.status).toBe(401);
  });

  it("answers 200 for a completed session", async () => {
    const { app, authorization } = await build();
    await request(app).post(COMPLETE_URL).set("Authorization", authorization);

    const response = await request(app)
      .get(SUMMARY_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
  });

  it("shows the required, the actual and the status of each component", async () => {
    const { app, authorization } = await build();
    await request(app).post(COMPLETE_URL).set("Authorization", authorization);

    const response = await request(app)
      .get(SUMMARY_URL)
      .set("Authorization", authorization);

    const component = response.body.components[0];
    expect(component.targetMg).toBe(1_240_000);
    expect(component.actualMg).toBe(1_240_000);
    expect(component.status).toBe("WEIGHED");
  });

  it("shows the total, the elapsed time and the operator", async () => {
    const { app, authorization } = await build();
    await request(app).post(COMPLETE_URL).set("Authorization", authorization);

    const response = await request(app)
      .get(SUMMARY_URL)
      .set("Authorization", authorization);

    expect(response.body.totalDispensedMg).toBe(1_240_000);
    expect(response.body.elapsedMs).toBe(26 * 60 * 1000);
    expect(response.body.operatorName).toBe("R. Karim");
  });

  it("shows the overrides and the write-back's state", async () => {
    const { app, authorization } = await build();
    await request(app).post(COMPLETE_URL).set("Authorization", authorization);

    const response = await request(app)
      .get(SUMMARY_URL)
      .set("Authorization", authorization);

    expect(response.body.overrides).toEqual([]);
    expect(response.body.writeback.state).toBe("PENDING");
  });

  it("answers 404 for an unknown session", async () => {
    const { app, authorization } = await build({ withoutSession: true });

    const response = await request(app)
      .get("/weighing-session/sessions/nope/summary")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
  });

  it("answers 409 for a session that has not been completed", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get(SUMMARY_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("SESSION_NOT_COMPLETED");
  });
});

describe("GET /weighing-session/batches/:batchId/summary", () => {
  it("answers 401 without a token", async () => {
    const { app } = await build();

    const response = await request(app).get(BATCH_SUMMARY_URL);

    expect(response.status).toBe(401);
  });

  it("answers 200 for a weighed batch", async () => {
    const { app, authorization } = await build();
    await request(app).post(COMPLETE_URL).set("Authorization", authorization);

    const response = await request(app)
      .get(BATCH_SUMMARY_URL)
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.batchId).toBe("B-24187");
  });

  it("shows the stored summary read-only", async () => {
    const { app, authorization } = await build();
    await request(app).post(COMPLETE_URL).set("Authorization", authorization);

    const response = await request(app)
      .get(BATCH_SUMMARY_URL)
      .set("Authorization", authorization);

    expect(response.body.components[0]?.actualMg).toBe(1_240_000);
    expect(response.body.totalDispensedMg).toBe(1_240_000);
  });

  it("answers 404 for a batch that was never weighed", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/weighing-session/batches/B-00000/summary")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("BATCH_SUMMARY_NOT_FOUND");
  });
});

describe("the routes of the completion", () => {
  it("weigh nothing: the summary is a read-only view", () => {
    // The completion router's own routes, so the assertion covers the whole surface of the module
    // and not one path.
    const router = createWeighingSessionCompletionRouter(
      {} as WeighingSessionCompletionService,
      { authenticate: () => Promise.resolve() } as never,
    );

    const routes = (
      router.stack as unknown as {
        route?: { path: string; methods: Record<string, boolean> };
      }[]
    )
      .map((layer) => layer.route)
      .filter((route) => route !== undefined);

    const paths = routes.map((route) => route.path);
    expect(paths).toContain("/sessions/:sessionId/complete");
    expect(paths).toContain("/sessions/:sessionId/summary");
    expect(paths).toContain("/batches/:batchId/summary");

    // There is no route that takes a weight on the summary: the summary is a read-only view.
    expect(
      routes.filter(
        (route) =>
          route?.path.includes("summary") &&
          Object.keys(route.methods).some(
            (method) =>
              method === "post" || method === "put" || method === "patch",
          ),
      ),
    ).toHaveLength(0);
  });
});
