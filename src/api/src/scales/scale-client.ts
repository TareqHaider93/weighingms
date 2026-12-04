import { scaleResponseInvalid, scaleUnavailable } from "./scale-errors";
import type { ScalePort } from "./scale-port";
import type {
  ScaleReading,
  ScaleStatus,
  ScaleSummary,
  ScaleTareResult,
} from "./scale-types";

/**
 * The HTTP client that speaks the device side's wire format and translates the answers into the
 * adapter's business types. This is the only module that knows the scale endpoints exist; when the
 * real scale's protocol is known, only this file changes (NFR-12).
 *
 * The wire format is described field by field in the translation functions below. They work on
 * `unknown`, so a wrong answer is refused rather than trusted.
 */

export interface ScaleClientOptions {
  /** Base URL of the device side, for example `http://localhost:4100`. */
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
    throw scaleResponseInvalid(`${field} must be a non-empty string`);
  }
  return value;
}

/**
 * Reads a weight that must be a whole number of milligrams, zero or more. The device reports
 * milligrams, so a fractional or non-numeric weight means the answer is not one this adapter can use.
 *
 * This is the rule for what is on the scale and for the tare. The net weight is different: see
 * `requireNetMilligrams`.
 */
function requireMilligrams(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw scaleResponseInvalid(
      `${field} must be a whole number of milligrams, zero or more`,
    );
  }
  return value;
}

/**
 * Reads the net weight, which may be negative.
 *
 * A negative net is a real reading, not a broken one: after a tare, a scale that holds less than the
 * tare weighs negative. Refusing it would blind the station exactly when the operator has removed
 * material and needs to see the weight go down.
 */
function requireNetMilligrams(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw scaleResponseInvalid(`${field} must be a whole number of milligrams`);
  }
  return value;
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw scaleResponseInvalid(`${field} must be true or false`);
  }
  return value;
}

/**
 * Translates one reading from the wire format. The timestamp is kept as text: the station compares
 * readings by the instant they name, and it never re-derives that instant from its own clock.
 *
 * The scale the reading belongs to is the one the request asked for. A device may also name the
 * scale in the body; when it does, that name must agree with the request, because a device that
 * answers about a different scale than the one that was asked has not answered the question.
 */
function translateReading(body: unknown, scaleId: string): ScaleReading {
  if (!isRecord(body)) {
    throw scaleResponseInvalid("a reading must be an object");
  }
  const named = body["scaleId"];
  if (named !== undefined && named !== scaleId) {
    throw scaleResponseInvalid(
      `the answer names the scale ${String(named)}, not the one that was asked for`,
    );
  }
  return {
    scaleId,
    grossMg: requireMilligrams(body["grossMg"], "grossMg"),
    netMg: requireNetMilligrams(body["netMg"], "netMg"),
    tareMg: requireMilligrams(body["tareMg"], "tareMg"),
    isStable: requireBoolean(body["isStable"], "isStable"),
    readAt: requireString(body["readAt"], "readAt"),
  };
}

function translateSummary(body: unknown): ScaleSummary {
  if (!isRecord(body)) {
    throw scaleResponseInvalid("a scale must be an object");
  }
  return {
    scaleId: requireString(body["scaleId"], "scaleId"),
    name: requireString(body["name"], "name"),
    capacityMg: requireMilligrams(body["capacityMg"], "capacityMg"),
    resolutionMg: requireMilligrams(body["resolutionMg"], "resolutionMg"),
    displayDecimals: requireMilligrams(
      body["displayDecimals"],
      "displayDecimals",
    ),
    isConnected: requireBoolean(body["isConnected"], "isConnected"),
  };
}

/**
 * Translates the health of one scale from the wire format.
 *
 * The calibration date is optional: a scale that has never been calibrated has none, and the
 * station says so rather than inventing a date. The date is kept as text, like every other instant
 * the station holds.
 */
function translateStatus(body: unknown, scaleId: string): ScaleStatus {
  if (!isRecord(body)) {
    throw scaleResponseInvalid("a scale status must be an object");
  }
  const named = body["scaleId"];
  if (named !== undefined && named !== scaleId) {
    throw scaleResponseInvalid(
      `the answer names the scale ${String(named)}, not the one that was asked for`,
    );
  }
  const dueDate = body["calibrationDueDate"];
  if (dueDate !== null && typeof dueDate !== "string") {
    throw scaleResponseInvalid(
      "calibrationDueDate must be an ISO timestamp or null",
    );
  }
  return {
    scaleId,
    isConnected: requireBoolean(body["isConnected"], "isConnected"),
    calibrationDueAt: dueDate,
    isCalibrationDue: requireBoolean(
      body["isCalibrationDue"],
      "isCalibrationDue",
    ),
  };
}

/** A call to the device side: the method and the path. */
interface CallOptions {
  method: string;
  path: string;
}

/** What the device side answered: the body and the status it answered with. */
interface CallAnswer {
  body: unknown;
  status: number;
}

export function createScaleClient({
  baseUrl,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}: ScaleClientOptions): ScalePort {
  const root = baseUrl.replace(/\/+$/, "");

  async function call({ method, path }: CallOptions): Promise<CallAnswer> {
    let response: Response;
    try {
      response = await fetchImpl(`${root}${path}`, {
        method,
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: "application/json" },
      });
    } catch (error) {
      throw scaleUnavailable(
        error instanceof Error ? error.message : "the request failed",
      );
    }
    if (!response.ok) {
      throw scaleResponseInvalid(
        `the scale answered with status ${response.status.toString()}`,
      );
    }
    let answer: unknown;
    try {
      answer = await response.json();
    } catch {
      throw scaleResponseInvalid("the answer was not JSON");
    }
    return { body: answer, status: response.status };
  }

  return {
    async listScales(): Promise<ScaleSummary[]> {
      const answer = await call({ method: "GET", path: "/api/scales" });
      if (!isRecord(answer.body)) {
        throw scaleResponseInvalid("the answer must be an object");
      }
      const scales = answer.body["scales"];
      if (!Array.isArray(scales)) {
        throw scaleResponseInvalid("scales must be an array");
      }
      // Every scale is validated, so a malformed entry is refused rather than silently dropped: the
      // station never acts on half an answer.
      return scales.map((scale) => translateSummary(scale));
    },

    async getWeight(scaleId: string): Promise<ScaleReading> {
      const answer = await call({
        method: "GET",
        path: `/api/scales/${encodeURIComponent(scaleId)}/weight`,
      });
      return translateReading(answer.body, scaleId);
    },

    async tare(scaleId: string): Promise<ScaleTareResult> {
      const answer = await call({
        method: "POST",
        path: `/api/scales/${encodeURIComponent(scaleId)}/tare`,
      });

      const reading = translateReading(answer.body, scaleId);
      return { reading, tareMg: reading.tareMg };
    },

    async getStatus(scaleId: string): Promise<ScaleStatus> {
      const answer = await call({
        method: "GET",
        path: `/api/scales/${encodeURIComponent(scaleId)}/status`,
      });
      return translateStatus(answer.body, scaleId);
    },
  };
}
