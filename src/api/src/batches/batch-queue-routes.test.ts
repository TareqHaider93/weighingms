import { AppError } from "@weighingms/shared";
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
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import { createBatchQueueService } from "./batch-queue-service";

const FOUR_BATCHES: OrgatexBatchSummary[] = [
  {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
  },
  {
    batchId: "B-24188",
    orderNumber: "SO-9931",
    machine: "JET-07",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "QUEUED",
  },
  {
    batchId: "B-24190",
    orderNumber: "SO-9944",
    machine: "JET-02",
    fabricDescription: "CVC fleece",
    shade: "Navy 12",
    componentCount: 7,
    status: "RELEASED",
  },
  {
    batchId: "B-24191",
    orderNumber: "SO-9947",
    machine: "WINCH-01",
    fabricDescription: "Viscose jersey",
    shade: "Rose 08",
    componentCount: 4,
    status: "QUEUED",
  },
];

function fakeOrgatex(
  batches: OrgatexBatchSummary[],
  failure?: AppError,
): OrgatexPort {
  return {
    async getAllBatches() {
      if (failure) {
        throw failure;
      }
      return batches;
    },
    async getReleasedBatches() {
      if (failure) {
        throw failure;
      }
      return batches.filter((batch) => batch.status === "RELEASED");
    },
    async getRecipe() {
      throw new Error("not used here");
    },
  };
}

async function build(
  batches: OrgatexBatchSummary[] = FOUR_BATCHES,
  failure?: AppError,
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
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-01T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });
  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    batches: createBatchQueueService({
      orgatex: fakeOrgatex(batches, failure),
    }),
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return { app, authorization: `Bearer ${token}` };
}

describe("GET /batches", () => {
  it("returns all four batches with every field", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/batches")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.batches).toHaveLength(4);
    expect(response.body.batches[0]).toEqual({
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      fabricDescription: "100% CTN knit",
      shade: "Teal 4C",
      componentCount: 5,
      status: "RELEASED",
      selectable: true,
    });
  });

  it("shows a queued batch as not selectable, with the reason", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/batches")
      .set("Authorization", authorization);

    const queued = (response.body.batches as { batchId: string }[]).find(
      (batch) => batch.batchId === "B-24188",
    );
    expect(queued).toBeDefined();
    const entry = (
      response.body.batches as {
        batchId: string;
        selectable: boolean;
        reason?: string;
      }[]
    ).find((batch) => batch.batchId === "B-24188");
    expect(entry?.selectable).toBe(false);
    expect(entry?.reason).toBe("Not released");
  });

  it("returns an empty list when there is no work, not an error", async () => {
    const { app, authorization } = await build([]);

    const response = await request(app)
      .get("/batches")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ batches: [] });
  });

  it("answers 503 when the outside system cannot be reached, so no stale list is shown", async () => {
    const failure = new AppError(
      "ORGTEX_UNAVAILABLE",
      "The OrgaTEX system is not available",
      { status: 503 },
    );
    const { app, authorization } = await build([], failure);

    const response = await request(app)
      .get("/batches")
      .set("Authorization", authorization);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("ORGTEX_UNAVAILABLE");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).get("/batches");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("answers 401 for a token that was never issued", async () => {
    const { app } = await build();

    const response = await request(app)
      .get("/batches")
      .set("Authorization", "Bearer not-a-real-token");

    expect(response.status).toBe(401);
  });
});

describe("createApp without the batch queue service", () => {
  it("does not expose the queue route", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/batches");

    expect(response.status).toBe(404);
  });
});
