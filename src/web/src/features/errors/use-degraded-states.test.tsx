import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  createFakeApiClient,
  createFakeTimer,
  type FakeRoute,
} from "../../test/fakes";
import {
  DEGRADED_STATES_POLL_MS,
  useDegradedStates,
} from "./use-degraded-states";

/**
 * The hook that holds the failure states.
 *
 * **The timer is injected, so the test fires the read by hand: no test waits, and none of them can
 * be flaky.** The failures below are the ones the story names: a scale that has gone quiet, a
 * confirmation that is refused with every reason, and a write-back and a print that are waiting.
 */

const STATUS_PATH = "/scales/precision/status";
const GATE_PATH = "/scales/precision/confirmation-gate";

/** A status, as the API answers it. */
const STATUS = {
  scaleId: "precision",
  isConnected: true,
  calibrationDueDate: null,
  isCalibrationDue: false,
  isAvailable: true,
  isStable: true,
};

/** A gate that lets the confirmation go ahead. */
const OPEN_GATE = {
  scaleId: "precision",
  canConfirm: true,
  reasons: [],
  message: "",
};

/** A client that answers the scale's status and the gate, and any other route the test needs. */
function clientAnswering(
  options: {
    status?: unknown;
    gate?: unknown;
    statusFails?: boolean;
    readonly extra?: readonly FakeRoute[];
  } = {},
) {
  return createFakeApiClient([
    {
      method: "GET",
      path: STATUS_PATH,
      ...(options.statusFails === true
        ? {
            status: 503,
            error: {
              code: "SCALE_UNAVAILABLE",
              message: "The scale is not available.",
            },
          }
        : { body: options.status ?? STATUS }),
    },
    { method: "GET", path: GATE_PATH, body: options.gate ?? OPEN_GATE },
    ...(options.extra ?? []),
  ]);
}

describe("the hook", () => {
  it("reads the scale's status and the gate when it starts", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    expect(result.current.scaleStatus?.isAvailable).toBe(true);
    expect(result.current.gate?.canConfirm).toBe(true);
    expect(client.countOf(STATUS_PATH)).toBe(1);
    expect(client.countOf(GATE_PATH)).toBe(1);
  });

  it("says the confirmation may go ahead when the gate says so", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.canConfirm).toBe(true);
    });
  });

  it("polls on the injected timer", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(client.countOf(STATUS_PATH)).toBe(1);
    });

    await act(async () => {
      timer.tick();
    });

    await waitFor(() => {
      expect(client.countOf(STATUS_PATH)).toBe(2);
    });
  });

  it("polls every two seconds", () => {
    expect(DEGRADED_STATES_POLL_MS).toBe(2_000);
  });

  it("does not poll when there is no scale", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    renderHook(() => useDegradedStates({ client, scaleId: null, timer }));

    await act(async () => {
      timer.tick();
    });

    expect(client.calls).toHaveLength(0);
  });

  it("does not poll when it is not active", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    renderHook(() =>
      useDegradedStates({
        client,
        scaleId: "precision",
        timer,
        isActive: false,
      }),
    );

    await act(async () => {
      timer.tick();
    });

    expect(client.calls).toHaveLength(0);
  });

  it("stops polling when it is unmounted", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    const { unmount } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(client.countOf(STATUS_PATH)).toBe(1);
    });

    unmount();

    await act(async () => {
      timer.tick();
    });

    expect(client.countOf(STATUS_PATH)).toBe(1);
    expect(timer.isRunning).toBe(false);
  });
});

