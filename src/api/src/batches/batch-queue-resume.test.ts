import { describe, expect, it } from "vitest";

import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import {
  startSession,
  type WeighingSession,
} from "../weighing-session/weighing-session";
import { InMemoryWeighingSessionRepository } from "../weighing-session/testing/in-memory-weighing-session-repository";

import { createBatchQueueService } from "./batch-queue-service";

function batch(
  overrides: Partial<OrgatexBatchSummary> = {},
): OrgatexBatchSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 1,
    status: "RELEASED",
    ...overrides,
  };
}

function adapterWith(batches: OrgatexBatchSummary[]): OrgatexPort {
  return {
    async getAllBatches() {
      return batches;
    },
    async getReleasedBatches() {
      return batches.filter((candidate) => candidate.status === "RELEASED");
    },
    async getRecipe() {
      throw new Error("not used here");
    },
  };
}

/** A session for a batch, with one component so it is a real session. */
function sessionFor(batchId: string, sessionId: string): WeighingSession {
  return startSession({
    sessionId,
    batchId,
    owner: { operatorId: "op-1", operatorName: "R. Karim" },
    startedAt: "2026-12-04T09:00:00.000Z",
    components: [
      {
        chemicalId: "DYE-4471",
        name: "Remazol Yellow RGB",
        kind: "DYE",
        sequence: 1,
        targetMg: 94_000,
        toleranceMg: 500,
        proposedLot: "2026-0387",
      },
    ],
  });
}

describe("the queue's open session", () => {
  it("carries the id of the batch's open session on the row", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    await sessions.save(sessionFor("B-24187", "session-1"));
    const service = createBatchQueueService({
      orgatex: adapterWith([batch({ status: "WEIGHING" })]),
      sessions,
    });

    const queue = await service.listBatches();

    expect(queue.batches[0]?.sessionId).toBe("session-1");
  });

  it("carries no id for a batch with no open session", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    const service = createBatchQueueService({
      orgatex: adapterWith([batch()]),
      sessions,
    });

    const queue = await service.listBatches();

    expect(queue.batches[0]).not.toHaveProperty("sessionId");
  });

  it("carries no id for a batch whose session is closed", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    const closed = {
      ...sessionFor("B-24187", "session-1"),
      status: "COMPLETED" as const,
    };
    await sessions.save(closed);
    const service = createBatchQueueService({
      orgatex: adapterWith([batch({ status: "WEIGHED" })]),
      sessions,
    });

    const queue = await service.listBatches();

    expect(queue.batches[0]).not.toHaveProperty("sessionId");
  });

  it("carries no id when the station has no session store", async () => {
    const service = createBatchQueueService({
      orgatex: adapterWith([batch({ status: "WEIGHING" })]),
    });

    const queue = await service.listBatches();

    expect(queue.batches[0]).not.toHaveProperty("sessionId");
  });

  it("gives each row the id of its own session", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    await sessions.save(sessionFor("B-24187", "session-1"));
    await sessions.save(sessionFor("B-24188", "session-2"));
    const service = createBatchQueueService({
      orgatex: adapterWith([
        batch({ batchId: "B-24187", status: "WEIGHING" }),
        batch({ batchId: "B-24188", status: "WEIGHING" }),
      ]),
      sessions,
    });

    const queue = await service.listBatches();

    expect(queue.batches[0]?.sessionId).toBe("session-1");
    expect(queue.batches[1]?.sessionId).toBe("session-2");
  });

  it("leaves the row's other fields untouched", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    await sessions.save(sessionFor("B-24187", "session-1"));
    const service = createBatchQueueService({
      orgatex: adapterWith([batch({ status: "WEIGHING" })]),
      sessions,
    });

    const queue = await service.listBatches();

    expect(queue.batches[0]).toEqual({
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      fabricDescription: "100% CTN knit",
      shade: "Teal 4C",
      componentCount: 1,
      status: "WEIGHING",
      selectable: true,
      sessionId: "session-1",
    });
  });

  it("answers the open session's id for a named batch", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    await sessions.save(sessionFor("B-24187", "session-1"));
    const service = createBatchQueueService({
      orgatex: adapterWith([batch()]),
      sessions,
    });

    expect(await service.findOpenSessionId("B-24187")).toBe("session-1");
  });

  it("answers null for a batch with no open session", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    const service = createBatchQueueService({
      orgatex: adapterWith([batch()]),
      sessions,
    });

    expect(await service.findOpenSessionId("B-24187")).toBeNull();
  });

  it("answers null when the station has no session store", async () => {
    const service = createBatchQueueService({
      orgatex: adapterWith([batch()]),
    });

    expect(await service.findOpenSessionId("B-24187")).toBeNull();
  });

  it("writes nothing when it reads the queue", async () => {
    const sessions = new InMemoryWeighingSessionRepository();
    await sessions.save(sessionFor("B-24187", "session-1"));
    const service = createBatchQueueService({
      orgatex: adapterWith([batch({ status: "WEIGHING" })]),
      sessions,
    });

    await service.listBatches();

    expect(sessions.all()).toHaveLength(1);
  });
});
