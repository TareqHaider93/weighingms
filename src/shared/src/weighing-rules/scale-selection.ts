import {
  invalidScaleRule,
  invalidTarget,
  targetExceedsCapacity,
} from "./errors";
import { quantityFromMilligrams, type Quantity } from "./quantity";
import type { ScaleProfile } from "./scale-profile";

export interface ScaleSelectionRuleInput {
  thresholdMg: number;
  atOrBelow: ScaleProfile;
  above: ScaleProfile;
}

/** The threshold and the two scales it chooses between. Immutable. */
export interface ScaleSelectionRule {
  readonly thresholdMg: Quantity;
  readonly atOrBelow: ScaleProfile;
  readonly above: ScaleProfile;
}

export function createScaleSelectionRule(
  input: ScaleSelectionRuleInput,
): ScaleSelectionRule {
  if (!Number.isSafeInteger(input.thresholdMg) || input.thresholdMg <= 0) {
    throw invalidScaleRule(
      "the threshold must be a whole number of milligrams above zero",
    );
  }
  if (input.thresholdMg > input.atOrBelow.capacityMg) {
    throw invalidScaleRule(
      "the threshold must not exceed the capacity of the first scale",
    );
  }
  if (input.above.capacityMg <= input.atOrBelow.capacityMg) {
    throw invalidScaleRule(
      "the second scale must have a larger capacity than the first",
    );
  }

  return Object.freeze({
    thresholdMg: quantityFromMilligrams(input.thresholdMg),
    atOrBelow: input.atOrBelow,
    above: input.above,
  });
}

/**
 * Chooses the scale for a net target quantity: at or below the threshold uses the first scale, anything above
 * uses the second (the PDF's "exactly 3 kg is Precision"). Capacity is treated as net of the container (A-4).
 */
export function selectScale(
  target: Quantity,
  rule: ScaleSelectionRule,
): ScaleProfile {
  if (target === 0) {
    throw invalidTarget(target);
  }
  if (target > rule.above.capacityMg) {
    throw targetExceedsCapacity(target, rule.above.capacityMg);
  }
  return target <= rule.thresholdMg ? rule.atOrBelow : rule.above;
}
