import { quantityFromDecimal } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  barcodeFor,
  buildReprint,
  buildTicket,
  MAX_COMPONENT_NAME_LENGTH,
  MAX_OVERRIDE_REASON_LENGTH,
  reprintStatusLine,
  ticketQuantity,
  truncateForDisplay,
} from "./ticket-builder";
import { ALL_WITHIN_TOLERANCE } from "./ticket-status-line";
import type { TicketSummary } from "./ticket-types";

/** The B-24187 scenario, seeded from the workbook: five components, two dyes and three auxiliaries. */
function summary(overrides: Partial<TicketSummary> = {}): TicketSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    shade: "Teal 4C",
    date: "2026-08-04 07:48",
    operator: "R. Karim",
    components: [
      {
        name: "Remazol Brill. Blue RSPL",
        kind: "DYE",
        targetMg: quantityFromDecimal("1240.0", "g"),
        actualMg: quantityFromDecimal("1241.5", "g"),
      },
      {
        name: "Levene Yellow 4RS",
        kind: "DYE",
        targetMg: quantityFromDecimal("386.0", "g"),
        actualMg: quantityFromDecimal("386.0", "g"),
      },
      {
        name: "Levene Red 3RS",
        kind: "DYE",
        targetMg: quantityFromDecimal("94.0", "g"),
        actualMg: quantityFromDecimal("94.2", "g"),
      },
      {
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        targetMg: quantityFromDecimal("24.000", "kg"),
        actualMg: quantityFromDecimal("23.980", "kg"),
      },
      {
        name: "Sodium Carbonate",
        kind: "AUXILIARY",
        targetMg: quantityFromDecimal("9.600", "kg"),
        actualMg: quantityFromDecimal("9.600", "kg"),
      },
    ],
    ...overrides,
  };
}

describe("buildTicket", () => {
  it("carries the batch fields of the summary", () => {
    const ticket = buildTicket(summary());

    expect(ticket.batchId).toBe("B-24187");
    expect(ticket.orderNumber).toBe("SO-9931");
    expect(ticket.machine).toBe("JET-04");
    expect(ticket.shade).toBe("Teal 4C");
    expect(ticket.date).toBe("2026-08-04 07:48");
    expect(ticket.operator).toBe("R. Karim");
  });

  it("lists the five components of B-24187 with their target and actual", () => {
    const ticket = buildTicket(summary());

    expect(ticket.components).toHaveLength(5);
    expect(ticket.components[0]).toEqual({
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      target: { value: "1240.000", unit: "g" },
      actual: { value: "1241.500", unit: "g" },
    });
    expect(ticket.components[2]?.actual).toEqual({
      value: "94.200",
      unit: "g",
    });
  });

  it("states an auxiliary's quantity in kilograms and a dye's in grams", () => {
    const ticket = buildTicket(summary());

    expect(ticket.components[3]?.target).toEqual({
      value: "24.000000",
      unit: "kg",
    });
    expect(ticket.components[0]?.target).toEqual({
      value: "1240.000",
      unit: "g",
    });
  });

  it("carries a barcode of the batch id", () => {
    const ticket = buildTicket(summary());

    expect(ticket.barcode).toBe("B-24187");
    expect(barcodeFor("B-24187")).toBe("B-24187");
  });

  it("says ALL WITHIN TOLERANCE when there is no override", () => {
    const ticket = buildTicket(summary());

    expect(ticket.statusLine).toBe(ALL_WITHIN_TOLERANCE);
    expect(ticket.statusLine).toBe("ALL WITHIN TOLERANCE");
  });

  it("does not say ALL WITHIN TOLERANCE when there is an override, and names the override", () => {
    const ticket = buildTicket(
      summary({
        override: {
          reason: "Slightly under target, accepted by the supervisor",
          authorizedBy: "M. Ndlovu",
        },
      }),
    );

    expect(ticket.statusLine).not.toBe("ALL WITHIN TOLERANCE");
    expect(ticket.statusLine).toBe(
      "OVERRIDE: Slightly under target, accepted by the supervisor",
    );
  });

  it("keeps the override's authoriser in the data", () => {
    const ticket = buildTicket(
      summary({
        override: { reason: "Scale drift", authorizedBy: "M. Ndlovu" },
      }),
    );

    expect(ticket.override?.authorizedBy).toBe("M. Ndlovu");
  });

  it("shortens a very long override reason for the line and keeps the full one out of the way", () => {
    const reason =
      "A very long explanation of why the weighing was accepted instead of the target";
    const ticket = buildTicket(
      summary({ override: { reason, authorizedBy: "M. Ndlovu" } }),
    );

    expect(ticket.statusLine).toBe(
      `OVERRIDE: ${truncateForDisplay(reason, MAX_OVERRIDE_REASON_LENGTH)}`,
    );
    expect(ticket.statusLine.length).toBeLessThan(`OVERRIDE: ${reason}`.length);
    expect(ticket.statusLine.length).toBeLessThanOrEqual(
      "OVERRIDE: ".length + MAX_OVERRIDE_REASON_LENGTH,
    );
  });

  it("truncates a very long component name for display and keeps the full name in the data", () => {
    const longName =
      "Remazol Brilliant Blue RSPL 150% Liquid Dye Colour 300 g Container";
    const ticket = buildTicket(
      summary({
        components: [
          {
            name: longName,
            kind: "DYE",
            targetMg: quantityFromDecimal("1240.0", "g"),
            actualMg: quantityFromDecimal("1241.5", "g"),
          },
        ],
      }),
    );

    expect(ticket.components[0]?.name).not.toBe(longName);
    expect(ticket.components[0]?.name.length).toBeLessThanOrEqual(
      MAX_COMPONENT_NAME_LENGTH,
    );
    expect(ticket.fullNames[0]).toBe(longName);
  });

  it("leaves a name that fits alone", () => {
    const ticket = buildTicket(summary());

    expect(ticket.components[0]?.name).toBe("Remazol Brill. Blue RSPL");
    expect(ticket.fullNames[0]).toBe("Remazol Brill. Blue RSPL");
  });

  it("is not a reprint when it is built", () => {
    expect(buildTicket(summary()).isReprint).toBe(false);
  });

  it("carries the batch's own status when the summary states one", () => {
    const ticket = buildTicket(summary({ batchStatus: "PENDING" }));

    expect(ticket.batchStatus).toBe("PENDING");
  });

  it("has no batch status when the summary states none", () => {
    expect(buildTicket(summary()).batchStatus).toBeUndefined();
  });

  it("is a pure function of the summary", () => {
    expect(buildTicket(summary())).toEqual(buildTicket(summary()));
  });
});

