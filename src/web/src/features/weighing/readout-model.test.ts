import {
  createScaleProfile,
  createScaleSelectionRule,
  createWeighingTarget,
  WeightClassification,
} from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { ScaleReadingBody, ScaleSummary } from "../../api/live-weight";
import type {
  SessionComponent,
  WeighingSessionView,
} from "../../api/weighing-session";
import {
  barModel,
  isFinishedState,
  MIN_BAND_WIDTH_PERCENT,
  percentOfFullScale,
  railModel,
  readoutModel,
  remainingMg,
  scaleFor,
  statusHints,
  statusSituation,
  targetOf,
} from "./readout-model";

/**
 * The tests of the weighing screen's logic.
 *
 * The scenario is the mockup's own: the five components of B-24187, with Yellow RGB as the one
 * being weighed. Every weight is a whole number of milligrams, so a test that is wrong about a
 * milligram is wrong about a weight.
 */

/** The precision scale: 3 kg, 0.1 g resolution, four decimals. */
const PRECISION: ScaleSummary = {
  scaleId: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
  isConnected: true,
};

/** The heavy-duty scale: 32 kg, 1 g resolution, three decimals. */
const HEAVY_DUTY: ScaleSummary = {
  scaleId: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
  isConnected: true,
};

/** The scale-selection rule: 3 kg on the precision scale, above it on the heavy-duty one. */
const RULE = createScaleSelectionRule({
  thresholdMg: 3_000_000,
  atOrBelow: createScaleProfile({
    id: PRECISION.scaleId,
    name: PRECISION.name,
    capacityMg: PRECISION.capacityMg,
    resolutionMg: PRECISION.resolutionMg,
    displayDecimals: PRECISION.displayDecimals,
  }),
  above: createScaleProfile({
    id: HEAVY_DUTY.scaleId,
    name: HEAVY_DUTY.name,
    capacityMg: HEAVY_DUTY.capacityMg,
    resolutionMg: HEAVY_DUTY.resolutionMg,
    displayDecimals: HEAVY_DUTY.displayDecimals,
  }),
});

/** The five components of B-24187, in recipe order. */
const COMPONENTS: readonly SessionComponent[] = [
  {
    chemicalId: "DYE-1180",
    name: "Remazol Brill. Blue RSPL",
    kind: "DYE",
    sequence: 1,
    targetMg: 1_240_000,
    toleranceMg: 6_000,
    proposedLot: "2026-0341",
    state: "WEIGHED",
  },
  {
    chemicalId: "DYE-2204",
    name: "Remazol Red RB",
    kind: "DYE",
    sequence: 2,
    targetMg: 386_000,
    toleranceMg: 2_000,
    proposedLot: "2026-0298",
    state: "WEIGHED",
  },
  {
    chemicalId: "DYE-4471",
    name: "Remazol Yellow RGB",
    kind: "DYE",
    sequence: 3,
    targetMg: 94_000,
    toleranceMg: 500,
    proposedLot: "2026-0387",
    state: "ACTIVE",
  },
  {
    chemicalId: "AUX-0101",
    name: "Sodium Sulphate",
    kind: "AUX",
    sequence: 4,
    targetMg: 24_000_000,
    toleranceMg: 120_000,
    proposedLot: "2026-0112",
    state: "PENDING",
  },
  {
    chemicalId: "AUX-0107",
    name: "Soda Ash",
    kind: "AUX",
    sequence: 5,
    targetMg: 9_600_000,
    toleranceMg: 48_000,
    proposedLot: "2026-0155",
    state: "PENDING",
  },
];

/** A session view with the given components, the active one and the suggestion. */
function viewOf(
  components: readonly SessionComponent[],
  activeChemicalId: string | null,
  suggestedChemicalId: string | null,
): WeighingSessionView {
  return {
    session: {
      sessionId: "session-1",
      batchId: "B-24187",
      operatorId: "OP-1",
      operatorName: "R. Karim",
      startedAt: "2026-08-04T07:41:00.000Z",
      status: "ACTIVE",
      components,
      activeChemicalId,
    },
    active:
      components.find(
        (component) => component.chemicalId === activeChemicalId,
      ) ?? null,
    suggested:
      components.find(
        (component) => component.chemicalId === suggestedChemicalId,
      ) ?? null,
  };
}

/** The view of the mockup's scenario: Yellow RGB is being weighed. */
const YELLOW_VIEW = viewOf(COMPONENTS, "DYE-4471", "AUX-0101");

