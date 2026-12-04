import type { ScaleProfile } from "@weighingms/shared";

/** One reading of a scale: what is on it, what is left after the tare, and whether it has settled. */
export interface WeightReading {
  /** What is on the scale, in whole milligrams, rounded down to the scale's resolution. */
  grossMg: number;
  /** The gross weight minus the tare, in whole milligrams, rounded down to the scale's resolution. */
  netMg: number;
  /** The tare in force when the reading was taken, in whole milligrams. */
  tareMg: number;
  /** False while the weight is still moving. */
  isStable: boolean;
  /** When the reading was taken, as an ISO timestamp. */
  readAt: string;
}

export interface WeightReadingInput {
  grossMg: number;
  tareMg: number;
  profile: ScaleProfile;
  isStable: boolean;
  readAt: Date;
}

/**
 * Rounds a weight down to the step the scale can actually show. A scale that cannot show a fraction of
 * its smallest step reports the step it has reached, not one it has not.
 */
export function roundToResolution(
  weightMg: number,
  profile: ScaleProfile,
): number {
  const resolution = profile.resolutionMg;
  return Math.floor(weightMg / resolution) * resolution;
}

/** Builds a reading. Both the gross and the net weight respect the scale's resolution. */
export function createWeightReading({
  grossMg,
  tareMg,
  profile,
  isStable,
  readAt,
}: WeightReadingInput): WeightReading {
  const gross = roundToResolution(grossMg, profile);
  const net = roundToResolution(gross - tareMg, profile);

  return {
    grossMg: gross,
    netMg: net,
    tareMg,
    isStable,
    readAt: readAt.toISOString(),
  };
}
