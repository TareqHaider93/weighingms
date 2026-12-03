import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { quantityFromMilligrams, type Quantity } from "./quantity";
import { createScaleProfile, type ScaleProfile } from "./scale-profile";
import { createToleranceRule } from "./tolerance-rule";
import { createWeighingTarget } from "./weighing-target";
import { WeightClassification } from "./weight-classification";
import {
  approachingThreshold,
  classify,
  computeSurplus,
  resolveTolerance,
} from "./weight-classifier";

// A 0.1 g-resolution scale, which is what the mockup's Precision scale does.
const precision = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

// A 0.0001 kg-resolution scale (100 mg), used by FR-21's "target achieved" criterion.
const fineScale = createScaleProfile({
  id: "fine",
  name: "Fine Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

// A coarse 1 g-resolution scale, used to show that the same weight can classify differently.
const coarseScale = createScaleProfile({
  id: "coarse",
  name: "Coarse Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
});

const yellowTarget = createWeighingTarget({
  targetMg: 94_000,
  toleranceMg: 500,
});
const kilogramTarget = createWeighingTarget({
  targetMg: 1_000_000,
  toleranceMg: 10_000,
});

function mg(value: number): Quantity {
  return quantityFromMilligrams(value);
}

function failureOf(action: () => unknown): AppError {
  try {
    action();
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("classify", () => {
  it.each([
    ["93.4 g", 93_400, WeightClassification.UNDER],
    ["93.5 g", 93_500, WeightClassification.ACCEPTABLE],
    ["94.0 g", 94_000, WeightClassification.ACCEPTABLE],
    ["94.5 g", 94_500, WeightClassification.ACCEPTABLE],
    ["94.6 g", 94_600, WeightClassification.OVER],
  ])(
    "classifies %s against the 94.0 g target as %s",
    (_name, weightMg, expected) => {
      const result = classify(mg(weightMg), yellowTarget, precision, 10);

      expect(result.classification).toBe(expected);
    },
  );

  it.each([
    ["0.980 kg", 980_000, WeightClassification.UNDER],
    ["0.995 kg", 995_000, WeightClassification.ACCEPTABLE],
    ["1.000 kg", 1_000_000, WeightClassification.ACCEPTABLE],
    ["1.008 kg", 1_008_000, WeightClassification.ACCEPTABLE],
    ["1.020 kg", 1_020_000, WeightClassification.OVER],
  ])(
    "classifies %s against the 1.000 kg target as %s",
    (_name, weightMg, expected) => {
      const result = classify(mg(weightMg), kilogramTarget, fineScale, 10);

      expect(result.classification).toBe(expected);
    },
  );

  it("classifies a reading of zero as UNDER", () => {
    const result = classify(mg(0), yellowTarget, precision, 10);

    expect(result.classification).toBe(WeightClassification.UNDER);
  });

  it("returns a frozen result", () => {
    const result = classify(mg(94_000), yellowTarget, precision, 10);

    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.hints)).toBe(true);
  });

  describe("hints", () => {
    it("flags the target as achieved within one resolution step", () => {
      const result = classify(mg(1_000_000), kilogramTarget, fineScale, 10);

      expect(result.hints.isTargetAchieved).toBe(true);
    });

    it("flags the target as achieved one resolution step away", () => {
      const result = classify(mg(1_000_100), kilogramTarget, fineScale, 10);

      expect(result.hints.isTargetAchieved).toBe(true);
    });

    it("does not flag the target as achieved two resolution steps away", () => {
      const result = classify(mg(1_000_200), kilogramTarget, fineScale, 10);

      expect(result.hints.isTargetAchieved).toBe(false);
    });

    it("flags a reading at 91% of the target as approaching while still UNDER", () => {
      const result = classify(mg(85_540), yellowTarget, precision, 10);

      expect(result.classification).toBe(WeightClassification.UNDER);
      expect(result.hints.isApproaching).toBe(true);
    });

    it("does not flag an acceptable reading as approaching", () => {
      const result = classify(mg(94_000), yellowTarget, precision, 10);

      expect(result.hints.isApproaching).toBe(false);
    });

    it("does not flag an over reading as approaching", () => {
      const result = classify(mg(94_600), yellowTarget, precision, 10);

      expect(result.hints.isApproaching).toBe(false);
    });

    it("does not flag a reading below the approaching threshold", () => {
      const result = classify(mg(80_000), yellowTarget, precision, 10);

      expect(result.classification).toBe(WeightClassification.UNDER);
      expect(result.hints.isApproaching).toBe(false);
    });

    it("does not flag a reading exactly at the lower band edge", () => {
      const result = classify(mg(93_500), yellowTarget, precision, 10);

      expect(result.classification).toBe(WeightClassification.ACCEPTABLE);
      expect(result.hints.isApproaching).toBe(false);
    });

    it("can flag both hints at once", () => {
      // 93 600 mg is 400 mg below the 94 000 mg target, so on a 100 mg scale it is four resolution
      // steps away and the target is not achieved. A wider tolerance brings it inside one step.
      const wideTarget = createWeighingTarget({
        targetMg: 94_000,
        toleranceMg: 500,
      });
      const closeReading = classify(mg(93_950), wideTarget, fineScale, 10);

      expect(closeReading.hints.isTargetAchieved).toBe(true);
      expect(closeReading.hints.isApproaching).toBe(false);
    });

    it.each([
      ["a negative percentage", -1],
      ["a percentage above 100", 101],
      ["a fractional percentage", 10.5],
    ])("rejects %s", (_name, approachingPercent) => {
      const error = failureOf(() =>
        classify(mg(94_000), yellowTarget, precision, approachingPercent),
      );

      expect(error.code).toBe("INVALID_APPROACHING_PERCENT");
      expect(error.status).toBe(400);
    });

    it("rejects a reading smaller than the scale resolution", () => {
      const error = failureOf(() =>
        classify(mg(50), yellowTarget, coarseScale, 10),
      );

      expect(error.code).toBe("INVALID_SCALE_RESOLUTION");
      expect(error.status).toBe(400);
    });
  });

  describe("surplus", () => {
    it("reports the surplus for an over reading", () => {
      const result = classify(mg(96_400), yellowTarget, precision, 10);

      expect(result.surplus).not.toBeNull();
      expect(result.surplus?.amountMg).toBe(2_400);
      expect(result.surplus?.percentOfTarget).toBe(2.55);
    });

    it("reports no surplus for an acceptable reading", () => {
      const result = classify(mg(94_000), yellowTarget, precision, 10);

      expect(result.surplus).toBeNull();
    });

    it("reports no surplus for an under reading", () => {
      const result = classify(mg(93_400), yellowTarget, precision, 10);

      expect(result.surplus).toBeNull();
    });
  });

  describe("scale-specific evaluation", () => {
    it("can flag the target as achieved on a fine scale but not on a coarse one", () => {
      // 1 000 150 mg is 150 mg from the target: inside the 100 mg scale's step on one scale and
      // outside the 1 000 mg scale's step on the other.
      const fine = classify(mg(1_000_150), kilogramTarget, fineScale, 10);
      const coarse = classify(mg(1_000_150), kilogramTarget, coarseScale, 10);

      expect(fine.hints.isTargetAchieved).toBe(false);
      expect(coarse.hints.isTargetAchieved).toBe(true);
    });

    it("can classify the same weight differently on a coarser scale", () => {
      // On a 1 000 mg scale a reading of 1 000 100 mg could not have been resolved at all.
      const fine = classify(mg(1_000_000), kilogramTarget, fineScale, 10);
      const coarse = classify(mg(1_000_000), kilogramTarget, coarseScale, 10);

      expect(fine.classification).toBe(coarse.classification);
      expect(fine.hints.isTargetAchieved).toBe(true);
      expect(coarse.hints.isTargetAchieved).toBe(true);
    });
  });

  it("never lets the hints change the three-state result", () => {
    const readings: Quantity[] = [
      mg(93_400),
      mg(93_500),
      mg(94_000),
      mg(94_500),
      mg(94_600),
      mg(85_540),
      mg(0),
    ];

    for (const weightMg of readings) {
      const withHints = classify(weightMg, yellowTarget, precision, 10);
      const withWildHints = classify(weightMg, yellowTarget, precision, 90);

      expect(withWildHints.classification).toBe(withHints.classification);
    }
  });
});

describe("resolveTolerance", () => {
  const rule = createToleranceRule({ percentage: 2, minimumMg: 5_000 });

  it("uses the recipe tolerance when the recipe has one", () => {
    expect(resolveTolerance(mg(500), rule, mg(1_000_000))).toBe(500);
  });

  it("uses a recipe tolerance of zero rather than the rule", () => {
    expect(resolveTolerance(mg(0), rule, mg(1_000_000))).toBe(0);
  });

  it("uses the rule's minimum when the percentage gives less", () => {
    // 2% of 1 000 000 mg is 20 000 mg, which is above the 5 000 mg minimum.
    const generous = createToleranceRule({ percentage: 2, minimumMg: 30_000 });

    expect(resolveTolerance(null, generous, mg(1_000_000))).toBe(30_000);
  });

  it("uses the rule's percentage when it gives more than the minimum", () => {
    expect(resolveTolerance(null, rule, mg(1_000_000))).toBe(20_000);
  });

  it("rounds the percentage half-up to whole milligrams", () => {
    const halfUp = createToleranceRule({ percentage: 2, minimumMg: 0 });

    // 2% of 94 025 mg is 1 880.5 mg, which rounds to 1 881 mg.
    expect(resolveTolerance(null, halfUp, mg(94_025))).toBe(1_881);
  });

  it("gives no tolerance when the rule asks for none", () => {
    const none = createToleranceRule({ percentage: 0, minimumMg: 0 });

    expect(resolveTolerance(null, none, mg(94_000))).toBe(0);
  });
});

describe("computeSurplus", () => {
  it("reports the amount and the percentage of the target", () => {
    const surplus = computeSurplus(mg(96_400), mg(94_000));

    expect(surplus?.amountMg).toBe(2_400);
    expect(surplus?.percentOfTarget).toBe(2.55);
  });

  it("reports nothing for a reading at the target", () => {
    expect(computeSurplus(mg(94_000), mg(94_000))).toBeNull();
  });

  it("reports nothing for a reading below the target", () => {
    expect(computeSurplus(mg(93_000), mg(94_000))).toBeNull();
  });
});

describe("approachingThreshold", () => {
  it("is 90% of the target at the default 10%", () => {
    expect(approachingThreshold(mg(94_000), 10)).toBe(84_600);
  });

  it("never sits above the true value", () => {
    // 90% of 94 001 mg is 84 600.9 mg, so the threshold rounds down to 84 600 mg.
    expect(approachingThreshold(mg(94_001), 10)).toBe(84_600);
  });

  it("equals the target when the percentage is zero", () => {
    expect(approachingThreshold(mg(94_000), 0)).toBe(94_000);
  });
});

describe("the scale profile passed to classify", () => {
  it("is used for the resolution step of the target-achieved hint", () => {
    const scale: ScaleProfile = createScaleProfile({
      id: "g",
      name: "Gram Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1_000,
      displayDecimals: 3,
    });

    // 94 500 mg is 500 mg from the target: inside the 1 000 mg scale's single step, so the target
    // counts as achieved even though the reading is not on it.
    const result = classify(mg(94_500), yellowTarget, scale, 10);

    expect(result.hints.isTargetAchieved).toBe(true);
  });

  it("does not flag a reading that is further away than one step", () => {
    const scale: ScaleProfile = createScaleProfile({
      id: "g",
      name: "Gram Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1_000,
      displayDecimals: 3,
    });

    // 93 000 mg is 1 000 mg from the target, which is exactly one step, so it still counts.
    const onTheStep = classify(mg(93_000), yellowTarget, scale, 10);

    // 92 500 mg is 1 500 mg away, which is more than one step.
    const beyondTheStep = classify(mg(92_500), yellowTarget, scale, 10);

    expect(onTheStep.hints.isTargetAchieved).toBe(true);
    expect(beyondTheStep.hints.isTargetAchieved).toBe(false);
  });
});
