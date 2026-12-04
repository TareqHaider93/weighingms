import { AppError, quantityFromDecimal } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPrinterClient } from "./printer-client";
import {
  startFakePrinterServer,
  wirePrintJob,
  type FakePrinterServer,
} from "./testing/fake-printer-server";
import type { PrinterTicket } from "./printer-types";

function ticket(overrides: Partial<PrinterTicket> = {}): PrinterTicket {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    shade: "Teal 4C",
    date: "2026-08-04 07:48",
    operator: "R. Karim",
    statusLine: "ALL WITHIN TOLERANCE",
    barcode: "B-24187",
    isReprint: false,
    components: [
      {
        name: "Remazol Brill. Blue RSPL",
        kind: "DYE",
        targetMg: quantityFromDecimal("1240.0", "g"),
        actualMg: quantityFromDecimal("1241.5", "g"),
      },
      {
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        targetMg: quantityFromDecimal("24.000", "kg"),
        actualMg: quantityFromDecimal("23.980", "kg"),
      },
    ],
    ...overrides,
  };
}

describe("the printer adapter", () => {
  let server: FakePrinterServer;

  beforeEach(async () => {
    server = await startFakePrinterServer(() => ({
      status: 201,
      body: wirePrintJob(),
    }));
  });

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  function client() {
    return createPrinterClient({ baseUrl: server.baseUrl });
  }

  async function expectAppError(promise: Promise<unknown>): Promise<AppError> {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      return error as AppError;
    }
    throw new Error("expected the call to throw");
  }

  it("posts the ticket to the printer's tickets endpoint", async () => {
    await client().print(ticket());

    expect(server.received()).toHaveLength(1);
  });

  it("sends the batch fields the dummy's parser requires", async () => {
    await client().print(ticket());

    const sent = server.received()[0] as Record<string, unknown>;
    expect(sent["batchId"]).toBe("B-24187");
    expect(sent["orderNumber"]).toBe("SO-9931");
    expect(sent["machine"]).toBe("JET-04");
    expect(sent["shade"]).toBe("Teal 4C");
    expect(sent["date"]).toBe("2026-08-04 07:48");
    expect(sent["operator"]).toBe("R. Karim");
    expect(sent["statusLine"]).toBe("ALL WITHIN TOLERANCE");
  });

  it("sends the barcode and the reprint flag", async () => {
    await client().print(ticket({ barcode: "B-24187", isReprint: true }));

    const sent = server.received()[0] as Record<string, unknown>;
    expect(sent["barcode"]).toBe("B-24187");
    expect(sent["isReprint"]).toBe(true);
  });

  it("writes a dye's quantities in grams and an auxiliary's in kilograms", async () => {
    await client().print(ticket());

    const sent = server.received()[0] as {
      components: {
        target: { value: string; unit: string };
        actual: { value: string; unit: string };
      }[];
    };
    expect(sent.components[0]?.target).toEqual({
      value: "1240.000",
      unit: "g",
    });
    expect(sent.components[0]?.actual).toEqual({
      value: "1241.500",
      unit: "g",
    });
    expect(sent.components[1]?.target).toEqual({
      value: "24.000000",
      unit: "kg",
    });
  });

  it("sends the components in the order they were weighed", async () => {
    await client().print(ticket());

    const sent = server.received()[0] as {
      components: { name: string }[];
    };
    expect(sent.components.map((component) => component.name)).toEqual([
      "Remazol Brill. Blue RSPL",
      "Sodium Sulphate",
    ]);
  });

  it("gives back the printer's job id, batch and time", async () => {
    const result = await client().print(ticket());

    expect(result.jobId).toBe("PRINT-0001");
    expect(result.batchId).toBe("B-24187");
    expect(result.printedAt).toEqual(new Date("2026-12-04T08:00:00.000Z"));
  });

  it("reports an unreachable printer as PRINTER_UNAVAILABLE", async () => {
    await server.close();

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).toBe("PRINTER_UNAVAILABLE");
    expect(error.status).toBe(503);
  });

  it("reports a refused ticket as PRINTER_RESPONSE_INVALID", async () => {
    server.respondWith(() => ({
      status: 400,
      body: { error: "INVALID_TICKET" },
    }));

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
    expect(error.status).toBe(502);
  });

  it("reports an answer that is not JSON as PRINTER_RESPONSE_INVALID", async () => {
    server.respondWith(() => ({ status: 201, raw: "not json" }));

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
  });

  it("reports an answer that is not an object as PRINTER_RESPONSE_INVALID", async () => {
    server.respondWith(() => ({ status: 201, body: ["not", "an", "object"] }));

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
    expect(error.details["reason"]).toContain("object");
  });

  it("reports an answer without a job id as PRINTER_RESPONSE_INVALID", async () => {
    server.respondWith(() => ({ status: 201, body: { batchId: "B-24187" } }));

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
    expect(error.details["reason"]).toContain("jobId");
  });

  it("reports an answer with an unusable time as PRINTER_RESPONSE_INVALID", async () => {
    server.respondWith(() => ({
      status: 201,
      body: wirePrintJob({ printedAt: "not a date" }),
    }));

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
  });

  it("tells an unavailable printer from an unusable answer", async () => {
    server.respondWith(() => ({ status: 500, body: {} }));

    const error = await expectAppError(client().print(ticket()));

    expect(error.code).not.toBe("PRINTER_UNAVAILABLE");
  });
});
