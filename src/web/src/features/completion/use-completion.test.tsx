import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { CompletionSummary, PrintResult } from "../../api/completion";
import { createFakeApiClient } from "../../test/fakes";
import { useCompletion } from "./use-completion";

/**
 * The completion screen's logic.
 *
 * The summary here is the API's own read model over the stored weighing records. **The hook renders
 * it and never recomputes it**, and these tests prove that: the summary that goes in is the summary
 * that comes out, whatever the numbers are.
 */
const SUMMARY: CompletionSummary = {
  batchId: "B-24187",
  sessionId: "S-1",
  recipeId: "R-1",
  recipeName: "Teal 4C",
  components: [
    {
      chemicalId: "DYE-1180",
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      sequence: 1,
      targetMg: 1_240_000,
      actualMg: 1_241_500,
      toleranceMinMg: 1_234_000,
      toleranceMaxMg: 1_246_000,
      status: "WEIGHED",
      override: null,
    },
  ],
  totalDispensedMg: 35_322_000,
  startedAt: "2026-12-04T07:41:00.000Z",
  completedAt: "2026-12-04T07:48:22.000Z",
  elapsedMs: 442_000,
  operatorId: "OP-1",
  operatorName: "R. Karim",
  overrides: [],
  allWithinTolerance: true,
  writeback: {
    state: "CONFIRMED",
    confirmedAt: "2026-12-04T07:48:22.000Z",
    failureReason: null,
  },
  print: {
    state: "PRINTED",
    printedAt: "2026-12-04T07:48:25.000Z",
    failureReason: null,
  },
};

/** The ticket, as the printer received it. */
const TICKET: PrintResult["ticket"] = {
  batchId: "B-24187",
  orderNumber: "SO-9931",
  machine: "JET-04",
  shade: "Teal 4C",
  date: "2026-12-04T07:48:22.000Z",
  operator: "R. Karim",
  statusLine: "ALL WITHIN TOLERANCE",
  barcode: "B-24187",
  isReprint: false,
  components: [
    {
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      target: { value: "1240.000", unit: "g" },
      actual: { value: "1241.500", unit: "g" },
    },
  ],
  fullNames: ["Remazol Brill. Blue RSPL"],
};

/** A client that answers the summary and the three writes. */
function clientAnswering(
  options: {
    summary?: CompletionSummary;
    summaryFails?: boolean;
    printResult?: PrintResult;
  } = {},
) {
  return createFakeApiClient([
    {
      path: "/weighing-session/batches/B-24187/summary",
      method: "GET",
      ...(options.summaryFails === true
        ? {
            error: {
              code: "STATION_UNREACHABLE",
              message: "The station could not be reached",
              isUnreachable: true,
            },
            status: 0,
          }
        : { body: options.summary ?? SUMMARY }),
    },
    {
      path: "/tickets/B-24187/retry",
      method: "POST",
      body:
        options.printResult ??
        ({
          batchId: "B-24187",
          state: "PRINTED",
          idempotencyKey: "key-1",
          isReprint: false,
          printedAt: "2026-12-04T07:52:00.000Z",
          ticket: TICKET,
        } satisfies PrintResult),
    },
    {
      path: "/tickets/B-24187/reprint",
      method: "POST",
      body: {
        batchId: "B-24187",
        state: "PRINTED",
        idempotencyKey: "key-2",
        isReprint: true,
        printedAt: "2026-12-04T07:55:00.000Z",
        ticket: {
          ...TICKET,
          isReprint: true,
          statusLine: "REPRINT - ALL WITHIN TOLERANCE",
        },
      } satisfies PrintResult,
    },
    {
      path: "/writeback/batches/B-24187/retry",
      method: "POST",
      body: {
        batchId: "B-24187",
        state: "CONFIRMED",
        confirmedAt: "2026-12-04T07:52:00.000Z",
        idempotencyKey: "key-3",
      },
    },
  ]);
}

