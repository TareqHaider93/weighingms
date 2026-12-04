import { describe, expect, it } from "vitest";

import { startSession, type WeighingSession } from "../weighing-session";

import { InMemoryWeighingSessionRepository } from "./in-memory-weighing-session-repository";

function session(overrides: Partial<WeighingSession> = {}): WeighingSession {
  const started = startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: { operatorId: "op-1", operatorName: "R. Karim" },
    startedAt: "2026-12-04T09:00:00.000Z",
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
  return { ...started, ...overrides };
}

describe("the in-memory weighing session repository", () => {
  it("finds the open session of a batch", async () => {
    const repository = new InMemoryWeighingSessionRepository();
    await repository.save(session());

    const found = await repository.findOpenByBatchId("B-24187");

    expect(found?.sessionId).toBe("session-1");
  });

  it("finds nothing for a batch with no session", async () => {
    const repository = new InMemoryWeighingSessionRepository();

    expect(await repository.findOpenByBatchId("B-24187")).toBeNull();
  });

  it("does not find a completed session as the open one", async () => {
    const repository = new InMemoryWeighingSessionRepository();
    await repository.save(session({ status: "COMPLETED" }));

    expect(await repository.findOpenByBatchId("B-24187")).toBeNull();
  });

  it("returns the oldest open session when the store somehow holds two", async () => {
    const repository = new InMemoryWeighingSessionRepository();
    await repository.save(
      session({
        sessionId: "session-2",
        startedAt: "2026-12-04T10:00:00.000Z",
      }),
    );
    await repository.save(
      session({
        sessionId: "session-1",
        startedAt: "2026-12-04T09:00:00.000Z",
      }),
    );

    const found = await repository.findOpenByBatchId("B-24187");

    expect(found?.sessionId).toBe("session-1");
  });

  it("finds a session by its id", async () => {
    const repository = new InMemoryWeighingSessionRepository();
    await repository.save(session());

    const found = await repository.findById("session-1");

    expect(found?.batchId).toBe("B-24187");
  });

  it("finds nothing for an unknown id", async () => {
    const repository = new InMemoryWeighingSessionRepository();

    expect(await repository.findById("session-999")).toBeNull();
  });

  it("replaces a session that is saved again", async () => {
    const repository = new InMemoryWeighingSessionRepository();
    await repository.save(session());
    await repository.save(session({ activeChemicalId: "DYE-1180" }));

    const found = await repository.findById("session-1");

    expect(found?.activeChemicalId).toBe("DYE-1180");
    expect(repository.all()).toHaveLength(1);
  });

  it("copies the session on the way in, so the caller cannot change the store", async () => {
    const repository = new InMemoryWeighingSessionRepository();
    const original = session();
    await repository.save(original);

    const found = await repository.findById("session-1");
    expect(found).not.toBe(original);
    expect(found?.components).not.toBe(original.components);
  });
});
