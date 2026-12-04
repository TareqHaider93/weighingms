import { describe, expect, it } from "vitest";

import { InMemoryPrintJobRepository } from "./in-memory-print-job-repository";
import type { PrintJob } from "../ticket-types";

function job(overrides: Partial<PrintJob> = {}): PrintJob {
  return {
    idempotencyKey: "key-1",
    batchId: "B-24187",
    state: "PRINTED",
    isReprint: false,
    printerJobId: "PRINT-0001",
    createdAt: new Date("2026-12-04T08:00:00.000Z"),
    summary: {
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      shade: "Teal 4C",
      date: "2026-08-04 07:48",
      operator: "R. Karim",
      components: [],
    },
    ...overrides,
  };
}

describe("the in-memory print job store", () => {
  it("keeps one job per idempotency key", async () => {
    const store = new InMemoryPrintJobRepository();

    await store.save(job());
    await store.save(job({ printerJobId: "PRINT-0002" }));

    const found = await store.findByKey("key-1");
    expect(found?.printerJobId).toBe("PRINT-0002");
  });

  it("has no job for a key it does not know", async () => {
    const store = new InMemoryPrintJobRepository();

    expect(await store.findByKey("key-9")).toBeNull();
  });

  it("gives the jobs of a batch back oldest first", async () => {
    const store = new InMemoryPrintJobRepository();

    await store.save(
      job({
        idempotencyKey: "key-2",
        createdAt: new Date("2026-12-04T08:05:00.000Z"),
      }),
    );
    await store.save(job({ idempotencyKey: "key-1" }));

    const all = await store.listByBatch("B-24187");
    expect(all.map((entry) => entry.idempotencyKey)).toEqual([
      "key-1",
      "key-2",
    ]);
  });

  it("keeps the jobs of another batch out of the list", async () => {
    const store = new InMemoryPrintJobRepository();

    await store.save(job());
    await store.save(job({ idempotencyKey: "key-2", batchId: "B-24190" }));

    const all = await store.listByBatch("B-24187");
    expect(all).toHaveLength(1);
  });

  it("hands back a copy, so the caller cannot change what is stored", async () => {
    const store = new InMemoryPrintJobRepository();
    await store.save(job());

    const found = await store.findByKey("key-1");
    if (found !== null) {
      found.state = "FAILED";
    }

    expect((await store.findByKey("key-1"))?.state).toBe("PRINTED");
  });
});