/** A reading of the given net weight, with the API's verdict attached. */
function readingOf(
  netMg: number,
  classification?: WeightClassification,
  isStable = true,
): ScaleReadingBody {
  return {
    scaleId: PRECISION.scaleId,
    grossMg: netMg + 214_000,
    netMg,
    tareMg: 214_000,
    isStable,
    readAt: "2026-08-04T07:42:00.000Z",
    lagMs: 12,
    ...(classification === undefined
      ? {}
      : {
          classification,
          hints: { isTargetAchieved: false, isApproaching: false },
          surplus: null,
        }),
  };
}

describe("the recipe rail", () => {
  it("lists every component of the recipe with its code, target, scale and state", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    expect(model.rows).toHaveLength(5);
    expect(model.batchId).toBe("B-24187");

    const yellow = model.rows[2];
    expect(yellow?.name).toBe("Remazol Yellow RGB");
    expect(yellow?.code).toBe("DYE-4471");
    expect(yellow?.targetText).toBe("0.0940 kg");
    expect(yellow?.scaleName).toBe("Precision Scale");
    expect(yellow?.state).toBe("ACTIVE");
  });

  it("writes every target in kilograms, with the decimals of its own scale", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    // The precision scale shows four decimals, the heavy-duty scale three.
    expect(model.rows[2]?.targetText).toBe("0.0940 kg");
    expect(model.rows[3]?.targetText).toBe("24.000 kg");
  });

  it("chooses the scale by the target, using the shared kernel's rule", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    // 94 g is at or below the 3 kg threshold, so the precision scale.
    expect(model.rows[2]?.scaleName).toBe("Precision Scale");
    // 24 kg is above it, so the heavy-duty scale.
    expect(model.rows[3]?.scaleName).toBe("Heavy-Duty Scale");
  });

  it("counts the weighed components against the whole recipe", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    expect(model.weighedCount).toBe(2);
    expect(model.totalCount).toBe(5);
  });

  it("counts an overridden component as weighed, because it was weighed by exception", () => {
    const overridden = COMPONENTS.map((component) =>
      component.chemicalId === "AUX-0101"
        ? { ...component, state: "OVERRIDDEN" as const }
        : component,
    );

    const model = railModel(viewOf(overridden, "DYE-4471", null), RULE);

    expect(model.weighedCount).toBe(3);
    expect(model.totalCount).toBe(5);
  });

  it("marks the active component and the suggestion", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    expect(model.rows[2]?.isActive).toBe(true);
    expect(model.rows[3]?.isSuggested).toBe(true);
    expect(model.rows[0]?.isActive).toBe(false);
    expect(model.rows[0]?.isSuggested).toBe(false);
  });

  it("shows the actual of a weighed component when the session view carries one", () => {
    const weighed = COMPONENTS.map((component) =>
      component.chemicalId === "DYE-1180"
        ? { ...component, actualMg: 1_241_500 }
        : component,
    );

    const model = railModel(viewOf(weighed, "DYE-4471", null), RULE);

    expect(model.rows[0]?.actualMg).toBe(1_241_500);
    expect(model.rows[0]?.actualText).toBe("1.2415 kg");
  });

  it("shows no actual when the session view carries none", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    expect(model.rows[0]?.actualMg).toBeNull();
    expect(model.rows[0]?.actualText).toBeNull();
  });

  it("shows no actual when the session view carries an empty one", () => {
    const empty = COMPONENTS.map((component) =>
      component.chemicalId === "DYE-1180"
        ? { ...component, actualMg: null }
        : component,
    );

    const model = railModel(viewOf(empty, "DYE-4471", null), RULE);

    expect(model.rows[0]?.actualMg).toBeNull();
    expect(model.rows[0]?.actualText).toBeNull();
  });

  it("makes a finished component unselectable and an outstanding one selectable", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    expect(model.rows[0]?.isSelectable).toBe(false);
    expect(model.rows[1]?.isSelectable).toBe(false);
    expect(model.rows[2]?.isSelectable).toBe(true);
    expect(model.rows[3]?.isSelectable).toBe(true);
  });

  it("keeps the recipe's order", () => {
    const model = railModel(YELLOW_VIEW, RULE);

    expect(model.rows.map((row) => row.code)).toEqual([
      "DYE-1180",
      "DYE-2204",
      "DYE-4471",
      "AUX-0101",
      "AUX-0107",
    ]);
  });

  it("knows which states mean the component is finished", () => {
    expect(isFinishedState("WEIGHED")).toBe(true);
    expect(isFinishedState("OVERRIDDEN")).toBe(true);
    expect(isFinishedState("ACTIVE")).toBe(false);
    expect(isFinishedState("PENDING")).toBe(false);
  });

  it("chooses the precision scale for a target exactly at the threshold", () => {
    const yellow = COMPONENTS[2];
    if (yellow === undefined) {
      throw new Error("The recipe has no third component");
    }
    const atThreshold = {
      ...yellow,
      targetMg: 3_000_000,
    };

    expect(scaleFor(atThreshold, RULE).id).toBe("precision");
  });
});

