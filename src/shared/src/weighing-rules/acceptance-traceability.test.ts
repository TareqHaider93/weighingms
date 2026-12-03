import { describe, expect, it } from "vitest";

import {
  acceptableRange,
  classify,
  computeSurplus,
  createScaleProfile,
  createToleranceRule,
  createWeighingTarget,
  resolveTolerance,
} from "../index";
import { quantityFromMilligrams, type Quantity } from "./quantity";

const mg = (value: number): Quantity => quantityFromMilligrams(value);

// A traceability suite: every acceptance criterion of stories 003, 004 and 005, asserted against
// the implementation. This file exists so the test report can state, as verified fact, that each
// written criterion holds - not merely that a test named after it passes.

const fine = createScaleProfile({
  id: "fine",
  name: "Fine Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});
const coarse = createScaleProfile({
  id: "coarse",
  name: "Coarse Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
});

const kilogram = createWeighingTarget({
  targetMg: 1_000_000,
  toleranceMg: 10_000,
});
const yellow = createWeighingTarget({ targetMg: 94_000, toleranceMg: 500 });

describe("story 003 - tolerance and acceptable range", () => {
  it("AC1: 1.000 kg with a recipe tolerance of 0.010 kg gives 0.990 kg to 1.010 kg inclusive", () => {
    expect(kilogram.minMg).toBe(990_000);
    expect(kilogram.maxMg).toBe(1_010_000);
    expect(classify(mg(990_000), kilogram, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
    expect(classify(mg(1_010_000), kilogram, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
  });

  it("AC2: with no recipe tolerance the configured default for the scale is used", () => {
    const rule = createToleranceRule({ percentage: 2, minimumMg: 0 });

    expect(resolveTolerance(null, rule, mg(1_000_000))).toBe(20_000);
  });

  it("AC3: when the percentage gives less than the minimum, the minimum is used", () => {
    const rule = createToleranceRule({ percentage: 2, minimumMg: 30_000 });

    expect(resolveTolerance(null, rule, mg(1_000_000))).toBe(30_000);
  });

  it("edge: a tolerance larger than the target clamps the lower bound at 0", () => {
    expect(acceptableRange(mg(1_000), mg(2_000)).minMg).toBe(0);
  });
});

describe("story 004 - classify weight", () => {
  it("AC1: 93.4 g against 94.0 g +/-0.5 g is UNDER", () => {
    expect(classify(mg(93_400), yellow, fine, 10).classification).toBe("UNDER");
  });

  it("AC2: 93.5, 94.0 and 94.5 g against 94.0 g +/-0.5 g are ACCEPTABLE", () => {
    expect(classify(mg(93_500), yellow, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
    expect(classify(mg(94_000), yellow, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
    expect(classify(mg(94_500), yellow, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
  });

  it("AC3: 94.6 g against 94.0 g +/-0.5 g is OVER", () => {
    expect(classify(mg(94_600), yellow, fine, 10).classification).toBe("OVER");
  });

  it("AC4: the PDF example classifies as UNDER / ACCEPTABLE / ACCEPTABLE / ACCEPTABLE / OVER", () => {
    expect(classify(mg(980_000), kilogram, fine, 10).classification).toBe(
      "UNDER",
    );
    expect(classify(mg(995_000), kilogram, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
    expect(classify(mg(1_000_000), kilogram, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
    expect(classify(mg(1_008_000), kilogram, fine, 10).classification).toBe(
      "ACCEPTABLE",
    );
    expect(classify(mg(1_020_000), kilogram, fine, 10).classification).toBe(
      "OVER",
    );
  });

  it("AC5: two scales with different resolution can give different results", () => {
    const onFine = classify(mg(1_000_150), kilogram, fine, 10);
    const onCoarse = classify(mg(1_000_150), kilogram, coarse, 10);

    expect(onFine.hints.isTargetAchieved).toBe(false);
    expect(onCoarse.hints.isTargetAchieved).toBe(true);
  });

  it("edge: a reading of 0 mg is UNDER", () => {
    expect(classify(mg(0), yellow, fine, 10).classification).toBe("UNDER");
  });

  it("uses integer-milligram arithmetic only", () => {
    expect(Number.isInteger(yellow.minMg)).toBe(true);
    expect(Number.isInteger(yellow.maxMg)).toBe(true);
    expect(yellow.minMg).toBe(93_500);
    expect(yellow.maxMg).toBe(94_500);
  });
});

describe("story 005 - hints and surplus", () => {
  it("AC1: a weight within one scale resolution step flags Target achieved", () => {
    expect(
      classify(mg(1_000_000), kilogram, fine, 10).hints.isTargetAchieved,
    ).toBe(true);
    expect(
      classify(mg(1_000_100), kilogram, fine, 10).hints.isTargetAchieved,
    ).toBe(true);
    expect(
      classify(mg(1_000_200), kilogram, fine, 10).hints.isTargetAchieved,
    ).toBe(false);
  });

  it("AC2: a weight at 91% of the target flags Approaching while still UNDER", () => {
    const atNinetyOnePercent = classify(
      mg(Math.floor(94_000 * 0.91)),
      yellow,
      fine,
      10,
    );

    expect(atNinetyOnePercent.classification).toBe("UNDER");
    expect(atNinetyOnePercent.hints.isApproaching).toBe(true);
  });

  it("AC3: a target of 94.0 g read at 96.4 g has a surplus of +2.4 g and 2.55%", () => {
    const surplus = computeSurplus(mg(96_400), mg(94_000));

    expect(surplus?.amountMg).toBe(2_400);
    expect(surplus?.percentOfTarget).toBe(2.55);
  });

  it("AC4: the hints never change the three-state result", () => {
    const readings = [93_400, 93_500, 94_000, 94_500, 94_600, 85_540, 0].map(
      mg,
    );

    for (const weightMg of readings) {
      expect(classify(weightMg, yellow, fine, 90).classification).toBe(
        classify(weightMg, yellow, fine, 10).classification,
      );
    }
  });

  it("edge: a reading exactly at the lower band edge is ACCEPTABLE with no approaching hint", () => {
    const atTheEdge = classify(mg(93_500), yellow, fine, 10);

    expect(atTheEdge.classification).toBe("ACCEPTABLE");
    expect(atTheEdge.hints.isApproaching).toBe(false);
    expect(atTheEdge.surplus).toBeNull();
  });
});
