import { WeightClassification, createScaleProfile } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { SurplusReport } from "../../api/weighing-session-overshoot";
import { createTextReader } from "../../text/use-text";
import { surplusModel } from "./surplus-model";

/**
 * The tests of the surplus panel.
 *
 * **The panel shows the surplus and nothing else.** The mockup carried a table of recalculated
 * targets and it is not adopted (D-13): the station has no route that changes a component's
 * target, so a panel that showed one would be showing a number the station has never agreed to.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** The precision scale's own profile, as the shared kernel wants it. */
const SCALE = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

/** A report of a reading that is over its target. */
const OVER: SurplusReport = {
  state: {
    isOvershooting: true,
    classification: WeightClassification.OVER,
    surplus: { amountMg: 6_000, percentOfTarget: 6.38 },
    hints: { isTargetAchieved: false, isApproaching: false },
    targetMg: 94_000,
    netMg: 100_000,
    message: "The quantity is excessive.",
  },
  targetMg: 94_000,
  toleranceMg: 500,
  minMg: 93_500,
  maxMg: 94_500,
  scaleId: "precision",
  scaleName: "Precision Scale",
};

/** A report of a reading that is inside the band. */
const ACCEPTABLE: SurplusReport = {
  ...OVER,
  state: {
    ...OVER.state,
    isOvershooting: false,
    classification: WeightClassification.ACCEPTABLE,
    surplus: null,
    netMg: 94_000,
    message: "",
  },
};

/** A report of a reading that is under its target. */
const UNDER: SurplusReport = {
  ...ACCEPTABLE,
  state: {
    ...ACCEPTABLE.state,
    classification: WeightClassification.UNDER,
    netMg: 80_000,
  },
};

describe("the surplus panel", () => {
  it("shows the surplus amount and its percentage", () => {
    const model = surplusModel(OVER, SCALE, TEXT);

    expect(model.isVisible).toBe(true);
    expect(model.amountText).toBe(
      TEXT.tf("surplus.amount", { amount: "0.0060 kg" }),
    );
    expect(model.percentText).toBe(
      TEXT.tf("surplus.percent", { percent: "6.38" }),
    );
  });

  it("shows the amount in the scale's own units when it has one", () => {
    const model = surplusModel(OVER, SCALE, TEXT);

    // 6000 mg on a scale with four decimals is 0.0060 kg.
    expect(model.amountText).toContain("0.0060");
  });

  it("produces no recalculated target", () => {
    const model = surplusModel(OVER, SCALE, TEXT);

    // The panel's own shape: an amount and a percent, and nothing else.
    expect(Object.keys(model).sort()).toEqual([
      "amountText",
      "isVisible",
      "netMg",
      "percentText",
    ]);
    expect(model.amountText).not.toContain("94");
  });

  it("is not shown at all for a reading inside the band", () => {
    // "There is no surplus" and "the surplus is nothing" are different statements.
    const model = surplusModel(ACCEPTABLE, SCALE, TEXT);

    expect(model.isVisible).toBe(false);
  });

  it("is not shown for a reading under the target", () => {
    expect(surplusModel(UNDER, SCALE, TEXT).isVisible).toBe(false);
  });

  it("is not shown when there is no report at all", () => {
    expect(surplusModel(null, SCALE, TEXT).isVisible).toBe(false);
  });

  it("is not shown when the report says it is overshooting but names no surplus", () => {
    const model = surplusModel(
      {
        ...OVER,
        state: { ...OVER.state, surplus: null },
      },
      SCALE,
      TEXT,
    );

    // The panel must not show a number the report did not give.
    expect(model.isVisible).toBe(false);
  });

  it("carries the reading the surplus was computed from", () => {
    expect(surplusModel(OVER, SCALE, TEXT).netMg).toBe(100_000);
  });

  it("shows the raw milligrams when there is no scale to format them with", () => {
    const model = surplusModel(OVER, null, TEXT);

    expect(model.amountText).toBe(
      TEXT.tf("surplus.amountRaw", { amount: "6000" }),
    );
  });
});
