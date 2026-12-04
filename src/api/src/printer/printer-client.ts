import { AppError } from "@weighingms/shared";

import { printerResponseInvalid, printerUnavailable } from "./printer-errors";
import type { PrinterPort } from "./printer-port";
import type {
  PrinterComponent,
  PrinterPrintResult,
  PrinterTicket,
} from "./printer-types";

/**
 * The HTTP client that speaks the printer's wire format and translates the answers into the adapter's
 * business types. This is the only module that knows the outside printer exists; when the real format
 * is known, only this file changes.
 *
 * The wire format is described field by field in the translation functions below. They work on
 * `unknown`, so a wrong answer is refused rather than trusted.
 */

export interface PrinterClientOptions {
  /** Base URL of the printer, for example `http://localhost:4100`. */
  baseUrl: string;
  /** How long a single call may take before it is abandoned, in milliseconds. */
  timeoutMs?: number;
  /** Injected for tests; the platform `fetch` by default. */
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 5_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value === "") {
    throw printerResponseInvalid(`${field} must be a non-empty string`);
  }
  return value;
}

/**
 * Writes a quantity the way the printer expects it: exact decimal text plus a unit.
 *
 * The unit follows the kind of the component, because that is how the quantities are stated in the
 * recipe the batch came from: dyes in grams, auxiliaries in kilograms. The text never carries more
 * detail than a milligram.
 */
function toWireQuantity(
  milligrams: number,
  kind: PrinterComponent["kind"],
): { value: string; unit: "g" | "kg" } {
  if (kind === "DYE") {
    return { value: (milligrams / 1_000).toFixed(3), unit: "g" };
  }
  return { value: (milligrams / 1_000_000).toFixed(6), unit: "kg" };
}

/** Translates one component into the wire format the printer accepts. */
function toWireComponent(component: PrinterComponent) {
  return {
    name: component.name,
    target: toWireQuantity(component.targetMg, component.kind),
    actual: toWireQuantity(component.actualMg, component.kind),
  };
}

/** Translates the whole ticket into the request the printer accepts. */
function toWireTicket(ticket: PrinterTicket) {
  return {
    batchId: ticket.batchId,
    orderNumber: ticket.orderNumber,
    machine: ticket.machine,
    shade: ticket.shade,
    date: ticket.date,
    operator: ticket.operator,
    statusLine: ticket.statusLine,
    barcode: ticket.barcode,
    isReprint: ticket.isReprint,
    components: ticket.components.map(toWireComponent),
  };
}

/** Reads the printer's answer: the job it created and when it printed. */
function translateAnswer(body: unknown): PrinterPrintResult {
  if (!isRecord(body)) {
    throw printerResponseInvalid("the answer must be an object");
  }
  const jobId = requireString(body["jobId"], "jobId");
  const batchId = requireString(body["batchId"], "batchId");
  const printedAt = requireString(body["printedAt"], "printedAt");
  const parsed = new Date(printedAt);
  if (Number.isNaN(parsed.getTime())) {
    throw printerResponseInvalid("printedAt must be a date");
  }
  return { jobId, batchId, printedAt: parsed };
}

export function createPrinterClient({
  baseUrl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}: PrinterClientOptions): PrinterPort {
  const root = baseUrl.replace(/\/+$/, "");

  /**
   * Reads the printer's printed jobs.
   *
   * It is the lightest call the printer offers: it asks nothing of the printer, and a printer that
   * is down refuses it, which is exactly what the status strip needs to know.
   */
  async function listJobs(): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(`${root}/api/tickets`, {
        method: "GET",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: "application/json" },
      });
    } catch (error) {
      throw printerUnavailable(
        error instanceof Error ? error.message : "the request failed",
      );
    }

    if (!response.ok) {
      if (response.status === 503) {
        // The printer answered and said it is unavailable. That is the printer's own word about
        // itself, and it is not the same as the station failing to reach it.
        throw printerUnavailable(
          `the printer answered with status ${response.status.toString()}`,
          response.status,
        );
      }
      throw printerResponseInvalid(
        `the printer answered with status ${response.status.toString()}`,
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw printerResponseInvalid("the answer was not JSON");
    }
    return body;
  }

  return {
    async print(ticket: PrinterTicket): Promise<PrinterPrintResult> {
      let response: Response;
      try {
        response = await fetchImpl(`${root}/api/tickets`, {
          method: "POST",
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            accept: "application/json",
            "content-type": "application/json",
          },
          body: JSON.stringify(toWireTicket(ticket)),
        });
      } catch (error) {
        // The printer could not be reached. This is the case FR-36 is about, so it is reported as
        // its own failure and never as a generic one.
        throw printerUnavailable(
          error instanceof Error ? error.message : "the request failed",
        );
      }

      if (!response.ok) {
        throw printerResponseInvalid(
          `the printer answered with status ${response.status.toString()}`,
        );
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw printerResponseInvalid("the answer was not JSON");
      }

      return translateAnswer(body);
    },

    async isAvailable(): Promise<boolean> {
      try {
        await listJobs();
        return true;
      } catch (error) {
        // The printer said it is down: that is its own word about itself, and the status strip
        // shows it as unavailable. A printer that could not be reached at all is a different
        // fact, and it is raised so the caller can tell the two apart.
        if (
          error instanceof AppError &&
          error.code === "PRINTER_UNAVAILABLE" &&
          error.details["status"] === 503
        ) {
          return false;
        }
        throw error;
      }
    },
  };
}
