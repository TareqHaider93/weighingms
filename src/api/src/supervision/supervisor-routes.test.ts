import { Writable } from "node:stream";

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
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import { InMemoryWeighingRecordRepository } from "../weighing-session/testing/in-memory-weighing-record-repository";
import { InMemoryWeighingSessionRepository } from "../weighing-session/testing/in-memory-weighing-session-repository";
import {
  createWeighingRecord,
  type WeighingRecordDraft,
} from "../weighing-session/weighing-record";
import { startSession } from "../weighing-session/weighing-session";
import { createLogger } from "../logging/logger";

import { createSupervisorService } from "./supervisor-service";

const START = new Date("2026-12-01T08:00:00.000Z");
const DHAKA = "Asia/Dhaka";

/** The batches the outside system knows. */
function batch(
  batchId: string,
  status: OrgatexBatchSummary["status"],
): OrgatexBatchSummary {
  return {
    batchId,
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "Cotton jersey",
    shade: "Teal 4C",
    componentCount: 3,
    status,
  };
}

/** The facts of a weighing of Blue RSPL, before they become a record. */
function draft(
  overrides: Partial<WeighingRecordDraft> = {},
): WeighingRecordDraft {
  return {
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
    confirmedAt: "2026-12-02T09:20:00.000Z",
    override: null,
    ...overrides,
  };
}

/**
 * The station, with an operator and a supervisor signed in and able to sign in again.
 */
async function build(
  options: {
    batches?: OrgatexBatchSummary[];
    records?: WeighingRecordDraft[];
  } = {},
) {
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
    operatorId: "sup-1",
    name: "S. Ahmed",
    badgeId: "B-9001",
    role: "SUPERVISOR",
    pinHash: await hasher.hash("7390"),
    active: true,
  });
  const clock = new TestClock(START);
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock,
    sessionTtlMinutes: 480,
  });

  const sessions = new InMemoryWeighingSessionRepository();
  const records = new InMemoryWeighingRecordRepository();
  await sessions.save(
    startSession({
      sessionId: "session-1",
      batchId: "B-24187",
      owner: { operatorId: "op-1", operatorName: "R. Karim" },
      startedAt: "2026-12-02T09:15:00.000Z",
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
        {
          chemicalId: "AUX-0101",
          name: "Sodium Sulphate",
          kind: "AUXILIARY",
          sequence: 2,
          targetMg: 24_000_000,
          toleranceMg: 120_000,
          proposedLot: "2026-0389",
        },
        {
          chemicalId: "AUX-0102",
          name: "Soda Ash",
          kind: "AUXILIARY",
          sequence: 3,
          targetMg: 9_600_000,
          toleranceMg: 48_000,
          proposedLot: "2026-0390",
        },
      ],
    }),
  );
  for (const [index, record] of (options.records ?? []).entries()) {
    await records.append(createWeighingRecord(`rec-${index + 1}`, record));
  }

  const supervisor = createSupervisorService({
    orgatex: {
      async getAllBatches() {
        return options.batches ?? [batch("B-24187", "WEIGHING")];
      },
    },
    sessions,
    records,
    writeback: {
      async getWritebackState() {
        return null;
      },
    },
    audit: {
      async query() {
        return [];
      },
    },
    timeZone: DHAKA,
  });

  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: "debug", nodeEnv: "test", destination });
  const app = createApp({
    logger,
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    supervisor,
  });

  const tokenFor = async (badgeId: string, pin: string) => {
    const response = await request(app)
      .post("/auth/sign-in")
      .send({ badgeId, pin });
    return (response.body as { token: string }).token;
  };

  return {
    app,
    supervisorToken: await tokenFor("B-9001", "7390"),
    operatorToken: await tokenFor("B-1001", "4821"),
    logs: () => chunks.join(""),
  };
}

