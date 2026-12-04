import { describe, expect, it } from "vitest";

import {
  renderTicket,
  REPRINT_MARKER,
  TICKET_HEADING,
} from "./ticket-renderer";
import type { TicketRequest } from "./ticket-request";

function ticket(): TicketRequest {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    shade: "Teal 4C",
    date: "2026-08-04 07:48",
    operator: "R. Karim",
    statusLine: "ALL WITHIN TOLERANCE",
    components: [
      {
        name: "Blue RSPL",
        target: { value: "1240.0", unit: "g" },
        actual: { value: "1241.5", unit: "g" },
      },
      {
        name: "Yellow RGB",
        target: { value: "94.0", unit: "g" },
        actual: { value: "94.2", unit: "g" },
      },
      {
        name: "Na2SO4",
        target: { value: "24.000", unit: "kg" },
        actual: { value: "23.980", unit: "kg" },
      },
    ],
  };
}

describe("renderTicket", () => {
  it("starts with the ticket heading", () => {
    const rendered = renderTicket(ticket());

    expect(rendered.split("\n")[0]).toBe(TICKET_HEADING);
  });

  it("prints the batch fields in the order of the prototype", () => {
    const rendered = renderTicket(ticket());

    expect(rendered).toContain("BATCH   B-24187");
    expect(rendered).toContain("ORDER   SO-9931");
    expect(rendered).toContain("MACHINE JET-04");
    expect(rendered).toContain("SHADE   Teal 4C");
    expect(rendered).toContain("DATE    2026-08-04 07:48");
    expect(rendered).toContain("OPER.   R. Karim");
  });

  it("prints one line per component with its target and actual quantity", () => {
    const rendered = renderTicket(ticket());

    expect(rendered).toContain("Blue RSPL       1240.0 g    1241.5 g");
    expect(rendered).toContain("Yellow RGB      94.0 g      94.2 g");
    expect(rendered).toContain("Na2SO4          24.000 kg   23.980 kg");
  });

  it("prints the header row of the component table", () => {
    const rendered = renderTicket(ticket());

    expect(rendered).toContain("COMPONENT       TARGET      ACTUAL");
  });

  it("prints the status line, the barcode and the batch id", () => {
    const rendered = renderTicket(ticket());

    expect(rendered).toContain("ALL WITHIN TOLERANCE");
    expect(rendered).toContain("[BARCODE] B-24187");
    expect(rendered.trimEnd().endsWith("B-24187")).toBe(true);
  });

  it("keeps the exact text of a quantity", () => {
    const rendered = renderTicket({
      ...ticket(),
      components: [
        {
          name: "Blue RSPL",
          target: { value: "1240.0", unit: "g" },
          actual: { value: "1241.50", unit: "g" },
        },
      ],
    });

    expect(rendered).toContain("1241.50 g");
  });

  it("prints a status line that is not the plain tolerance line", () => {
    const rendered = renderTicket({
      ...ticket(),
      statusLine: "OVERRIDDEN BY SUPERVISOR OP-12",
    });

    expect(rendered).toContain("OVERRIDDEN BY SUPERVISOR OP-12");
    expect(rendered).not.toContain("ALL WITHIN TOLERANCE");
  });

  it("renders the same ticket to the same text every time", () => {
    const first = renderTicket(ticket());
    const second = renderTicket(ticket());

    expect(first).toBe(second);
  });

  it("marks a reprinted ticket on its heading", () => {
    const rendered = renderTicket({ ...ticket(), isReprint: true });

    expect(rendered.split("\n")[0]).toContain(REPRINT_MARKER);
    expect(rendered.split("\n")[0]).toContain(TICKET_HEADING);
  });

  it("does not mark a ticket that is not a reprint", () => {
    const rendered = renderTicket(ticket());

    expect(rendered.split("\n")[0]).not.toContain(REPRINT_MARKER);
  });

  it("prints the barcode the ticket carries", () => {
    const rendered = renderTicket({ ...ticket(), barcode: "B-24187-BC" });

    expect(rendered).toContain("[BARCODE] B-24187-BC");
  });

  it("falls back to the batch id when the ticket carries no barcode", () => {
    const rendered = renderTicket(ticket());

    expect(rendered).toContain("[BARCODE] B-24187");
  });
});