describe("the completion flow", () => {
  it("reads the summary of the batch when the screen opens", async () => {
    const client = clientAnswering();
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    expect(result.current.summary).toEqual(SUMMARY);
    expect(client.countOf("/weighing-session/batches/B-24187/summary")).toBe(1);
  });

  it("shows the summary the API sent, without recomputing it", async () => {
    // The screen must not add the components up and must not decide the tolerance answer for
    // itself. A summary whose numbers say one thing and whose components say another proves it:
    // the screen has to show what it was told.
    const first = SUMMARY.components[0];
    if (first === undefined) {
      throw new Error("The summary under test has no component");
    }
    const odd: CompletionSummary = {
      ...SUMMARY,
      components: [
        {
          ...first,
          status: "OVERRIDDEN",
          actualMg: 9_999_999,
        },
      ],
      totalDispensedMg: 42,
      elapsedMs: 1_234,
      allWithinTolerance: false,
    };
    const client = clientAnswering({ summary: odd });
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    expect(result.current.summary?.totalDispensedMg).toBe(42);
    expect(result.current.summary?.elapsedMs).toBe(1_234);
    expect(result.current.summary?.allWithinTolerance).toBe(false);
  });

  it("shows the write-back's state as the API stated it", async () => {
    const pending: CompletionSummary = {
      ...SUMMARY,
      writeback: {
        state: "PENDING",
        confirmedAt: null,
        failureReason: "ORGATEX_UNREACHABLE",
      },
    };
    const client = clientAnswering({ summary: pending });
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    expect(result.current.summary?.writeback.state).toBe("PENDING");
    expect(result.current.summary?.writeback.confirmedAt).toBeNull();
  });

  it("shows the station as unreachable when the station cannot be reached", async () => {
    const client = clientAnswering({ summaryFails: true });
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.error).toBe("unavailable");
    expect(result.current.summary).toBeNull();
  });

  it("shows no summary when the station cannot be reached", async () => {
    // A failed read leaves nothing behind: a stale summary of a batch that may have been weighed
    // again would be a lie.
    const client = clientAnswering({ summaryFails: true });
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.summary).toBeNull();
  });

  it("prints the ticket through the idempotent retry route", async () => {
    const client = clientAnswering();
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.print();
    });

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/tickets/B-24187/retry",
    });
    expect(result.current.printState).toBe("PRINTED");
  });

  it("shows the ticket the printer was sent, not one the screen made up", async () => {
    const client = clientAnswering();
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.print();
    });

    expect(result.current.ticket).toEqual(TICKET);
    expect(result.current.ticket?.barcode).toBe("B-24187");
  });

  it("shows the print's state when the printer could not print", async () => {
    const client = clientAnswering({
      printResult: {
        batchId: "B-24187",
        state: "FAILED",
        idempotencyKey: "key-1",
        isReprint: false,
        failureReason: "PRINTER_UNREACHABLE",
        ticket: TICKET,
      },
    });
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.print();
    });

    expect(result.current.printState).toBe("FAILED");
    expect(result.current.printFailure).toBe("PRINTER_UNREACHABLE");
  });

  it("reprints the ticket through the reprint route", async () => {
    const client = clientAnswering();
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.reprint();
    });

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/tickets/B-24187/reprint",
    });
    expect(result.current.ticket?.isReprint).toBe(true);
  });

  it("retries the pending write-back and shows the new state", async () => {
    const pending: CompletionSummary = {
      ...SUMMARY,
      writeback: {
        state: "PENDING",
        confirmedAt: null,
        failureReason: "ORGATEX_UNREACHABLE",
      },
    };
    const client = clientAnswering({ summary: pending });
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.retryWriteback();
    });

    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/writeback/batches/B-24187/retry",
    });
    expect(result.current.summary?.writeback.state).toBe("CONFIRMED");
    expect(result.current.summary?.writeback.confirmedAt).toBe(
      "2026-12-04T07:52:00.000Z",
    );
  });

  it("shows the failure when the write-back cannot be retried", async () => {
    const client = createFakeApiClient([
      {
        path: "/weighing-session/batches/B-24187/summary",
        method: "GET",
        body: SUMMARY,
      },
      {
        path: "/writeback/batches/B-24187/retry",
        method: "POST",
        error: {
          code: "WRITEBACK_NOT_PENDING",
          message: "This batch has no pending write-back",
        },
        status: 404,
      },
    ]);
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.retryWriteback();
    });

    expect(result.current.error).toBe("failed");
    // The summary is left as it was: a refused retry does not change what was weighed.
    expect(result.current.summary).toEqual(SUMMARY);
  });

  it("reads the summary again when the operator asks for a refresh", async () => {
    const client = clientAnswering();
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.refresh();
    });

    expect(client.countOf("/weighing-session/batches/B-24187/summary")).toBe(2);
  });

  it("does not poll the summary", async () => {
    // The summary is read from the stored records, so it cannot go stale on the server side, and a
    // terminal left on all shift should not carry an always-on timer for it.
    const client = clientAnswering();
    renderHook(() => useCompletion({ client, batchId: "B-24187" }));

    await waitFor(() => {
      expect(client.countOf("/weighing-session/batches/B-24187/summary")).toBe(
        1,
      );
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    expect(client.countOf("/weighing-session/batches/B-24187/summary")).toBe(1);
  });

  it("weighs nothing: the flow calls no route that records a weight", async () => {
    const client = clientAnswering();
    const { result } = renderHook(() =>
      useCompletion({ client, batchId: "B-24187" }),
    );

    await waitFor(() => {
      expect(result.current.summary).not.toBeNull();
    });
    await act(async () => {
      await result.current.print();
    });

    // The only calls the screen makes are the read, the print and the retry. There is no route
    // here that could weigh anything.
    const paths = client.calls.map((call) => call.path);
    expect(paths).toEqual([
      "/weighing-session/batches/B-24187/summary",
      "/tickets/B-24187/retry",
    ]);
  });
});