describe("GET /supervisor/progress", () => {
  it("answers a supervisor with the batches that are being weighed", async () => {
    const { app, supervisorToken } = await build({
      batches: [
        batch("B-24187", "WEIGHING"),
        batch("B-24188", "WEIGHED"),
        batch("B-24190", "QUEUED"),
      ],
    });

    const response = await request(app)
      .get("/supervisor/progress")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(200);
    expect(
      response.body.batches.map((row: { batchId: string }) => row.batchId),
    ).toEqual(["B-24187", "B-24188"]);
  });

  it("answers with an empty list when no batch is in progress", async () => {
    const { app, supervisorToken } = await build({ batches: [] });

    const response = await request(app)
      .get("/supervisor/progress")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(200);
    expect(response.body.batches).toEqual([]);
  });

  it("answers 401 without a session", async () => {
    const { app } = await build();

    const response = await request(app).get("/supervisor/progress");

    expect(response.status).toBe(401);
  });

  it("answers 403 FORBIDDEN to an operator", async () => {
    const { app, operatorToken } = await build();

    const response = await request(app)
      .get("/supervisor/progress")
      .set("Authorization", `Bearer ${operatorToken}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("never writes the token to the logs", async () => {
    const { app, supervisorToken, logs } = await build();

    await request(app)
      .get("/supervisor/progress")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(logs()).not.toContain(supervisorToken);
  });
});

describe("GET /supervisor/report", () => {
  it("answers a supervisor with the one override of the range", async () => {
    const { app, supervisorToken } = await build({
      records: [
        draft({
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
          override: {
            supervisorId: "sup-1",
            supervisorName: "S. Rahman",
            reason: "Customer approved the short weight",
            authorizedAt: "2026-12-02T09:38:00.000Z",
          },
        }),
      ],
    });

    const response = await request(app)
      .get("/supervisor/report")
      .query({ from: "2026-12-01", to: "2026-12-03" })
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(200);
    expect(response.body.exceptions).toHaveLength(1);
    expect(response.body.exceptions[0]).toMatchObject({
      batchId: "B-24187",
      chemicalId: "DYE-1180",
      operatorId: "op-1",
      supervisorId: "sup-1",
      reason: "Customer approved the short weight",
    });
    expect(response.body.toleranceFailureCount).toBe(1);
    expect(response.body.overrideCount).toBe(1);
  });

  it("answers with an empty report for a range with nothing in it", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/supervisor/report")
      .query({ from: "2026-12-01", to: "2026-12-03" })
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(200);
    expect(response.body.exceptions).toEqual([]);
    expect(response.body.toleranceFailureCount).toBe(0);
    expect(response.body.overrideCount).toBe(0);
  });

  it("answers 401 without a session", async () => {
    const { app } = await build();

    const response = await request(app).get("/supervisor/report");

    expect(response.status).toBe(401);
  });

  it("answers 403 FORBIDDEN to an operator", async () => {
    const { app, operatorToken } = await build();

    const response = await request(app)
      .get("/supervisor/report")
      .query({ from: "2026-12-01", to: "2026-12-03" })
      .set("Authorization", `Bearer ${operatorToken}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it.each([
    ["no range at all", ""],
    ["no from", "to=2026-12-03"],
    ["no to", "from=2026-12-01"],
    ["an empty from", "from=&to=2026-12-03"],
    ["a from given twice", "from=2026-12-01&from=2026-12-02&to=2026-12-03"],
  ])("answers 400 for %s", async (_name, queryText) => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get(`/supervisor/report?${queryText}`)
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("answers 400 for a date that is not a calendar day", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/supervisor/report")
      .query({ from: "yesterday", to: "2026-12-03" })
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("SUPERVISOR_DATE_RANGE_INVALID");
  });

  it("answers 400 for a range that ends before it starts", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/supervisor/report")
      .query({ from: "2026-12-03", to: "2026-12-01" })
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("SUPERVISOR_DATE_RANGE_INVALID");
  });
});

describe("the supervisor routes", () => {
  it("have no route that writes, weighs or changes a batch", async () => {
    const { app, supervisorToken } = await build();
    const agent = request(app);

    for (const path of ["/supervisor/progress", "/supervisor/report"]) {
      for (const method of ["post", "put", "patch", "delete"] as const) {
        const response = await agent[method](path).set(
          "Authorization",
          `Bearer ${supervisorToken}`,
        );
        expect(response.status).toBe(404);
      }
    }
  });
});

describe("createApp without a supervisor service", () => {
  it("does not expose the supervisor routes", async () => {
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const app = createApp({
      logger,
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/supervisor/progress");

    expect(response.status).toBe(404);
  });
});
