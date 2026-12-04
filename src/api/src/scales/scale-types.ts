/**
 * The adapter's business types for the scale, in the station's own terms.
 *
 * Every weight is whole milligrams and every weight field names its unit, so a caller can never
 * mistake grams for milligrams. The device's wire format is the adapter's business; these types are
 * the station's.
 */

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
 */
export interface ScaleStatus {
  /** Which scale this status is about. */
  readonly scaleId: string;
  /** Whether the device says the scale is plugged in. */
  readonly isConnected: boolean;
  /** When the scale is next due for calibration, as an ISO timestamp, or null when it has none. */
  readonly calibrationDueAt: string | null;
  /** Whether the scale is past its calibration date. */
  readonly isCalibrationDue: boolean;
}
