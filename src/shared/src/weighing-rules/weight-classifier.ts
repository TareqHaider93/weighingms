import { invalidApproachingPercent, invalidScaleResolution } from "./errors";
import { quantityFromMilligrams, type Quantity } from "./quantity";
import type { ScaleProfile } from "./scale-profile";
import { createSurplus, percentOfTarget, type Surplus } from "./surplus";
import type { ToleranceRule } from "./tolerance-rule";
import {
  WeightClassification,
  type WeightClassification as WeightClassificationType,
} from "./weight-classification";
import type { WeightHints } from "./weight-hints";
import type { WeighingTarget } from "./weighing-target";

/**
 * The composed output of one decision. Classification, hints and surplus are produced by a single
 * call, so a caller cannot compute a hint against a different target than the one it classified —
 * which is what makes "hints never change the three-state result" structurally true.
 */
export interface WeightResult {
  readonly classification: WeightClassificationType;
  readonly hints: WeightHints;
  readonly surplus: Surplus | null;
}

/**
 * Determines the tolerance in force: a recipe tolerance always wins; when the recipe has none, the
 * configured default rule applies, taking the greater of the rule's percentage of the target and the
 * rule's absolute minimum (ADR-2).
 */
export function resolveTolerance(
  recipeToleranceMg: Quantity | null,
  rule: ToleranceRule,
  targetMg: Quantity,
): Quantity {
  if (recipeToleranceMg !== null) {
    return recipeToleranceMg;
  }

  // Half-up on the scaled integer: the band opens symmetrically, so the error is split between the
  // two edges rather than biased toward one (ADR-2).
  const percentageMg = Math.floor((targetMg * rule.percentage + 50) / 100);
  return quantityFromMilligrams(Math.max(percentageMg, rule.minimumMg));
}

/**
 * The reading at or above which the "Approaching" hint appears: `target * (1 - percent / 100)`.
 *
 * Rounded *down* so the threshold never sits above the true value — FR-21's condition is "at or
 * above the threshold", so the boundary must stay inclusive at every target (ADR-2).
 */
export function approachingThreshold(
  targetMg: Quantity,
  approachingPercent: number,
): Quantity {
  return quantityFromMilligrams(
    Math.floor((targetMg * (100 - approachingPercent)) / 100),
  );
}

/**
 * Computes the surplus for an over-target reading, or nothing when the reading is not OVER.
 */
export function computeSurplus(
  weightMg: Quantity,
  targetMg: Quantity,
): Surplus | null {
  if (weightMg <= targetMg) {
    return null;
  }
  return createSurplus(weightMg - targetMg, targetMg);
}

/**
 * The single entry point that produces the decision for a reading against a target.
 *
 * The scale is passed in rather than a resolved tolerance because the scale's resolution is needed
 * for the "target achieved" hint, and because a single source of truth is what stops the API and the
 * UI from classifying the same reading differently (FR-12).
 */
export function classify(
  weightMg: Quantity,
  target: WeighingTarget,
  scale: ScaleProfile,
  approachingPercent: number,
): WeightResult {
  if (
    !Number.isSafeInteger(approachingPercent) ||
    approachingPercent < 0 ||
    approachingPercent > 100
  ) {
    throw invalidApproachingPercent(approachingPercent);
  }
  if (scale.resolutionMg > weightMg && weightMg > 0) {
    // The scale cannot have resolved a reading smaller than its own resolution step, so the reading
    // could not have come from this scale.
    throw invalidScaleResolution(
      "the reading is smaller than the scale resolution it was measured on",
    );
  }

  const classification = classifyOnly(weightMg, target);
  const hints = computeHints(
    weightMg,
    target,
    scale,
    approachingPercent,
    classification,
  );
  const surplus =
    classification === WeightClassification.OVER
      ? computeSurplus(weightMg, target.targetMg)
      : null;

  return Object.freeze({ classification, hints, surplus });
}

/** The three-state result on its own: below the band, inside it (inclusive), or above it. */
function classifyOnly(
  weightMg: Quantity,
  target: WeighingTarget,
): WeightClassificationType {
  if (weightMg < target.minMg) {
    return WeightClassification.UNDER;
  }
  if (weightMg > target.maxMg) {
    return WeightClassification.OVER;
  }
  return WeightClassification.ACCEPTABLE;
}

/** The advisory flags. Neither can change the classification. */
function computeHints(
  weightMg: Quantity,
  target: WeighingTarget,
  scale: ScaleProfile,
  approachingPercent: number,
  classification: WeightClassificationType,
): WeightHints {
  const isTargetAchieved =
    Math.abs(weightMg - target.targetMg) <= scale.resolutionMg;

  const threshold = approachingThreshold(target.targetMg, approachingPercent);
  const isApproaching =
    classification === WeightClassification.UNDER && weightMg >= threshold;

  return Object.freeze({ isTargetAchieved, isApproaching });
}

export { percentOfTarget };
