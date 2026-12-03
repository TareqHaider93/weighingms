import { invalidTarget, invalidTolerance } from "./errors";
import { quantityFromMilligrams, type Quantity } from "./quantity";

export interface WeighingTargetInput {
  /** What must be weighed, in whole milligrams. Above zero. */
  targetMg: number;
  /** The permitted deviation, in whole milligrams. Zero or more. */
  toleranceMg: number;
}

/**
 * The immutable statement of what must be weighed and what counts as acceptable.
 *
 * The band is derived here rather than supplied, so a caller cannot construct a target whose range
 * contradicts its tolerance. The range is inclusive at both ends, and its lower bound is clamped at
 * zero: a tolerance wider than the target cannot produce a negative quantity of material.
 */
export interface WeighingTarget {
  readonly targetMg: Quantity;
  readonly toleranceMg: Quantity;
  readonly minMg: Quantity;
  readonly maxMg: Quantity;
}

/** Derives the inclusive band around a target, clamping the lower bound at zero. */
export function acceptableRange(
  targetMg: Quantity,
  toleranceMg: Quantity,
): { minMg: Quantity; maxMg: Quantity } {
  return {
    minMg: quantityFromMilligrams(Math.max(0, targetMg - toleranceMg)),
    maxMg: quantityFromMilligrams(targetMg + toleranceMg),
  };
}

/** Builds a target, deriving the acceptable range from the tolerance. */
export function createWeighingTarget(
  input: WeighingTargetInput,
): WeighingTarget {
  if (!Number.isSafeInteger(input.targetMg) || input.targetMg <= 0) {
    throw invalidTarget(input.targetMg);
  }
  if (!Number.isSafeInteger(input.toleranceMg) || input.toleranceMg < 0) {
    throw invalidTolerance(
      "the tolerance must be a whole number of milligrams, zero or more",
    );
  }

  const targetMg = quantityFromMilligrams(input.targetMg);
  const toleranceMg = quantityFromMilligrams(input.toleranceMg);
  const { minMg, maxMg } = acceptableRange(targetMg, toleranceMg);

  return Object.freeze({ targetMg, toleranceMg, minMg, maxMg });
}
