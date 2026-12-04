import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import {
  attemptConfirmation,
  isConfirmationBlockReason,
  printTicket,
  readConfirmationGate,
  readPendingWritebacks,
  readScaleStatus,
  retryPrint,
  retryWriteback,
  CONFIRMATION_BLOCK_REASONS,
} from "./device-failures";
import type { TicketSummary } from "./device-failures";

/**
 * The failure-facing calls, and the exact paths and bodies they use.
 *
 * **Every path here was read in the API's own route files.** A path that is wrong is a call that
 * fails in production and nowhere else, so the paths are asserted one by one.
 */

const SUMMARY: TicketSummary = {
  batchId: "B-24187",
  orderNumber: "SO-7781",
  machine: "MV-01",
  shade: "Deep Navy",
  date: "2026-11-04",
  operator: "OP-12",
  components: [
    { name: "Navy 2B", kind: "DYE", targetMg: 1500, actualMg: 1502 },
  ],
};

describe("the scale's status", () => {
  it("reads the scale's own status route", async () => {
    const client = createFakeApiClient([
      {
        method: "GET",
        path: "/scales/precision/status",
        body: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: null,
          isCalibrationDue: false,
          isAvailable: true,
          isStable: true,
        },
      },
    ]);

    const status = await readScaleStatus(client, "precision");

    expect(client.calls).toEqual([
      { method: "GET", path: "/scales/precision/status" },
    ]);
    expect(status.isAvailable).toBe(true);
  });

  it("encodes a scale id that needs it", async () => {
    const client = createFakeApiClient([
      {
        method: "GET",
        path: "/scales/heavy%20duty/status",
        body: {
          scaleId: "heavy duty",
          isConnected: false,
          calibrationDueDate: null,
          isCalibrationDue: false,
          isAvailable: false,
          isStable: false,
        },
      },
    ]);

    await readScaleStatus(client, "heavy duty");

    expect(client.calls[0]?.path).toBe("/scales/heavy%20duty/status");
  });
});

describe("the confirmation gate", () => {
  it("reads the gate's own route", async () => {
    const client = createFakeApiClient([
      {
        method: "GET",
        path: "/scales/precision/confirmation-gate",
        body: {
          scaleId: "precision",
          canConfirm: false,
          reasons: ["SCALE_UNAVAILABLE"],
          message: "The scale is not available.",
        },
      },
    ]);

    const gate = await readConfirmationGate(client, "precision");

    expect(client.calls).toEqual([
      { method: "GET", path: "/scales/precision/confirmation-gate" },
    ]);
    expect(gate.canConfirm).toBe(false);
    expect(gate.reasons).toEqual(["SCALE_UNAVAILABLE"]);
  });

  it("attempts a confirmation on the attempt route", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/scales/precision/confirmation-attempt",
        body: {
          scaleId: "precision",
          canConfirm: true,
          reasons: [],
          message: "",
        },
      },
    ]);

    const verdict = await attemptConfirmation(client, "precision");

    expect(client.calls).toEqual([
      {
        method: "POST",
        path: "/scales/precision/confirmation-attempt",
        body: {},
      },
    ]);
    expect(verdict.canConfirm).toBe(true);
  });

  it("sends the weighing context when it is given one", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/scales/precision/confirmation-attempt",
        body: {
          scaleId: "precision",
          canConfirm: true,
          reasons: [],
          message: "",
        },
      },
    ]);

    await attemptConfirmation(client, "precision", {
      target: 1500,
      tolerance: 8,
      scale: {
        id: "precision",
        name: "Precision scale",
        capacity: 3000,
        resolution: 1,
        displayDecimals: 3,
      },
    });

    expect(client.calls[0]?.body).toEqual({
      target: 1500,
      tolerance: 8,
      scale: {
        id: "precision",
        name: "Precision scale",
        capacity: 3000,
        resolution: 1,
        displayDecimals: 3,
      },
    });
  });

  it("names every reason the gate knows", () => {
    expect(CONFIRMATION_BLOCK_REASONS).toEqual([
      "READING_NOT_STABLE",
      "SCALE_UNAVAILABLE",
      "SCALE_OUT_OF_CALIBRATION",
      "READING_NOT_ACCEPTABLE",
    ]);
  });

  it("knows a reason from a reason that is not one", () => {
    expect(isConfirmationBlockReason("SCALE_UNAVAILABLE")).toBe(true);
    expect(isConfirmationBlockReason("SOMETHING_ELSE")).toBe(false);
    expect(isConfirmationBlockReason(undefined)).toBe(false);
  });
});

describe("the pending write-backs", () => {
  it("reads the pending list and returns its entries", async () => {
    const client = createFakeApiClient([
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
    ]);

    const pending = await readPendingWritebacks(client);

    expect(client.calls).toEqual([
      { method: "GET", path: "/writeback/pending" },
    ]);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.batchId).toBe("B-24187");
    expect(pending[0]?.state).toBe("PENDING");
  });

  it("returns nothing when the list is empty", async () => {
    const client = createFakeApiClient([
      { method: "GET", path: "/writeback/pending", body: { pending: [] } },
    ]);

    expect(await readPendingWritebacks(client)).toEqual([]);
  });
});

describe("the write-back's retry", () => {
  it("posts to the batch's own retry route", async () => {
    const client = createFakeApiClient([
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
    ]);

    const result = await retryWriteback(client, "B-24187");

    expect(client.calls).toEqual([
      { method: "POST", path: "/writeback/batches/B-24187/retry" },
    ]);
    expect(result.state).toBe("CONFIRMED");
  });

  it("encodes a batch id that needs it", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/writeback/batches/B%2F24187/retry",
        body: {
          batchId: "B/24187",
          state: "CONFIRMED",
          confirmedAt: "2026-11-04T10:00:00Z",
          idempotencyKey: "digest",
        },
      },
    ]);

    await retryWriteback(client, "B/24187");

    expect(client.calls[0]?.path).toBe("/writeback/batches/B%2F24187/retry");
  });

  it("throws when the batch has nothing pending", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/writeback/batches/B-24187/retry",
        status: 404,
        error: {
          code: "WRITEBACK_NOT_PENDING",
          message: "This batch has no pending write-back",
        },
      },
    ]);

    await expect(retryWriteback(client, "B-24187")).rejects.toThrow();
  });
});

describe("the print", () => {
  it("posts the summary to the print route", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/tickets/print",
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
    ]);

    const result = await printTicket(client, SUMMARY);

    expect(client.calls).toEqual([
      { method: "POST", path: "/tickets/print", body: SUMMARY },
    ]);
    expect(result.state).toBe("PRINTED");
  });

  it("reads a failed print as an outcome rather than a failed call", async () => {
    const client = createFakeApiClient([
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
    ]);

    const result = await printTicket(client, SUMMARY);

    expect(result.state).toBe("FAILED");
    expect(result.failureReason).toBe("The printer is not available.");
  });

  it("retries a print on the batch's own retry route", async () => {
    const client = createFakeApiClient([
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
    ]);

    const result = await retryPrint(client, "B-24187");

    expect(client.calls).toEqual([
      { method: "POST", path: "/tickets/B-24187/retry" },
    ]);
    expect(result.state).toBe("PRINTED");
  });

  it("throws when the batch has no print job", async () => {
    const client = createFakeApiClient([
      {
        method: "POST",
        path: "/tickets/B-24187/retry",
        status: 404,
        error: {
          code: "PRINT_JOB_NOT_FOUND",
          message: "This batch has no print job",
        },
      },
    ]);

    await expect(retryPrint(client, "B-24187")).rejects.toThrow();
  });
});
