import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ApiError } from "../../api/api-client";
import type { BatchQueueEntry, BatchSelection } from "../../api/batch-queue";
import { createFakeApiClient, createFakeTimer } from "../../test/fakes";
import { useBatchQueue } from "./use-batch-queue";

/**
 * The four seed batches, as the API sends them.
 *
 * They are the API's own data, put here so the flow can be driven against the shapes the API
 * really uses. **They are never put in a component**: the story forbids the UI carrying batch data,
 * and the screen's tests read them from a stubbed route instead.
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
const SELECTION: BatchSelection = {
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

/** A batch card scan, as the scanner route sends it. */
const BATCH_CARD_SCAN = {
  eventId: "evt-1",
  type: "BATCH_CARD" as const,
  code: "B-24187",
  scannedAt: "2026-12-04T10:12:00.000Z",
};

/** A client that answers the queue, the selection routes and the scanner. */
function clientAnswering(
  options: {
    batches?: readonly BatchQueueEntry[];
    queueFails?: boolean;
    selectError?: { code: string; message: string; reason?: string };
    scans?: readonly unknown[];
  } = {},
) {
  const client = createFakeApiClient([
    {
      path: "/batches",
      method: "GET",
      ...(options.queueFails === true
        ? {
            error: {
              code: "STATION_UNREACHABLE",
              message: "The station could not be reached",
              isUnreachable: true,
            },
            status: 0,
          }
        : { body: { batches: options.batches ?? FOUR_BATCHES } }),
    },
    {
      path: "/batches/select",
      method: "POST",
      ...(options.selectError === undefined
        ? { body: SELECTION }
        : {
            error: {
              code: options.selectError.code,
              message: options.selectError.message,
            },
            status: 409,
          }),
    },
    {
      path: "/batches/select/scan",
      method: "POST",
      body: SELECTION,
    },
    {
      path: "/scanner/scans",
      method: "GET",
      body: { scans: options.scans ?? [], failures: [] },
    },
  ]);
  return client;
}

describe("the batch queue flow", () => {
  it("reads the queue when the screen opens", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    expect(client.countOf("/batches")).toBe(1);
  });

  it("shows every row the API answered with, with its own fields", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    expect(result.current.rows[0]).toEqual(FOUR_BATCHES[0]);
    expect(result.current.rows[1]?.reason).toBe("Not released");
  });

  it("knows it has read the queue once the answer has arrived", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
  });

  it("shows an empty queue when the outside system knows no work", async () => {
    const client = clientAnswering({ batches: [] });

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.rows).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("shows an error and no rows when the station cannot be reached", async () => {
    // The story's edge case: an unavailable API shows an error and no stale rows.
    const client = clientAnswering({ queueFails: true });

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.rows).toEqual([]);
  });

  it("leaves no stale rows when a later read fails", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });

    client.answer({
      path: "/batches",
      method: "GET",
      error: {
        code: "ORGTEX_UNAVAILABLE",
        message: "OrgaTEX is not available",
      },
      status: 503,
    });
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.rows).toEqual([]);
    expect(result.current.error).toBe("failed");
  });

  it("reads the queue again when the operator asks for a refresh", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.refresh();
    });

    expect(client.countOf("/batches")).toBe(2);
  });

  it("does not poll the queue", async () => {
    // The API's queue route reads through the outside system on every call, so the list cannot go
    // stale on the server side. A poll would be a second always-on timer on a terminal that is
    // left on all shift, for nothing.
    const client = clientAnswering();
    const timer = createFakeTimer();

    renderHook(() => useBatchQueue({ client, timer }));

    await waitFor(() => {
      expect(client.countOf("/batches")).toBe(1);
    });
    timer.tick();
    timer.tick();
    expect(client.countOf("/batches")).toBe(1);
  });
});

describe("choosing a batch", () => {
  it("sends the batch id to the selection route", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-24187");
    });

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/batches/select",
      body: { batchId: "B-24187" },
    });
  });

  it("holds the selection the API made, with its recipe", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-24187");
    });

    expect(result.current.selection?.recipe.components).toHaveLength(1);
    expect(result.current.error).toBeNull();
  });

  it("tells the caller which batch was chosen, so it can be put into the session", async () => {
    const client = clientAnswering();
    const chosen: BatchSelection[] = [];

    const { result } = renderHook(() =>
      useBatchQueue({
        client,
        onSelected: (selection) => {
          chosen.push(selection);
        },
      }),
    );

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-24187");
    });

    expect(chosen).toHaveLength(1);
    expect(chosen[0]?.batch.batchId).toBe("B-24187");
  });

  it("shows the reason the API gave when the batch may not be started", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
      {
        path: "/scanner/scans",
        method: "GET",
        body: { scans: [], failures: [] },
      },
      {
        path: "/batches/select",
        method: "POST",
        error: {
          code: "BATCH_NOT_ELIGIBLE",
          message: "This batch cannot be started",
          details: { batchId: "B-24188", reason: "Not released" },
        },
        status: 409,
      },
    ]);

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-24188");
    });

    expect(result.current.error).toBe("refused");
    expect(result.current.reason).toBe("Not released");
  });

  it("says the station is unreachable when the station cannot be reached", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
      {
        path: "/scanner/scans",
        method: "GET",
        body: { scans: [], failures: [] },
      },
      {
        path: "/batches/select",
        method: "POST",
        error: {
          code: "STATION_UNREACHABLE",
          message: "The station could not be reached",
          isUnreachable: true,
        },
        status: 0,
      },
    ]);

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-24187");
    });

    expect(result.current.error).toBe("unavailable");
    expect(result.current.reason).toBeNull();
  });
});

