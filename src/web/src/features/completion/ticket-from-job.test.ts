import { describe, expect, it } from "vitest";

import type { PrintJob, TicketSummary } from "../../api/completion";
import { createTextReader } from "../../text/use-text";
import { ticketFromJob, ticketOfBatch } from "./ticket-from-job";

/**
 * The ticket the screen rebuilds from a print job.
 *
 * **The preview must be the ticket that was printed.** The job holds the summary the ticket was
 * built from, and these tests prove the screen turns it back into the same label: the same
 * quantities in the same units, the same truncated names, the same status line and the same
 * barcode.
 */

/** The summary a ticket is built from. */
const SUMMARY: TicketSummary = {
  batchId: "B-24187",
  orderNumber: "SO-9931",
  machine: "JET-04",
  shade: "Teal 4C",
  date: "2026-12-04T07:48:22.000Z",
  operator: "R. Karim",
  batchStatus: "WEIGHED",
  components: [
    {
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      targetMg: 1_240_000,
      actualMg: 1_241_500,
    },
    {
      name: "Sodium Sulphate",
      kind: "AUXILIARY",
      targetMg: 24_000_000,
      actualMg: 24_004_000,
    },
  ],
};

/** The reader the app uses, so the words on the label are the words the table holds. */
const TEXT = createTextReader();

/** A print job of a batch. */
function jobOf(overrides: Partial<PrintJob> = {}): PrintJob {
  return {
    idempotencyKey: "key-1",
    batchId: "B-24187",
    state: "PRINTED",
    isReprint: false,
    printedAt: "2026-12-04T07:48:25.000Z",
    summary: SUMMARY,
    ...overrides,
  };
}

describe("the ticket the screen rebuilds from a print job", () => {
  it("carries the batch's own fields", () => {
    const ticket = ticketFromJob(jobOf(), TEXT);

    expect(ticket?.batchId).toBe("B-24187");
    expect(ticket?.orderNumber).toBe("SO-9931");
    expect(ticket?.machine).toBe("JET-04");
    expect(ticket?.shade).toBe("Teal 4C");
    expect(ticket?.operator).toBe("R. Karim");
  });

  it("writes the barcode of the batch", () => {
    // The barcode's value is the batch id, so the label on the container names the batch.
    expect(ticketFromJob(jobOf(), TEXT)?.barcode).toBe("B-24187");
  });

  it("writes a dye in grams and an auxiliary in kilograms, as the API's builder does", () => {
    // The preview must agree with the label on the container. A preview that said "1.2415 kg"
    // where the label said "1241.500 g" would be a screen that argues with the printer.
    const ticket = ticketFromJob(jobOf(), TEXT);

    expect(ticket?.components[0]?.target).toEqual({
      value: "1240.000",
      unit: "g",
    });
    expect(ticket?.components[0]?.actual).toEqual({
      value: "1241.500",
      unit: "g",
    });
    expect(ticket?.components[1]?.target).toEqual({
      value: "24.000000",
      unit: "kg",
    });
    expect(ticket?.components[1]?.actual).toEqual({
      value: "24.004000",
      unit: "kg",
    });
  });

  it("says the batch was within tolerance when there is no override", () => {
    expect(ticketFromJob(jobOf(), TEXT)?.statusLine).toBe(
      "ALL WITHIN TOLERANCE",
    );
  });

  it("names the override when there is one, and never says it was within tolerance", () => {
    const ticket = ticketFromJob(
      jobOf({
        summary: {
          ...SUMMARY,
          override: {
            reason: "The container was already charged",
            authorizedBy: "S. Ahmed",
          },
        },
      }),
      TEXT,
    );

    expect(ticket?.statusLine).toBe(
      "OVERRIDE: The container was already charged",
    );
    expect(ticket?.override?.authorizedBy).toBe("S. Ahmed");
    expect(ticket?.statusLine).not.toContain("ALL WITHIN TOLERANCE");
  });

  it("says the override alone when the reason is empty", () => {
    const ticket = ticketFromJob(
      jobOf({
        summary: {
          ...SUMMARY,
          override: { reason: "   ", authorizedBy: "S. Ahmed" },
        },
      }),
      TEXT,
    );

    expect(ticket?.statusLine).toBe("OVERRIDE");
  });

  it("marks a reprint, so a replacement is never mistaken for the original", () => {
    const ticket = ticketFromJob(jobOf({ isReprint: true }), TEXT);

    expect(ticket?.isReprint).toBe(true);
    expect(ticket?.statusLine).toBe("REPRINT - ALL WITHIN TOLERANCE");
  });

  it("truncates a long component name and keeps the full name in the data", () => {
    const longName = "Remazol Brill. Blue RSPL Extra Concentrated";
    const ticket = ticketFromJob(
      jobOf({
        summary: {
          ...SUMMARY,
          components: [
            {
              name: longName,
              kind: "DYE",
              targetMg: 1_240_000,
              actualMg: 1_241_500,
            },
          ],
        },
      }),
      TEXT,
    );

    expect(ticket?.components[0]?.name).toHaveLength(24);
    expect(ticket?.components[0]?.name.endsWith("…")).toBe(true);
    expect(ticket?.fullNames[0]).toBe(longName);
  });

  it("has no ticket for a job that never printed", () => {
    // There is no ticket to preview for a print that did not happen, and the screen says so in
    // words rather than drawing an empty label.
    expect(ticketFromJob(jobOf({ state: "FAILED" }), TEXT)).toBeNull();
  });

  it("takes the newest printed job of the batch", () => {
    // A reprint is a second job under its own key, and it is the one the operator is holding.
    const ticket = ticketOfBatch(
      [
        jobOf(),
        jobOf({
          idempotencyKey: "key-2",
          isReprint: true,
          summary: {
            ...SUMMARY,
            override: {
              reason: "Accepted on a supervisor's judgement",
              authorizedBy: "S. Ahmed",
            },
          },
        }),
      ],
      TEXT,
    );

    expect(ticket?.isReprint).toBe(true);
    expect(ticket?.statusLine).toContain("OVERRIDE");
  });

  it("skips a failed job and shows the printed one before it", () => {
    const ticket = ticketOfBatch(
      [jobOf(), jobOf({ idempotencyKey: "key-2", state: "FAILED" })],
      TEXT,
    );

    expect(ticket?.isReprint).toBe(false);
  });

  it("has no ticket for a batch that never printed one", () => {
    expect(ticketOfBatch([], TEXT)).toBeNull();
    expect(ticketOfBatch([jobOf({ state: "FAILED" })], TEXT)).toBeNull();
  });
});