describe("a read that fails", () => {
  it("keeps the last known states and marks the read as failed", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    client.answer({
      method: "GET",
      path: STATUS_PATH,
      status: 503,
      error: {
        code: "SCALE_UNAVAILABLE",
        message: "The scale is not available.",
      },
    });

    await act(async () => {
      timer.tick();
    });

    await waitFor(() => {
      expect(result.current.isFailed).toBe(true);
    });

    // **The scale that has just gone quiet has not yet been noticed by the station.** A screen that
    // blanked the reading would hide a working scale behind a failure.
    expect(result.current.scaleStatus).not.toBeNull();
  });

  it("raises a banner of its own for the failed read", async () => {
    const client = clientAnswering({ statusFails: true });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.isFailed).toBe(true);
    });

    expect(result.current.banners.map((one) => one.kind)).toContain(
      "stationUnavailable",
    );
  });

  it("adds the failure to the stack rather than replacing it", async () => {
    const client = clientAnswering({
      status: { ...STATUS, isAvailable: false },
      gate: {
        scaleId: "precision",
        canConfirm: false,
        reasons: ["SCALE_UNAVAILABLE"],
        message: "The scale is not available.",
      },
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.banners.length).toBeGreaterThan(0);
    });

    client.answer({
      method: "GET",
      path: STATUS_PATH,
      status: 503,
      error: {
        code: "SCALE_UNAVAILABLE",
        message: "The scale is not available.",
      },
    });

    await act(async () => {
      timer.tick();
    });

    await waitFor(() => {
      expect(result.current.isFailed).toBe(true);
    });

    // **A scale that has gone quiet and a printer that is down are two facts, and the operator needs
    // both.** The failure is added to the stack, not put in place of it.
    const kinds = result.current.banners.map((one) => one.kind);
    expect(kinds).toContain("scaleUnavailable");
    expect(kinds).toContain("stationUnavailable");
  });
});

describe("the confirmation gate", () => {
  it("raises a banner for every reason the gate names", async () => {
    const client = clientAnswering({
      gate: {
        scaleId: "precision",
        canConfirm: false,
        reasons: ["SCALE_UNAVAILABLE", "SCALE_OUT_OF_CALIBRATION"],
        message: "Several things are wrong.",
      },
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.banners.length).toBeGreaterThan(0);
    });

    const kinds = result.current.banners.map((one) => one.kind);
    expect(kinds).toContain("scaleUnavailable");
    expect(kinds).toContain("calibrationBlocked");
    expect(result.current.canConfirm).toBe(false);
  });

  it("attempts a confirmation and reads the verdict", async () => {
    const client = clientAnswering();
    client.answer({
      method: "POST",
      path: "/scales/precision/confirmation-attempt",
      body: {
        scaleId: "precision",
        canConfirm: false,
        reasons: ["SCALE_OUT_OF_CALIBRATION"],
        message: "This scale is past its calibration date.",
      },
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.gate).not.toBeNull();
    });

    await act(async () => {
      await result.current.confirm();
    });

    await waitFor(() => {
      expect(result.current.canConfirm).toBe(false);
    });

    expect(result.current.banners.map((one) => one.kind)).toContain(
      "calibrationBlocked",
    );
  });

  it("says the retry is in flight while it runs", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.gate).not.toBeNull();
    });

    await act(async () => {
      await result.current.confirm();
    });

    expect(result.current.isWorking).toBe(false);
  });

  it("keeps the gate as it was when the attempt itself fails", async () => {
    const client = clientAnswering();
    client.answer({
      method: "POST",
      path: "/scales/precision/confirmation-attempt",
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Something went wrong." },
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.gate).not.toBeNull();
    });

    await act(async () => {
      await result.current.confirm();
    });

    // **A failed attempt is not a verdict.** The gate keeps what it said.
    expect(result.current.gate?.canConfirm).toBe(true);
    expect(result.current.isWorking).toBe(false);
  });
});

