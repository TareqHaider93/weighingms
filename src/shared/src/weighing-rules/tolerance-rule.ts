import { invalidToleranceRule } from "./errors";
import { quantityFromMilligrams, type Quantity } from "./quantity";

export interface ToleranceRuleInput {
  /** Whole percent of the target, zero or more. 2 means 2%. */
  percentage: number;
  /** The absolute floor for the derived tolerance, in whole milligrams. */
  minimumMg: number;
}

/**
 * The configured *recipe* for a default tolerance: a percentage of the target with an absolute floor.
 * It carries no tolerance of its own — the tolerance is derived from it and the target (ADR-2).
 */
export interface ToleranceRule {
  readonly percentage: number;
  readonly minimumMg: Quantity;
}

/** Validates both members once and returns the rule frozen, so later code can trust it. */
export function createToleranceRule(input: ToleranceRuleInput): ToleranceRule {
  if (!Number.isSafeInteger(input.percentage) || input.percentage < 0) {
    throw invalidToleranceRule(
      "the percentage must be a whole number of percent, zero or more",
    );
  }
  if (!Number.isSafeInteger(input.minimumMg) || input.minimumMg < 0) {
    throw invalidToleranceRule(
      "the minimum must be a whole number of milligrams, zero or more",
    );
  }

  return Object.freeze({
    percentage: input.percentage,
    minimumMg: quantityFromMilligrams(input.minimumMg),
  });
}