describe("the scan poll", () => {
  it("reads the scanner on the timer, not on its own", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    renderHook(() => useBatchQueue({ client, timer }));

    await waitFor(() => {
      expect(client.countOf("/batches")).toBe(1);
    });
    // The scanner is not read until the timer fires: the card is read at the device, and the
    // station has to ask for it.
    expect(client.countOf("/scanner/scans")).toBe(0);
    timer.tick();
    expect(client.countOf("/scanner/scans")).toBe(1);
  });

  it("selects the batch a batch card names", async () => {
    const client = clientAnswering({ scans: [BATCH_CARD_SCAN] });
    const timer = createFakeTimer();
    const chosen: BatchSelection[] = [];

    const { result } = renderHook(() =>
      useBatchQueue({
        client,
        timer,
        onSelected: (selection) => {
          chosen.push(selection);
        },
      }),
    );

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      timer.tick();
    });

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/batches/select/scan",
      body: { code: "B-24187" },
    });
    expect(chosen).toHaveLength(1);
  });

  it("ignores a scan that is not a batch card", async () => {
    // A dyestuff barcode or a container tag is another unit's business. Taking one as a batch
    // would select the wrong work.
    const client = clientAnswering({
      scans: [
        {
          eventId: "evt-2",
          type: "DYESTUFF_BARCODE",
          code: "DYE-1180",
          scannedAt: "2026-12-04T10:12:00.000Z",
        },
      ],
    });
    const timer = createFakeTimer();

    renderHook(() => useBatchQueue({ client, timer }));

    await waitFor(() => {
      expect(client.countOf("/batches")).toBe(1);
    });
    await act(async () => {
      timer.tick();
    });

    expect(client.countOf("/batches/select/scan")).toBe(0);
  });

  it("selects nothing when the scanner has nothing to say", async () => {
    const client = clientAnswering({ scans: [] });
    const timer = createFakeTimer();

    renderHook(() => useBatchQueue({ client, timer }));

    await waitFor(() => {
      expect(client.countOf("/batches")).toBe(1);
    });
    await act(async () => {
      timer.tick();
    });

    expect(client.countOf("/batches/select/scan")).toBe(0);
  });

  it("does not put an error in front of the operator when the scanner cannot be read", async () => {
    // The operator can still touch a row, so a scanner that cannot be read is not a failure of
    // the screen.
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
      {
        path: "/scanner/scans",
        method: "GET",
        error: {
          code: "SCANNER_UNAVAILABLE",
          message: "The scanner is not available",
        },
        status: 503,
      },
    ]);
    const timer = createFakeTimer();

    const { result } = renderHook(() => useBatchQueue({ client, timer }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      timer.tick();
    });

    expect(result.current.error).toBeNull();
    expect(result.current.rows).toHaveLength(4);
  });
});

describe("the refusal's reason", () => {
  it("is the API's own wording, so the row and the refusal say the same thing", async () => {
    // The API puts the eligibility rule's reason in the error's details. The screen shows it
    // as it came, rather than re-wording it.
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
      {
        path: "/scanner/scans",
        method: "GET",
        body: { scans: [], failures: [] },
      },
      {
        path: "/batches/select",
        method: "POST",
        error: {
          code: "BATCH_NOT_ELIGIBLE",
          message: "This batch cannot be started",
          details: { batchId: "B-24188", reason: "Not released" },
        },
        status: 409,
      },
    ]);

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-24188");
    });

    // The queued row's own reason and the refusal's reason are one and the same: the API's.
    const queued = result.current.rows.find((row) => row.batchId === "B-24188");
    expect(queued?.reason).toBe("Not released");
    expect(result.current.reason).toBe(queued?.reason);
  });

  it("shows no reason when the API refused without giving one", async () => {
    const client = createFakeApiClient([
      { path: "/batches", method: "GET", body: { batches: FOUR_BATCHES } },
      {
        path: "/scanner/scans",
        method: "GET",
        body: { scans: [], failures: [] },
      },
      {
        path: "/batches/select",
        method: "POST",
        error: { code: "BATCH_NOT_FOUND", message: "No batch has this id" },
        status: 404,
      },
    ]);

    const { result } = renderHook(() => useBatchQueue({ client }));

    await waitFor(() => {
      expect(result.current.rows).toHaveLength(4);
    });
    await act(async () => {
      await result.current.chooseBatch("B-99999");
    });

    expect(result.current.error).toBe("refused");
    expect(result.current.reason).toBeNull();
  });
});

describe("the API's own failures", () => {
  it("tells an unreachable station from a refusal", async () => {
    // The two are different problems for the operator: a refusal is about the batch they named,
    // and an unreachable station is about the station.
    const unreachable = new ApiError("STATION_UNREACHABLE", "gone", {
      isUnreachable: true,
    });
    const refused = new ApiError("BATCH_NOT_ELIGIBLE", "no", { status: 409 });

    expect(unreachable.isUnreachable).toBe(true);
    expect(refused.isUnreachable).toBe(false);
  });
});