describe("buildReprint", () => {
  it("marks the ticket as a reprint", () => {
    const reprint = buildReprint(buildTicket(summary()));

    expect(reprint.isReprint).toBe(true);
  });

  it("carries REPRINT on the ticket", () => {
    const reprint = buildReprint(buildTicket(summary()));

    expect(reprint.statusLine).toContain("REPRINT");
  });

  it("keeps the outcome the original ticket stated", () => {
    const reprint = buildReprint(buildTicket(summary()));

    expect(reprint.statusLine).toContain("ALL WITHIN TOLERANCE");
  });

  it("keeps an override's line on the reprint as well", () => {
    const original = buildTicket(
      summary({
        override: { reason: "Scale drift", authorizedBy: "M. Ndlovu" },
      }),
    );

    const reprint = buildReprint(original);

    expect(reprint.statusLine).toContain("REPRINT");
    expect(reprint.statusLine).toContain("Scale drift");
    expect(reprint.statusLine).not.toBe("ALL WITHIN TOLERANCE");
  });

  it("keeps the batch, the barcode and the components of the original", () => {
    const original = buildTicket(summary());
    const reprint = buildReprint(original);

    expect(reprint.batchId).toBe(original.batchId);
    expect(reprint.barcode).toBe(original.barcode);
    expect(reprint.components).toEqual(original.components);
  });
});

describe("the status line of a reprint", () => {
  it("puts the marker first, so it cannot be missed", () => {
    expect(reprintStatusLine("ALL WITHIN TOLERANCE")).toBe(
      "REPRINT - ALL WITHIN TOLERANCE",
    );
  });
});

describe("ticketQuantity", () => {
  it("writes a dye's quantity in grams with three decimals", () => {
    expect(ticketQuantity(quantityFromDecimal("94.2", "g"), "DYE")).toEqual({
      value: "94.200",
      unit: "g",
    });
  });

  it("writes an auxiliary's quantity in kilograms with six decimals", () => {
    expect(
      ticketQuantity(quantityFromDecimal("23.98", "kg"), "AUXILIARY"),
    ).toEqual({ value: "23.980000", unit: "kg" });
  });

  it("writes a milligram exactly, without losing it", () => {
    // The kernel refuses a quantity it cannot express exactly, so the text is a faithful write of
    // the milligrams the weighing produced.
    expect(
      ticketQuantity(quantityFromDecimal("1240.001", "g"), "DYE").value,
    ).toBe("1240.001");
  });

  it("refuses a quantity that is not a whole number of milligrams", () => {
    // The kernel is the one that refuses; the builder never sees an unvalidated number.
    expect(() => quantityFromDecimal("1240.0005", "g")).toThrowError();
  });
});

describe("truncateForDisplay", () => {
  it("leaves a text that fits alone", () => {
    expect(truncateForDisplay("Blue RSPL", 16)).toBe("Blue RSPL");
  });

  it("shortens a text that does not fit and marks it as shortened", () => {
    const shortened = truncateForDisplay("Remazol Brill. Blue RSPL Extra", 16);

    expect(shortened).toHaveLength(16);
    expect(shortened.endsWith("…")).toBe(true);
  });
});
