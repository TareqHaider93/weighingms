import { DummyError } from "../dummy-error";

import { isScenarioName, type ScenarioName } from "./scenario";

export interface ScenarioRequest {
  name: ScenarioName;
  targetMg: number;
  toleranceMg: number;
}

function invalid(message: string): DummyError {
  return new DummyError(400, "INVALID_SCENARIO", message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A whole number of milligrams, zero or more. */
function parseQuantity(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    return undefined;
  }
  return value;
}

/**
 * Reads the body of a scenario request. The caller supplies the target and the tolerance, because the
 * dummy does not know the recipe: the recipe lives in the Dummy OrgaTEX and the station knows which
 * component is being weighed.
 */
export function parseScenarioRequest(body: unknown): ScenarioRequest {
  if (!isRecord(body)) {
    throw invalid("The request body must be an object");
  }

  const name = body["scenario"];
  if (typeof name !== "string" || !isScenarioName(name)) {
    throw invalid(
      `The scenario must be one of: dispense, enter-range, stall, overshoot, reset`,
    );
  }

  if (name === "reset") {
    return { name, targetMg: 0, toleranceMg: 0 };
  }

  const targetMg = parseQuantity(body["targetMg"]);
  if (targetMg === undefined || targetMg === 0) {
    throw invalid("The target must be a whole number of milligrams above zero");
  }

  const toleranceMg = parseQuantity(body["toleranceMg"]);
  if (toleranceMg === undefined) {
    throw invalid(
      "The tolerance must be a whole number of milligrams, zero or more",
    );
  }

  return { name, targetMg, toleranceMg };
}
