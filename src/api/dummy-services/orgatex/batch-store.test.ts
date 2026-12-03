import { describe, expect, it } from "vitest";

import { createBatchStore, type BatchStore } from "./batch-store";

function batchOf(store: BatchStore, id: string) {
  const batch = store.find(id);
  if (batch === undefined) {
    throw new Error(`expected batch ${id}`);
  }
  return batch;
}

describe("createBatchStore", () => {
  it("lists the seeded batches and finds one by id", () => {
    const store = createBatchStore();

    expect(store.list().map((batch) => batch.batchId)).toEqual([
      "B-24187",
      "B-24188",
      "B-24190",
      "B-24191",
    ]);
    expect(store.find("B-24190")?.shade).toBe("Navy 12");
  });

  it("finds nothing for an unknown id", () => {
    expect(createBatchStore().find("B-00000")).toBeUndefined();
  });

  it("moves a RELEASED batch to WEIGHING and then WEIGHED", () => {
    const store = createBatchStore();
    const batch = batchOf(store, "B-24187");

    expect(store.changeStatus(batch, "WEIGHING")).toEqual({
      outcome: "updated",
      previousStatus: "RELEASED",
    });
    expect(store.changeStatus(batch, "WEIGHED")).toEqual({
      outcome: "updated",
      previousStatus: "WEIGHING",
    });
    expect(batch.status).toBe("WEIGHED");
  });

  it("leaves the batch unchanged when it already has the requested status", () => {
    const store = createBatchStore();
    const batch = batchOf(store, "B-24187");
    store.changeStatus(batch, "WEIGHING");

    expect(store.changeStatus(batch, "WEIGHING")).toEqual({
      outcome: "unchanged",
      previousStatus: "WEIGHING",
    });
    expect(batch.status).toBe("WEIGHING");
  });

  it("refuses to skip WEIGHING", () => {
    const store = createBatchStore();
    const batch = batchOf(store, "B-24187");

    expect(store.changeStatus(batch, "WEIGHED")).toEqual({
      outcome: "rejected",
      previousStatus: "RELEASED",
    });
    expect(batch.status).toBe("RELEASED");
  });

  it("refuses to move a QUEUED batch", () => {
    const store = createBatchStore();
    const batch = batchOf(store, "B-24188");

    expect(store.changeStatus(batch, "WEIGHING").outcome).toBe("rejected");
    expect(store.changeStatus(batch, "WEIGHED").outcome).toBe("rejected");
    expect(batch.status).toBe("QUEUED");
  });

  it("refuses to move a WEIGHED batch back to WEIGHING", () => {
    const store = createBatchStore();
    const batch = batchOf(store, "B-24187");
    store.changeStatus(batch, "WEIGHING");
    store.changeStatus(batch, "WEIGHED");

    expect(store.changeStatus(batch, "WEIGHING").outcome).toBe("rejected");
    expect(batch.status).toBe("WEIGHED");
  });

  it("returns every batch to the seed on reset", () => {
    const store = createBatchStore();
    store.changeStatus(batchOf(store, "B-24187"), "WEIGHING");

    store.reset();

    expect(batchOf(store, "B-24187").status).toBe("RELEASED");
  });
});