describe("the live readout", () => {
  const target = createWeighingTarget({ targetMg: 94_000, toleranceMg: 500 });
  const profile = createScaleProfile({
    id: PRECISION.scaleId,
    name: PRECISION.name,
    capacityMg: PRECISION.capacityMg,
    resolutionMg: PRECISION.resolutionMg,
    displayDecimals: PRECISION.displayDecimals,
  });

  it("shows the target and the acceptable range as distinct values", () => {
    const model = readoutModel(
      target,
      profile,
      readingOf(94_000, WeightClassification.ACCEPTABLE),
      null,
    );

    expect(model.targetText).toBe("0.0940 kg");
    expect(model.minText).toBe("0.0935 kg");
    expect(model.maxText).toBe("0.0945 kg");
    expect(model.targetText).not.toBe(model.minText);
    expect(model.targetText).not.toBe(model.maxText);
  });

  it("shows the weight on the scale now", () => {
    const model = readoutModel(
      target,
      profile,
      readingOf(93_600, WeightClassification.UNDER),
      null,
    );

    expect(model.nowText).toBe("0.0936 kg");
  });

  it("shows how much is still to weigh", () => {
    const model = readoutModel(
      target,
      profile,
      readingOf(50_000, WeightClassification.UNDER),
      null,
    );

    expect(model.remainingText).toBe("0.0440 kg");
    expect(model.remainingMg).toBe(44_000);
  });

  it("shows zero still to weigh once the target is exceeded", () => {
    const model = readoutModel(
      target,
      profile,
      readingOf(100_000, WeightClassification.OVER),
      null,
    );

    expect(model.remainingText).toBe("0.0000 kg");
    expect(model.remainingMg).toBe(0);
  });

  it("never shows a negative still-to-weigh", () => {
    expect(remainingMg(94_000, 200_000)).toBe(0);
    expect(remainingMg(94_000, 94_000)).toBe(0);
    expect(remainingMg(94_000, 94_001)).toBe(0);
  });

  it("shows no weight at all before the first reading arrives", () => {
    const model = readoutModel(target, profile, null, null);

    expect(model.nowText).toBe("--");
    expect(model.remainingText).toBe("--");
    // The target is known even without a reading.
    expect(model.targetText).toBe("0.0940 kg");
  });

  it("says the reading is settling when it has not settled", () => {
    const model = readoutModel(
      target,
      profile,
      readingOf(94_000, WeightClassification.ACCEPTABLE, false),
      null,
    );

    expect(model.isSettling).toBe(true);
    expect(model.isStable).toBe(false);
  });

  it("derives the target's range from the tolerance, using the shared kernel", () => {
    const yellow = COMPONENTS[2];
    if (yellow === undefined) {
      throw new Error("The recipe has no third component");
    }
    const derived = targetOf(yellow);

    expect(derived.targetMg).toBe(94_000);
    expect(derived.toleranceMg).toBe(500);
    expect(derived.minMg).toBe(93_500);
    expect(derived.maxMg).toBe(94_500);
  });
});