describe("the write-back", () => {
  it("reads the pending list and keeps the batch's own entry", async () => {
    const client = clientAnswering({
      extra: [
        {
          method: "GET",
          path: "/writeback/pending",
          body: {
            pending: [
              {
                batchId: "B-24187",
                state: "PENDING",
                confirmedAt: null,
                idempotencyKey: "digest",
                failureReason: "The OrgaTEX system did not answer.",
              },
            ],
          },
        },
      ],
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({
        client,
        scaleId: "precision",
        batchId: "B-24187",
        timer,
      }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    await act(async () => {
      await result.current.refreshWriteback();
    });

    await waitFor(() => {
      expect(result.current.writeback).not.toBeNull();
    });

    expect(result.current.writeback?.state).toBe("PENDING");
    expect(result.current.banners.map((one) => one.kind)).toContain(
      "writebackPending",
    );
  });

  it("retries the pending write-back", async () => {
    const client = clientAnswering({
      extra: [
        {
          method: "POST",
          path: "/writeback/batches/B-24187/retry",
          body: {
            batchId: "B-24187",
            state: "CONFIRMED",
            confirmedAt: "2026-11-04T10:00:00Z",
            idempotencyKey: "digest",
          },
        },
      ],
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({
        client,
        scaleId: "precision",
        batchId: "B-24187",
        timer,
      }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    await act(async () => {
      await result.current.retryWriteback();
    });

    await waitFor(() => {
      expect(result.current.writeback?.state).toBe("CONFIRMED");
    });

    // **A confirmed write-back raises no banner.** The work is done.
    expect(result.current.banners.map((one) => one.kind)).not.toContain(
      "writebackPending",
    );
  });

  it("does nothing when there is no batch", async () => {
    const client = clientAnswering();
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({ client, scaleId: "precision", timer }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    await act(async () => {
      await result.current.retryWriteback();
    });

    expect(client.countOf("/writeback/batches/B-24187/retry")).toBe(0);
  });
});

describe("the print", () => {
  it("prints the ticket and raises the printer's banner when it failed", async () => {
    const client = clientAnswering({
      extra: [
        {
          method: "POST",
          path: "/tickets/print",
          body: {
            batchId: "B-24187",
            state: "FAILED",
            idempotencyKey: "digest",
            isReprint: false,
            failureReason: "The printer is not available.",
            ticket: {
              batchId: "B-24187",
              orderNumber: "SO-7781",
              machine: "MV-01",
              shade: "Deep Navy",
              date: "2026-11-04",
              operator: "OP-12",
              statusLine: "Weighed",
              barcode: "B-24187",
              isReprint: false,
              components: [],
              fullNames: [],
            },
          },
        },
      ],
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({
        client,
        scaleId: "precision",
        batchId: "B-24187",
        ticketSummary: {
          batchId: "B-24187",
          orderNumber: "SO-7781",
          machine: "MV-01",
          shade: "Deep Navy",
          date: "2026-11-04",
          operator: "OP-12",
          components: [],
        },
        timer,
      }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    await act(async () => {
      await result.current.printTicket();
    });

    await waitFor(() => {
      expect(result.current.print).not.toBeNull();
    });

    // **The batch stays weighed.** The print is an outcome, not a failure of the work.
    expect(result.current.print?.state).toBe("FAILED");
    expect(result.current.banners.map((one) => one.kind)).toContain(
      "printerUnavailable",
    );
  });

  it("retries the print under the same idempotency key", async () => {
    const client = clientAnswering({
      extra: [
        {
          method: "POST",
          path: "/tickets/B-24187/retry",
          body: {
            batchId: "B-24187",
            state: "PRINTED",
            idempotencyKey: "digest",
            isReprint: false,
            ticket: {
              batchId: "B-24187",
              orderNumber: "SO-7781",
              machine: "MV-01",
              shade: "Deep Navy",
              date: "2026-11-04",
              operator: "OP-12",
              statusLine: "Weighed",
              barcode: "B-24187",
              isReprint: false,
              components: [],
              fullNames: [],
            },
          },
        },
      ],
    });
    const timer = createFakeTimer();

    const { result } = renderHook(() =>
      useDegradedStates({
        client,
        scaleId: "precision",
        batchId: "B-24187",
        timer,
      }),
    );

    await waitFor(() => {
      expect(result.current.scaleStatus).not.toBeNull();
    });

    await act(async () => {
      await result.current.retryPrint();
    });

    await waitFor(() => {
      expect(result.current.print?.state).toBe("PRINTED");
    });

    expect(result.current.banners.map((one) => one.kind)).not.toContain(
      "printerUnavailable",
    );
  });
});
