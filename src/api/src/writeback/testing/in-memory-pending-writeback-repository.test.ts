import { quantityFromDecimal } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { InMemoryPendingWritebackRepository } from "./in-memory-pending-writeback-repository";

function pending(batchId: string, failedAt: Date) {
  return {
    batchId,
    sessionId: "session-1",
    components: [
      {
        code: "DYE-1180",
        kind: "DYE" as const,
        actualMg: quantityFromDecimal("1240.0", "g"),
      },
    ],
    idempotencyKey: `key-${batchId}`,
    failureReason: "ORGTEX_UNAVAILABLE: fetch failed",
    failedAt,
    attempts: 1,
  };
}

describe("the in-memory pending write-back store", () => {
  it("holds nothing at first", async () => {
    const store = new InMemoryPendingWritebackRepository();

    expect(await store.list()).toEqual([]);
    expect(await store.findByBatchId("B-24187")).toBeNull();
  });

  it("keeps the item of a batch and finds it again", async () => {
    const store = new InMemoryPendingWritebackRepository();

    await store.save(pending("B-24187", new Date("2026-12-04T08:00:00.000Z")));

    const found = await store.findByBatchId("B-24187");
    expect(found?.batchId).toBe("B-24187");
    expect(found?.components).toHaveLength(1);
    expect(found?.failureReason).toContain("ORGTEX_UNAVAILABLE");
  });

  it("replaces the item of a batch, so there is never more than one", async () => {
    const store = new InMemoryPendingWritebackRepository();

    await store.save(pending("B-24187", new Date("2026-12-04T08:00:00.000Z")));
    await store.save({
      ...pending("B-24187", new Date("2026-12-04T09:00:00.000Z")),
      attempts: 2,
    });

    expect(await store.list()).toHaveLength(1);
    expect((await store.findByBatchId("B-24187"))?.attempts).toBe(2);
  });

  it("removes the item of a batch", async () => {
    const store = new InMemoryPendingWritebackRepository();

    await store.save(pending("B-24187", new Date("2026-12-04T08:00:00.000Z")));
    await store.remove("B-24187");

    expect(await store.list()).toEqual([]);
    expect(await store.findByBatchId("B-24187")).toBeNull();
  });

  it("removing an item that is not there changes nothing", async () => {
    const store = new InMemoryPendingWritebackRepository();

    await store.remove("B-24187");

    expect(await store.list()).toEqual([]);
  });

  it("hands the items back oldest first", async () => {
    const store = new InMemoryPendingWritebackRepository();

    await store.save(pending("B-24190", new Date("2026-12-04T10:00:00.000Z")));
    await store.save(pending("B-24187", new Date("2026-12-04T08:00:00.000Z")));
    await store.save(pending("B-24191", new Date("2026-12-04T09:00:00.000Z")));

    const items = await store.list();

    expect(items.map((item) => item.batchId)).toEqual([
      "B-24187",
      "B-24191",
      "B-24190",
    ]);
  });
});