describe("the band bar", () => {
  const target = createWeighingTarget({ targetMg: 94_000, toleranceMg: 500 });
  const profile = createScaleProfile({
    id: PRECISION.scaleId,
    name: PRECISION.name,
    capacityMg: PRECISION.capacityMg,
    resolutionMg: PRECISION.resolutionMg,
    displayDecimals: PRECISION.displayDecimals,
  });

  it("marks the band and the target, and both are on the bar", () => {
    const model = barModel(
      target,
      profile,
      PRECISION.capacityMg,
      readingOf(94_000, WeightClassification.ACCEPTABLE),
      null,
    );

    // 93 500 mg on a 3 000 000 mg scale is 3.1167 % along the bar.
    expect(model.bandStartPercent).toBeCloseTo(3.1167, 3);
    expect(model.targetPercent).toBeCloseTo(3.1333, 3);
    expect(model.bandWidthPercent).toBeGreaterThan(0);
    expect(model.bandStartPercent).toBeLessThan(model.targetPercent);
  });

  it("draws the band at a minimum visible width when the real one is thinner", () => {
    const model = barModel(
      target,
      profile,
      PRECISION.capacityMg,
      readingOf(94_000, WeightClassification.ACCEPTABLE),
      null,
    );

    // The real band is 1 000 mg on 3 000 000 mg, which is 0.033 % of the bar.
    expect(model.bandWidthPercent).toBe(MIN_BAND_WIDTH_PERCENT);
  });

  it("states the band's real numbers in the caption, whatever the drawing does", () => {
    const model = barModel(
      target,
      profile,
      PRECISION.capacityMg,
      readingOf(94_000, WeightClassification.ACCEPTABLE),
      null,
    );

    expect(model.minText).toBe("0.0935 kg");
    expect(model.maxText).toBe("0.0945 kg");
    expect(model.toleranceText).toBe("0.0005 kg");
    expect(model.fullScaleText).toBe("3.0000 kg");
  });

  it("fills the bar by the weight as a fraction of the scale's capacity", () => {
    const model = barModel(
      target,
      profile,
      PRECISION.capacityMg,
      readingOf(1_500_000, WeightClassification.UNDER),
      null,
    );

    expect(model.fillPercent).toBeCloseTo(50, 6);
  });

  it("keeps the fill on the bar when the weight is past the full scale", () => {
    const model = barModel(
      target,
      profile,
      PRECISION.capacityMg,
      readingOf(9_000_000, WeightClassification.OVER),
      null,
    );

    expect(model.fillPercent).toBe(100);
  });

  it("starts the fill at zero when there is no reading", () => {
    const model = barModel(target, profile, PRECISION.capacityMg, null, null);

    expect(model.fillPercent).toBe(0);
  });

  it("reads a weight as a percentage of the full scale, clamped to the bar", () => {
    expect(percentOfFullScale(500, 1_000)).toBe(50);
    expect(percentOfFullScale(2_000, 1_000)).toBe(100);
    expect(percentOfFullScale(-500, 1_000)).toBe(0);
    expect(percentOfFullScale(500, 0)).toBe(0);
  });
});

describe("the status situation", () => {
  it("says the scale is not answering before it says anything about the weight", () => {
    expect(
      statusSituation(
        WeightClassification.ACCEPTABLE,
        true,
        true,
        false,
        false,
      ),
    ).toBe("SCALE_UNAVAILABLE");
  });

  it("says the component is weighed before it says there is nothing to weigh", () => {
    expect(
      statusSituation(WeightClassification.ACCEPTABLE, true, false, true, true),
    ).toBe("COMPONENT_WEIGHED");
  });

  it("says there is nothing to weigh when no component is chosen", () => {
    expect(
      statusSituation(
        WeightClassification.ACCEPTABLE,
        true,
        false,
        true,
        false,
      ),
    ).toBe("NO_COMPONENT");
  });

  it("says the weight is settling before it gives a verdict", () => {
    expect(
      statusSituation(
        WeightClassification.ACCEPTABLE,
        false,
        true,
        true,
        false,
      ),
    ).toBe("SETTLING");
  });

  it("gives the three verdicts their own situations", () => {
    expect(
      statusSituation(WeightClassification.UNDER, true, true, true, false),
    ).toBe("UNDER");
    expect(
      statusSituation(WeightClassification.ACCEPTABLE, true, true, true, false),
    ).toBe("ACCEPTABLE");
    expect(
      statusSituation(WeightClassification.OVER, true, true, true, false),
    ).toBe("OVER");
  });

  it("shows the approaching hint only while the reading is still under", () => {
    const hints = { isTargetAchieved: false, isApproaching: true };

    expect(statusHints("UNDER", hints)).toEqual(["APPROACHING"]);
    expect(statusHints("ACCEPTABLE", hints)).toEqual([]);
  });

  it("shows the target-achieved hint whenever the kernel says so", () => {
    const hints = { isTargetAchieved: true, isApproaching: false };

    expect(statusHints("ACCEPTABLE", hints)).toEqual(["TARGET_ACHIEVED"]);
    expect(statusHints("OVER", hints)).toEqual(["TARGET_ACHIEVED"]);
  });

  it("shows the settling hint while the weight is settling", () => {
    expect(
      statusHints("SETTLING", {
        isTargetAchieved: false,
        isApproaching: false,
      }),
    ).toEqual(["SETTLING"]);
  });

  it("shows no hint when the kernel gave none", () => {
    expect(statusHints("UNDER", null)).toEqual([]);
  });
});
