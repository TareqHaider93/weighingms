import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import {
  printTicket,
  readBatchSummary,
  reprintTicket,
  retryWriteback,
  type CompletionSummary,
  type PrintResult,
  type Ticket,
} from "./completion";

/**
 * The summary of a finished batch, as the API sends it.
 *
 * **The seed data lives in the test files, not in the components.** The summary is a read model over
 * the stored weighing records, and the screen renders whatever the API sends: a screen that carried
 * its own summary would be a screen the story forbids.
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
const TICKET: Ticket = {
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

/** A print result, as the API answers it. */
const PRINT_RESULT: PrintResult = {
  batchId: "B-24187",
  state: "PRINTED",
  idempotencyKey: "key-1",
  isReprint: false,
  printedAt: "2026-12-04T07:48:25.000Z",
  ticket: TICKET,
};

describe("the completion client's calls", () => {
  it("reads the summary of a batch by its id", async () => {
    const client = createFakeApiClient([
      {
        path: "/weighing-session/batches/B-24187/summary",
        method: "GET",
        body: SUMMARY,
      },
    ]);

    const summary = await readBatchSummary(client, "B-24187");

    expect(summary).toEqual(SUMMARY);
    expect(client.calls).toContainEqual({
      method: "GET",
      path: "/weighing-session/batches/B-24187/summary",
    });
  });

  it("keeps every field of the summary, including the tolerance answer", async () => {
    // The screen renders the summary whole, so a field the UI needs cannot be dropped from the
    // client's type without this failing.
    const client = createFakeApiClient([
      {
        path: "/weighing-session/batches/B-24187/summary",
        method: "GET",
        body: SUMMARY,
      },
    ]);

    const summary = await readBatchSummary(client, "B-24187");

    expect(summary.allWithinTolerance).toBe(true);
    expect(summary.totalDispensedMg).toBe(35_322_000);
    expect(summary.elapsedMs).toBe(442_000);
    expect(summary.operatorName).toBe("R. Karim");
    expect(summary.writeback.state).toBe("CONFIRMED");
    expect(summary.writeback.confirmedAt).toBe("2026-12-04T07:48:22.000Z");
    expect(summary.print.state).toBe("PRINTED");
    expect(summary.components).toHaveLength(1);
  });

  it("prints the ticket through the retry route, which is the idempotent one", async () => {
    const client = createFakeApiClient([
      { path: "/tickets/B-24187/retry", method: "POST", body: PRINT_RESULT },
    ]);

    const result = await printTicket(client, "B-24187");

    expect(result.ticket).toEqual(TICKET);
    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/tickets/B-24187/retry",
    });
  });

  it("reprints the ticket through the reprint route", async () => {
    const client = createFakeApiClient([
      {
        path: "/tickets/B-24187/reprint",
        method: "POST",
        body: { ...PRINT_RESULT, isReprint: true },
      },
    ]);

    const result = await reprintTicket(client, "B-24187");

    expect(result.isReprint).toBe(true);
    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/tickets/B-24187/reprint",
    });
  });

  it("retries the write-back through the write-back's own route", async () => {
    const client = createFakeApiClient([
      {
        path: "/writeback/batches/B-24187/retry",
        method: "POST",
        body: {
          batchId: "B-24187",
          state: "CONFIRMED",
          confirmedAt: "2026-12-04T07:52:00.000Z",
          idempotencyKey: "key-2",
        },
      },
    ]);

    const result = await retryWriteback(client, "B-24187");

    expect(result.state).toBe("CONFIRMED");
    expect(client.calls).toContainEqual({
      method: "POST",
      path: "/writeback/batches/B-24187/retry",
    });
  });

  it("escapes the batch id in the path, so a stray slash cannot change the route", async () => {
    const client = createFakeApiClient();

    await expect(readBatchSummary(client, "B 24/187")).rejects.toThrow();

    expect(client.calls[0]?.path).toBe(
      "/weighing-session/batches/B%2024%2F187/summary",
    );
  });
});
