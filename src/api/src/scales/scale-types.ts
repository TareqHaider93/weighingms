/**
 * The adapter's business types for the scale, in the station's own terms.
 *
 * Every weight is whole milligrams and every weight field names its unit, so a caller can never
 * mistake grams for milligrams. The device's wire format is the adapter's business; these types are
 * the station's.
 */

import { scaleResponseInvalid } from "./scale-errors";

/** One reading of a scale: what is on it, what is left after the tare, and whether it has settled. */
export interface ScaleReading {
  /** Which scale the reading came from. */
  readonly scaleId: string;
  /** What is on the scale, in whole milligrams. */
  readonly grossMg: number;
  /** The gross weight minus the tare, in whole milligrams. */
  readonly netMg: number;
  /** The tare in force when the reading was taken, in whole milligrams. */
  readonly tareMg: number;
  /** False while the weight is still moving. The device decides this; the station never guesses it. */
  readonly isStable: boolean;
  /** When the reading was taken, as an ISO timestamp. */
  readonly readAt: string;
}

/** The scale as a list row: what it is and what it can do. */
export interface ScaleSummary {
  readonly scaleId: string;
  readonly name: string;
  /** What the scale can hold, in whole milligrams. */
  readonly capacityMg: number;
  /** The smallest step the scale can show, in whole milligrams. */
  readonly resolutionMg: number;
  /** Decimals of a kilogram the scale's display shows. */
  readonly displayDecimals: number;
  /** Whether the device says it is plugged in. */
  readonly isConnected: boolean;
}

/** What a tare produced: the reading the device took right after it zeroed itself. */
export interface ScaleTareResult {
  /** The reading taken right after the tare. */
  readonly reading: ScaleReading;
  /** The tare in force after the command, in whole milligrams. */
  readonly tareMg: number;
}

/**
 * The health of one scale.
 *
 * The device says whether it is plugged in, and when it is next due for calibration. The device
 * answers this even for a scale that is not connected — that is how the station learns a scale is
 * down, which is why the status is asked of the status endpoint and not of the weight endpoint.
 *
 * The device's own report is the due date. Whether the scale is *within its calibration* is the
 * station's judgement, made against the station's own clock, because a calibration due date is a
 * calendar day and two processes with two clocks would otherwise answer two different questions
 * about the same scale. The two are therefore separate fields, and neither is derived from the
 * other.
 *
 * The due date appears under two names. `calibrationDueDate` and `calibrationDueAt` name the same
 * fact, read from the same place on the wire, and an adapter that fills one of them has answered.
 * Both are optional because an adapter is free to name the field either way, and the station reads
 * whichever is present. The station never merges two different dates: one name, or the other, or
 * neither — but never both with different values.
 */
export interface ScaleStatus {
  /** Which scale this status is about. */
  readonly scaleId: string;
  /** Whether the device says the scale is plugged in. */
  readonly isConnected: boolean;
  /**
   * When the scale is next due for calibration, as an ISO timestamp, or null when it has none.
   *
   * Optional: an adapter may name the due date `calibrationDueAt` instead.
   */
  readonly calibrationDueDate?: string | null;
  /**
   * The same due date, under the other of the two names.
   *
   * Optional: an adapter may name the due date `calibrationDueDate` instead.
   */
  readonly calibrationDueAt?: string | null;
  /**
   * Whether the device says the scale is past its calibration date.
   *
   * Optional: the station judges the due date against its own clock, so the device's opinion is
   * extra information rather than the answer.
   */
  readonly isCalibrationDue?: boolean;
}

/**
 * The due date a status carries, whichever of the two names the adapter used.
 *
 * A status that names both must name the same date twice; two different dates are a contradiction
 * the station refuses rather than resolves, because picking one would hide the disagreement.
 */
export function statusCalibrationDueDate(
  status: ScaleStatus,
): string | null | undefined {
  const date = status.calibrationDueDate;
  const at = status.calibrationDueAt;
  if (date !== undefined && at !== undefined && date !== at) {
    throw scaleResponseInvalid(
      "the status names two different calibration due dates",
    );
  }
  return date ?? at;
}
