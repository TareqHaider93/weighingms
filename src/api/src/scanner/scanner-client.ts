import { AppError } from "@weighingms/shared";

import { scannerResponseInvalid, scannerUnavailable } from "./scanner-errors";
import type { ScannerPort } from "./scanner-port";
import { isScanType, type ScanEvent } from "./scanner-types";

/**
 * The HTTP client that speaks the scanner's wire format and translates the answers into the
 * adapter's business types. This is the only module that knows the scanner endpoints exist; when
 * the real scanner's protocol is known, only this file changes (NFR-12).
 *
 * The wire format is described field by field in the translation functions below. They work on
 * `unknown`, so a wrong answer is refused rather than trusted.
 */

export interface ScannerClientOptions {
  /** Base URL of the scanner, for example `http://localhost:4100`. */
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
    throw scannerResponseInvalid(`${field} must be a non-empty string`);
  }
  return value;
}

/**
 * Translates one scan from the wire format.
 *
 * The kind of label has to be one the station knows, and the code has to be there. A scan the
 * station cannot recognise is not a scan the station can deliver, so the adapter refuses it here
 * rather than handing a half-read scan to the workflow.
 */
function translateScan(body: unknown): ScanEvent {
  if (!isRecord(body)) {
    throw scannerResponseInvalid("a scan must be an object");
  }
  const type = body["type"];
  if (!isScanType(type)) {
    throw scannerResponseInvalid(
      `the scan type must be one of BATCH_CARD, DYESTUFF_BARCODE, OPERATOR_BADGE, CONTAINER_TAG`,
    );
  }
  const code = body["code"];
  if (typeof code !== "string" || code.trim() === "") {
    throw scannerResponseInvalid("the scan needs a code");
  }
  return {
    eventId: requireString(body["eventId"], "eventId"),
    type,
    code,
    scannedAt: requireString(body["scannedAt"], "scannedAt"),
  };
}

export function createScannerClient({
  baseUrl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}: ScannerClientOptions): ScannerPort {
  const root = baseUrl.replace(/\/+$/, "");

  /**
   * Asks the scanner something and returns what it answered.
   *
   * The status is handed back with the answer, because a device that answers "I am down" and a
   * device that cannot be reached are two different facts: the first is the scanner's own word, the
   * second is the station's own silence.
   */
  async function call(
    path: string,
  ): Promise<{ body: unknown; status: number }> {
    let response: Response;
    try {
      response = await fetchImpl(`${root}${path}`, {
        method: "GET",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: "application/json" },
      });
    } catch (error) {
      throw scannerUnavailable(
        error instanceof Error ? error.message : "the request failed",
      );
    }
    if (!response.ok) {
      if (response.status === 503) {
        // The scanner answered and said it is unavailable. That is the scanner's own word about
        // itself, and it is not the same as the station failing to reach it.
        throw scannerUnavailable(
          `the scanner answered with status ${response.status.toString()}`,
          response.status,
        );
      }
      throw scannerResponseInvalid(
        `the scanner answered with status ${response.status.toString()}`,
      );
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch {
      throw scannerResponseInvalid("the answer was not JSON");
    }
    return { body: answer, status: response.status };
  }

  return {
    async listScans(): Promise<ScanEvent[]> {
      const answer = await call("/api/scanner/events");
      if (!isRecord(answer.body)) {
        throw scannerResponseInvalid("the answer must be an object");
      }
      const events = answer.body["events"];
      if (!Array.isArray(events)) {
        throw scannerResponseInvalid("events must be an array");
      }
      // Every scan is validated, so a malformed entry is refused rather than silently dropped: the
      // station never acts on half an answer.
      return events.map((event) => translateScan(event));
    },

    async isAvailable(): Promise<boolean> {
      try {
        await call("/api/scanner/events");
        return true;
      } catch (error) {
        // The scanner said it is down: that is its own word about itself, and the status strip
        // shows it as unavailable. A scanner that could not be reached at all is a different
        // fact, and it is raised so the caller can tell the two apart.
        if (
          error instanceof AppError &&
          error.code === "SCANNER_UNAVAILABLE" &&
          error.details["status"] === 503
        ) {
          return false;
        }
        throw error;
      }
    },
  };
}
