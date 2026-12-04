import { WeightClassification } from "./live-weight";

/**
 * The surplus report, as `GET /weighing-session/sessions/:sessionId/overshoot` reports it.
 *
 * The types mirror `src/api/src/weighing-session/weighing-session-overshoot.ts` exactly.
 *
 * **The surplus is the shared kernel's own.** The API computes it with the same
 * `computeSurplus` the browser could call, and the browser shows the number the API sent rather
 * than computing one of its own — so the panel and the confirmation gate can never disagree about
 * how much was poured past the target.
 */

/** How much was poured past the target. */
export interface ReportSurplus {
  /** The excess in whole milligrams. */
  readonly amountMg: number;
  /** The excess as a percentage of the target. */
  readonly percentOfTarget: number;
}

/** The advisory flags the kernel gave for the reading. */
export interface ReportHints {
  readonly isTargetAchieved: boolean;
  readonly isApproaching: boolean;
}

/** The state of a reading against the active component's target. */
export interface OvershootState {
  /** Whether the reading is above the upper edge of the acceptable band. */
  readonly isOvershooting: boolean;
  /** The reading's classification. Null when there was nothing to judge. */
  readonly classification: WeightClassification | null;
  /** The surplus, present exactly when the reading is `OVER`. */
  readonly surplus: ReportSurplus | null;
  /** The advisory hints. Null when there was nothing to judge. */
  readonly hints: ReportHints | null;
  /** The target the surplus is a percentage of, in whole milligrams. */
  readonly targetMg: number | null;
  /** The reading the state was computed from, in whole milligrams. */
  readonly netMg: number | null;
  /** The message the operator reads. Empty when the reading is not over the band. */
  readonly message: string;
}

/** The surplus report for the active component. */
export interface SurplusReport {
  /** The state of the reading against the active component. */
  readonly state: OvershootState;
  /** The active component's target, in whole milligrams. */
  readonly targetMg: number | null;
  /** The active component's tolerance, in whole milligrams. */
  readonly toleranceMg: number | null;
  /** The lower edge of the acceptable band, inclusive. */
  readonly minMg: number | null;
  /** The upper edge of the acceptable band, inclusive. */
  readonly maxMg: number | null;
  /** The scale the rule selects for the active component. */
  readonly scaleId: string | null;
  /** The scale's name, for the operator's display. */
  readonly scaleName: string | null;
}

/**
 * Reads a report off the wire, defensively.
 *
 * The report is derived from a reading that may have changed since it was asked for, so every field
 * is checked before it is used. A report whose shape is not understood is read as **no surplus**:
 * the panel then shows nothing rather than showing a number that may be wrong.
 */
export function readSurplusReport(body: unknown): SurplusReport {
  const record = asRecord(body);
  const state = asRecord(record["state"]);

  return {
    state: {
      isOvershooting: state["isOvershooting"] === true,
      classification: readClassification(state["classification"]),
      surplus: readSurplus(state["surplus"]),
      hints: readHints(state["hints"]),
      targetMg: readNumberOrNull(state["targetMg"]),
      netMg: readNumberOrNull(state["netMg"]),
      message: readText(state["message"]),
    },
    targetMg: readNumberOrNull(record["targetMg"]),
    toleranceMg: readNumberOrNull(record["toleranceMg"]),
    minMg: readNumberOrNull(record["minMg"]),
    maxMg: readNumberOrNull(record["maxMg"]),
    scaleId: readTextOrNull(record["scaleId"]),
    scaleName: readTextOrNull(record["scaleName"]),
  };
}

/** A record of an unknown shape. */
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

/** A text value, or null when there is none. */
function readTextOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** A message, or an empty one when the server sent none. */
function readText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A number, or null when there is none. */
function readNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** The three-state verdict of a reading, or null when the server sent none. */
function readClassification(value: unknown): WeightClassification | null {
  return value === WeightClassification.UNDER ||
    value === WeightClassification.ACCEPTABLE ||
    value === WeightClassification.OVER
    ? value
    : null;
}

/** The kernel's surplus, or null when the server sent none. */
function readSurplus(value: unknown): ReportSurplus | null {
  const record = asRecord(value);
  const amountMg = readNumberOrNull(record["amountMg"]);
  const percentOfTarget = readNumberOrNull(record["percentOfTarget"]);
  if (amountMg === null || percentOfTarget === null) {
    return null;
  }
  return { amountMg, percentOfTarget };
}

/** The advisory flags, or null when the server sent none. */
function readHints(value: unknown): ReportHints | null {
  const record = asRecord(value);
  if (typeof record["isTargetAchieved"] !== "boolean") {
    return null;
  }
  return {
    isTargetAchieved: record["isTargetAchieved"],
    isApproaching: record["isApproaching"] === true,
  };
}
