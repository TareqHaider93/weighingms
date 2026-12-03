import { DummyError } from "../dummy-error";
import type { ConsumedComponent } from "./consumption-store";
import type { Measure } from "./seed-data";

// Plain non-negative decimal text, the way the dummy's quantities are written. Never parsed into a number here.
const PLAIN_DECIMAL = /^\d+(\.\d+)?$/;

function invalid(message: string): DummyError {
  return new DummyError(400, "INVALID_CONSUMPTION", message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseMeasure(value: unknown): Measure | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { value: text, unit } = value;
  if (typeof text !== "string" || !PLAIN_DECIMAL.test(text)) {
    return undefined;
  }
  if (unit !== "g" && unit !== "kg") {
    return undefined;
  }
  return { value: text, unit };
}

/**
 * Reads the body of a consumption post: every component of the recipe exactly once, each with its code and the
 * actual quantity as decimal text plus a unit (g or kg). Anything else is a 400 in the dummy's error format.
 */
export function parseConsumptionRequest(
  body: unknown,
  recipeCodes: readonly string[],
): ConsumedComponent[] {
  const entries = isRecord(body) ? body["components"] : undefined;
  if (!Array.isArray(entries)) {
    throw invalid("The request body must contain a components list");
  }

  const seen = new Set<string>();
  const components = entries.map((entry: unknown, index) => {
    const label = `component ${String(index + 1)}`;
    if (!isRecord(entry)) {
      throw invalid(`${label} must be an object`);
    }
    const code = entry["code"];
    if (typeof code !== "string" || code === "") {
      throw invalid(`${label} needs a code`);
    }
    const actual = parseMeasure(entry["actual"]);
    if (actual === undefined) {
      throw invalid(
        `${code} needs an actual quantity: decimal text and a unit g or kg`,
      );
    }
    if (!recipeCodes.includes(code)) {
      throw invalid(`${code} is not a component of this batch`);
    }
    if (seen.has(code)) {
      throw invalid(`${code} appears more than once`);
    }
    seen.add(code);
    return { code, actual };
  });

  const missing = recipeCodes.filter((code) => !seen.has(code));
  if (missing.length > 0) {
    throw invalid(`Components missing: ${missing.join(", ")}`);
  }
  return components;
}
