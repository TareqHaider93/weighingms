import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import {
  readBatchQueue,
  readSelection,
  selectBatch,
  selectBatchByCode,
  type BatchQueueEntry,
} from "./batch-queue";

/**
 * The four seed batches, as the API sends them.
 *
 * They are the outside system's own training data, and they are here so that the client's own
 * behaviour can be checked against the shape the API really uses. **They are not the UI's data**:
 * the UI never carries them, and a test that put them in a component would be the very thing the
 * story forbids.
 */
const FOUR_BATCHES: BatchQueueEntry[] = [
  {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
    selectable: true,
  },
  {
    batchId: "B-24188",
    orderNumber: "SO-9931",
    machine: "JET-07",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "QUEUED",
    selectable: false,
    reason: "Not released",
  },
  {
    batchId: "B-24190",
    orderNumber: "SO-9944",
    machine: "JET-02",
    fabricDescription: "CVC fleece",
    shade: "Navy 12",
    componentCount: 7,
    status: "RELEASED",
    selectable: true,
  },
  {
    batchId: "B-24191",
    orderNumber: "SO-9947",
    machine: "WINCH-01",
    fabricDescription: "Viscose jersey",
    shade: "Rose 08",
    componentCount: 4,
    status: "QUEUED",
    selectable: false,
    reason: "Not released",
  },
];

/** A selection, as the API answers it. */
const SELECTION = {
  batch: {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
  },
  recipe: {
    batchId: "B-24187",
    shade: "Teal 4C",
    components: [
      {
        chemicalId: "DYE-1180",
        name: "Remazol Brill. Blue RSPL",
        kind: "DYE",
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        unit: "mg",
        sequence: 1,
        proposedLot: "2026-0341",
      },
    ],
  },
  selectedAt: "2026-12-04T10:12:00.000Z",
  recipeLoadedInMs: 412,
};

describe("reading the batch queue", () => {
  it("reads the queue from the queue route", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
    ]);

    const queue = await readBatchQueue(client);

    expect(queue.batches).toHaveLength(4);
    expect(client.calls).toContainEqual({
      method: "GET",
      path: "/batches",
    });
  });

  it("keeps every field of every row, including the reason", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
    ]);

    const queue = await readBatchQueue(client);

    expect(queue.batches[0]).toEqual(FOUR_BATCHES[0]);
    expect(queue.batches[1]).toEqual(FOUR_BATCHES[1]);
  });

  it("shows an empty list when there is no work, not an error", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: [] } },
    ]);

    const queue = await readBatchQueue(client);

    expect(queue.batches).toEqual([]);
  });

  it("shows an empty list when the answer carries no batches at all", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: {} },
    ]);

    const queue = await readBatchQueue(client);

    expect(queue.batches).toEqual([]);
  });

  it("passes the outside system's refusal on, so the screen can say what went wrong", async () => {
    const client = createFakeApiClient([
      {
        path: "/batches",
        method: "GET",
        error: {
          code: "ORGTEX_UNAVAILABLE",
          message: "OrgaTEX is not available",
        },
        status: 503,
      },
    ]);

    await expect(readBatchQueue(client)).rejects.toThrow(
      "OrgaTEX is not available",
    );
  });
});

describe("selecting a batch", () => {
  it("sends the batch id to the selection route", async () => {
    const client = createFakeApiClient([
      { path: "/batches/select", method: "POST", body: SELECTION },
    ]);

    const selection = await selectBatch(client, "B-24187");

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/batches/select",
      body: { batchId: "B-24187" },
    });
    expect(selection.batch.batchId).toBe("B-24187");
  });

  it("carries the recipe with the selection, so the batch is never held without it", async () => {
    const client = createFakeApiClient([
      { path: "/batches/select", method: "POST", body: SELECTION },
    ]);

    const selection = await selectBatch(client, "B-24187");

    expect(selection.recipe.components).toHaveLength(1);
    expect(selection.recipe.components[0]?.targetMg).toBe(1_240_000);
    expect(selection.recipeLoadedInMs).toBe(412);
  });

  it("sends the scanned code to the scan route", async () => {
    const client = createFakeApiClient([
      { path: "/batches/select/scan", method: "POST", body: SELECTION },
    ]);

    await selectBatchByCode(client, "B-24187");

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/batches/select/scan",
      body: { code: "B-24187" },
    });
  });

  it("passes a refusal on, with the reason the API gave", async () => {
    const client = createFakeApiClient([
      {
        path: "/batches/select",
        method: "POST",
        error: {
          code: "BATCH_NOT_ELIGIBLE",
          message: "This batch cannot be started",
        },
        status: 409,
      },
    ]);

    await expect(selectBatch(client, "B-24188")).rejects.toThrow(
      "This batch cannot be started",
    );
  });
});

describe("reading the open selection", () => {
  it("reads the selection and the last scan", async () => {
    const client = createFakeApiClient([
      {
        path: "/batches/selection",
        method: "GET",
        body: {
          selection: SELECTION,
          lastScan: {
            code: "B-24187",
            outcome: "selected",
            at: "2026-12-04T10:12:00.000Z",
          },
        },
      },
    ]);

    const reading = await readSelection(client);

    expect(reading.selection?.batch.batchId).toBe("B-24187");
    expect(reading.lastScan?.outcome).toBe("selected");
  });

  it("shows no selection and no scan when there is neither", async () => {
    const client = createFakeApiClient([
      {
        path: "/batches/selection",
        method: "GET",
        body: { selection: null, lastScan: null },
      },
    ]);

    const reading = await readSelection(client);

    expect(reading.selection).toBeNull();
    expect(reading.lastScan).toBeNull();
  });
});
