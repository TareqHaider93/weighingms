import { describe, expect, it } from "vitest";

import { parseTicketRequest } from "./ticket-request";

function ticket() {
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
        name: "Na2SO4",
        target: { value: "24.000", unit: "kg" },
        actual: { value: "23.980", unit: "kg" },
      },
    ],
  };
}

describe("parseTicketRequest", () => {
  it("reads a complete ticket", () => {
    const parsed = parseTicketRequest(ticket());

    expect(parsed.batchId).toBe("B-24187");
    expect(parsed.orderNumber).toBe("SO-9931");
    expect(parsed.machine).toBe("JET-04");
    expect(parsed.shade).toBe("Teal 4C");
    expect(parsed.date).toBe("2026-08-04 07:48");
    expect(parsed.operator).toBe("R. Karim");
    expect(parsed.statusLine).toBe("ALL WITHIN TOLERANCE");
    expect(parsed.components).toHaveLength(2);
    expect(parsed.components[1]).toEqual({
      name: "Na2SO4",
      target: { value: "24.000", unit: "kg" },
      actual: { value: "23.980", unit: "kg" },
    });
  });

  it("keeps the exact text of a quantity", () => {
    const parsed = parseTicketRequest({
      ...ticket(),
      components: [
        {
          name: "Blue RSPL",
          target: { value: "1240.0", unit: "g" },
          actual: { value: "1241.50", unit: "g" },
        },
      ],
    });

    expect(parsed.components[0]?.actual.value).toBe("1241.50");
  });

  it.each([
    "batchId",
    "orderNumber",
    "machine",
    "shade",
    "date",
    "operator",
    "statusLine",
  ])("refuses a ticket without %s with 400", (field) => {
    const body = { ...ticket() } as Record<string, unknown>;
    Reflect.deleteProperty(body, field);

    expect(() => parseTicketRequest(body)).toThrowError(
      expect.objectContaining({ status: 400, code: "INVALID_TICKET" }),
    );
  });

  it("refuses a ticket without components with 400", () => {
    const body = { ...ticket() } as Record<string, unknown>;
    Reflect.deleteProperty(body, "components");

    expect(() => parseTicketRequest(body)).toThrowError(
      expect.objectContaining({ code: "INVALID_TICKET" }),
    );
  });

  it("refuses a ticket with an empty components list with 400", () => {
    expect(() =>
      parseTicketRequest({ ...ticket(), components: [] }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_TICKET" }));
  });

  it("refuses a component without a name with 400", () => {
    expect(() =>
      parseTicketRequest({
        ...ticket(),
        components: [
          {
            target: { value: "1240.0", unit: "g" },
            actual: { value: "1241.5", unit: "g" },
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_TICKET" }));
  });

  it("refuses a component without an actual quantity with 400", () => {
    expect(() =>
      parseTicketRequest({
        ...ticket(),
        components: [
          {
            name: "Blue RSPL",
            target: { value: "1240.0", unit: "g" },
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_TICKET" }));
  });

  it("refuses a quantity without a unit with 400", () => {
    expect(() =>
      parseTicketRequest({
        ...ticket(),
        components: [
          {
            name: "Blue RSPL",
            target: { value: "1240.0" },
            actual: { value: "1241.5", unit: "g" },
          },
        ],
      }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_TICKET" }));
  });

  it("refuses a body that is not an object with 400", () => {
    expect(() => parseTicketRequest("B-24187")).toThrowError(
      expect.objectContaining({ code: "INVALID_TICKET" }),
    );
  });

  it("refuses a body that is missing with 400", () => {
    expect(() => parseTicketRequest(undefined)).toThrowError(
      expect.objectContaining({ code: "INVALID_TICKET" }),
    );
  });

  it("reads the barcode when the ticket carries one", () => {
    const parsed = parseTicketRequest({
      ...ticket(),
      barcode: "B-24187-BC",
    });

    expect(parsed.barcode).toBe("B-24187-BC");
  });

  it("accepts a ticket without a barcode", () => {
    const parsed = parseTicketRequest(ticket());

    expect(parsed.barcode).toBeUndefined();
  });

  it("reads the reprint flag when the ticket carries one", () => {
    const parsed = parseTicketRequest({ ...ticket(), isReprint: true });

    expect(parsed.isReprint).toBe(true);
  });

  it("treats a ticket without a reprint flag as not a reprint", () => {
    const parsed = parseTicketRequest(ticket());

    expect(parsed.isReprint).toBeUndefined();
  });

  it("refuses a barcode that is not text with 400", () => {
    expect(() => parseTicketRequest({ ...ticket(), barcode: 42 })).toThrowError(
      expect.objectContaining({ code: "INVALID_TICKET" }),
    );
  });

  it("refuses a reprint flag that is not true or false with 400", () => {
    expect(() =>
      parseTicketRequest({ ...ticket(), isReprint: "yes" }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_TICKET" }));
  });
});
