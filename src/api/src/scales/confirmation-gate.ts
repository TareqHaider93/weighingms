import { WeightClassification } from "@weighingms/shared";

/**
 * The confirmation gate: may this weighing be confirmed on this scale?
 *
 * The gate answers the **scale-side** question only. The weighing session's own rules — a
 * supervisor override, an abandonment, the handling of an over- or under-weight — belong to unit
 * 009, and this gate is one of the conditions that gate will ask about.
 *
 * The evaluation is a pure function of the facts it is given, so the UI may ask as often as it
 * likes and nothing is written. Writing the audit event is the attempt's business, not the
 * question's.
 */

/** Why a confirmation is unavailable. */
export const CONFIRMATION_BLOCK_REASONS = [
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "READING_NOT_ACCEPTABLE",
] as const;

export type ConfirmationBlockReason =
  (typeof CONFIRMATION_BLOCK_REASONS)[number];

/** What the gate needs to judge a confirmation. */
export interface ConfirmationGateInput {
  /** The scale the weighing is on. */
  readonly scaleId: string;
  /** Whether the reading has settled. A reading with no stable flag is not stable. */
  readonly isStable: boolean;
  /** Whether the scale is still answering. */
  readonly isAvailable: boolean;
  /** Whether the scale is past its calibration due date. */
  readonly isCalibrationDue: boolean;
  /**
   * The classification of the reading, when the caller gave a weighing context. Without one there
   * is no verdict to judge, and the reading's weight is not the gate's business.
   */
  readonly classification?: WeightClassification;
  /** The scale's name, for the message. The scale's id is used when there is no name. */
  readonly scaleName?: string;
}

/** The station's answer to "may this weighing be confirmed?". */
export interface ConfirmationGate {
  /** The scale the verdict is about. */
  readonly scaleId: string;
  /** Whether the confirmation may go ahead. */
  readonly canConfirm: boolean;
  /** Why it may not, when it may not. Empty when it may. */
  readonly reasons: readonly ConfirmationBlockReason[];
  /** The message the operator reads. Empty when the confirmation may go ahead. */
  readonly message: string;
  /** The name of the scale, for the message. */
  readonly scaleName?: string;
}

/**
 * The message the operator reads for each reason.
 *
 * The messages say what happened and what to do about it: an operator who is told only "not
 * allowed" cannot act.
 */
const MESSAGES: Readonly<Record<ConfirmationBlockReason, string>> = {
  READING_NOT_STABLE:
    "The weight is still settling. Wait for the reading to settle.",
  SCALE_UNAVAILABLE:
    "The scale is not available. The weight on the screen is not a live reading.",
  SCALE_OUT_OF_CALIBRATION:
    "This scale is past its calibration date. Weigh on another scale or have this one calibrated.",
  READING_NOT_ACCEPTABLE:
    "The weight is not within the tolerance for this component.",
};

/**
 * The name of the scale as the message reads it. The scale's name is only for display, so a scale
 * without one is still named by its id.
 */
function scaleLabel(scaleId: string, scaleName: string | undefined): string {
  return scaleName === undefined || scaleName.trim() === ""
    ? scaleId
    : scaleName;
}

/**
 * Judges a confirmation attempt.
 *
 * Every reason is reported, not only the first one: the operator sees the whole picture at once,
 * and the station does not pretend that fixing one thing is enough when two are wrong.
 */
export function evaluateConfirmationGate(
  input: ConfirmationGateInput,
): ConfirmationGate {
  const reasons: ConfirmationBlockReason[] = [];

  if (!input.isStable) {
    reasons.push("READING_NOT_STABLE");
  }
  if (!input.isAvailable) {
    reasons.push("SCALE_UNAVAILABLE");
  }
  if (input.isCalibrationDue) {
    reasons.push("SCALE_OUT_OF_CALIBRATION");
  }
  if (
    input.classification !== undefined &&
    input.classification !== WeightClassification.ACCEPTABLE
  ) {
    reasons.push("READING_NOT_ACCEPTABLE");
  }

  const label = scaleLabel(input.scaleId, input.scaleName);
  const message =
    reasons.length === 0
      ? ""
      : reasons
          .map((reason) => MESSAGES[reason].replace("This scale", label))
          .join(" ");

  return {
    scaleId: input.scaleId,
    canConfirm: reasons.length === 0,
    reasons,
    message,
  };
}
