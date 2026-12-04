import { WeightClassification } from "./live-weight";

/**
 * The confirmation gate's verdict, as `GET /weighing-session/sessions/:sessionId/gate` reports it.
 *
 * The types mirror `src/api/src/weighing-session/weighing-session-gate.ts` exactly. **The verdict is
 * the server's own**: the gate is the API's rule about whether a confirmation may go ahead, and the
 * UI reads the answer rather than re-deriving the rule.
 *
 * **The reason codes are the API's vocabulary, not the operator's words.** The station shows the
 * text table's word for each code, so a reason the UI does not recognise still names itself rather
 * than becoming a blank line.
 */

/** The conditions that can block a confirmation (FR-24). */
export const CONFIRMATION_BLOCK_REASONS = [
  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "WEIGHT_OUT_OF_TOLERANCE",
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "WRONG_SCALE",
] as const;

export type ConfirmationBlockReason =
  (typeof CONFIRMATION_BLOCK_REASONS)[number];

/** Whether a value names one of the block reasons. */
export function isConfirmationBlockReason(
  value: unknown,
): value is ConfirmationBlockReason {
  return (
    typeof value === "string" &&
    (CONFIRMATION_BLOCK_REASONS as readonly string[]).includes(value)
  );
}

/** The reasons an override attempt can be refused (FR-26). */
export const OVERRIDE_BLOCK_REASONS = [
  "OVERRIDE_NOT_ALLOWED",
  "NO_ACTIVE_COMPONENT",
  "IDENTITY_UNVERIFIED",
  "LOT_UNCONFIRMED",
  "CONTAINER_UNCONFIRMED",
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "WRONG_SCALE",
] as const;

export type OverrideBlockReason = (typeof OVERRIDE_BLOCK_REASONS)[number];

/** Whether a value names one of the override's block reasons. */
export function isOverrideBlockReason(
  value: unknown,
): value is OverrideBlockReason {
  return (
    typeof value === "string" &&
    (OVERRIDE_BLOCK_REASONS as readonly string[]).includes(value)
  );
}

/** How much was poured past the target, as the shared kernel's own surplus. */
export interface GateSurplus {
  /** The excess in whole milligrams. */
  readonly amountMg: number;
  /** The excess as a percentage of the target. */
  readonly percentOfTarget: number;
}

/** The station's answer to "may this weighing be confirmed?". */
export interface ConfirmationVerdict {
  /** Whether the confirmation may go ahead. */
  readonly canConfirm: boolean;
  /**
   * Every condition that is missing. Empty when the confirmation may go ahead.
   *
   * The reasons are the station's codes, but they are held as plain strings: a reason this build
   * does not know by name must still be shown, and a refusal that cannot be worded must not be
   * reduced to nothing.
   */
  readonly reasons: readonly string[];
  /** The message the operator reads. Empty when the confirmation may go ahead. */
  readonly message: string;
  /** The scale the verdict is about, when one was selected. */
  readonly scaleId: string | null;
  /** The scale's name, for the message. */
  readonly scaleName: string | null;
  /** The submitted reading's classification, when a reading was submitted. */
  readonly classification: WeightClassification | null;
  /** The surplus of the submitted reading, when it is over the band. */
  readonly surplus: GateSurplus | null;
  /** The submitted reading, in whole milligrams. Null when no reading was submitted. */
  readonly netMg: number | null;
}

/** The station's answer to "may this out-of-tolerance weighing be overridden?". */
export interface OverrideVerdict {
  /** Whether the override may go ahead. */
  readonly canOverride: boolean;
  /** Every condition that is missing. Empty when the override may go ahead. */
  readonly reasons: readonly string[];
  /** The message the operator reads. Empty when the override may go ahead. */
  readonly message: string;
  /** The scale the verdict is about, when one was selected. */
  readonly scaleId: string | null;
  /** The scale's name, for the message. */
  readonly scaleName: string | null;
  /** The submitted reading's classification, when a reading was submitted. */
  readonly classification: WeightClassification | null;
  /** The submitted reading, in whole milligrams. Null when no reading was submitted. */
  readonly netMg: number | null;
}

/**
 * Reads a verdict off the wire, defensively.
 *
 * The verdict comes from the server, so its shape is checked before it is used: a reason the UI
 * does not recognise is **kept as a string** rather than dropped, because a refusal the operator
 * cannot see is worse than one that names a condition this build does not know by name. The gate's
 * `canConfirm` is likewise only honoured when the server said it.
 */
export function readConfirmationVerdict(body: unknown): ConfirmationVerdict {
  const record = asRecord(body);

  return {
    canConfirm: record["canConfirm"] === true,
    reasons: readReasons(record["reasons"]),
    message: readText(record["message"]),
    scaleId: readTextOrNull(record["scaleId"]),
    scaleName: readTextOrNull(record["scaleName"]),
    classification: readClassification(record["classification"]),
    surplus: readSurplus(record["surplus"]),
    netMg: readNumberOrNull(record["netMg"]),
  };
}

/** Reads an override's verdict off the wire, defensively, as the confirmation one is. */
export function readOverrideVerdict(body: unknown): OverrideVerdict {
  const record = asRecord(body);

  return {
    canOverride: record["canOverride"] === true,
    reasons: readReasons(record["reasons"]),
    message: readText(record["message"]),
    scaleId: readTextOrNull(record["scaleId"]),
    scaleName: readTextOrNull(record["scaleName"]),
    classification: readClassification(record["classification"]),
    netMg: readNumberOrNull(record["netMg"]),
  };
}

/** A record of an unknown shape. */
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * The reasons of a verdict, as strings.
 *
 * A reason the UI does not recognise is **kept**, not dropped: a refusal whose condition this build
 * cannot name must still be visible to the operator, and the reason itself names the condition.
 */
function readReasons(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((reason): reason is string => typeof reason === "string");
}

/** A message, or an empty one when the server sent none. */
function readText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A text value, or null when there is none. */
function readTextOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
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
function readSurplus(value: unknown): GateSurplus | null {
  const record = asRecord(value);
  const amountMg = readNumberOrNull(record["amountMg"]);
  const percentOfTarget = readNumberOrNull(record["percentOfTarget"]);
  if (amountMg === null || percentOfTarget === null) {
    return null;
  }
  return { amountMg, percentOfTarget };
}
