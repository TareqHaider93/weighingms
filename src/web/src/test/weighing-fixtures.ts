import {
  createScaleProfile,
  createScaleSelectionRule,
  createWeighingTarget,
  WeightClassification,
} from "@weighingms/shared";

import type {
  ScaleReadingBody,
  ScaleSummary,
  WeightResult,
} from "../api/live-weight";
import type {
  SessionComponent,
  WeighingSessionView,
} from "../api/weighing-session";
import {
  barModel,
  railModel,
  readoutModel,
  type BarModel,
  type RailModel,
  type ReadoutModel,
} from "../features/weighing/readout-model";
import { statusModel } from "../features/weighing/status-message";
import { createTextReader } from "../text/use-text";

/**
 * The scenario the weighing screen's tests are written against: the mockup's own five-component
 * B-24187, with Yellow RGB on the precision scale.
 *
 * The fixtures live beside the tests rather than in the test doubles, because they are the
 * *scenario* rather than a boundary: they are the mockup's own numbers, and every test that
 * needs a batch needs the same one.
 */

/** The precision scale: 3 kg, 0.1 g resolution, four decimals. */
export const PRECISION_SCALE: ScaleSummary = {
  scaleId: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
  isConnected: true,
};

/** The heavy-duty scale: 32 kg, 1 g resolution, three decimals. */
export const HEAVY_DUTY_SCALE: ScaleSummary = {
  scaleId: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
  isConnected: true,
};

/** The scale profile of the precision scale, as the shared kernel wants it. */
export const PRECISION_PROFILE = createScaleProfile({
  id: PRECISION_SCALE.scaleId,
  name: PRECISION_SCALE.name,
  capacityMg: PRECISION_SCALE.capacityMg,
  resolutionMg: PRECISION_SCALE.resolutionMg,
  displayDecimals: PRECISION_SCALE.displayDecimals,
});

/** The scale-selection rule: 3 kg on the precision scale, above it on the heavy-duty one. */
const SCALE_RULE = createScaleSelectionRule({
  thresholdMg: 3_000_000,
  atOrBelow: PRECISION_PROFILE,
  above: createScaleProfile({
    id: HEAVY_DUTY_SCALE.scaleId,
    name: HEAVY_DUTY_SCALE.name,
    capacityMg: HEAVY_DUTY_SCALE.capacityMg,
    resolutionMg: HEAVY_DUTY_SCALE.resolutionMg,
    displayDecimals: HEAVY_DUTY_SCALE.displayDecimals,
  }),
});

/** The five components of B-24187, in recipe order. */
export const B_24187_COMPONENTS: readonly SessionComponent[] = [
  {
    chemicalId: "DYE-1180",
    name: "Remazol Brill. Blue RSPL",
    kind: "DYE",
    sequence: 1,
    targetMg: 1_240_000,
    toleranceMg: 6_000,
    proposedLot: "2026-0341",
    state: "WEIGHED",
    actualMg: 1_241_500,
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
    actualMg: 385_400,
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
    kind: "AUXILIARY",
    sequence: 4,
    targetMg: 24_000_000,
    toleranceMg: 120_000,
    proposedLot: "2026-0112",
    state: "PENDING",
  },
  {
    chemicalId: "AUX-0107",
    name: "Soda Ash",
    kind: "AUXILIARY",
    sequence: 5,
    targetMg: 9_600_000,
    toleranceMg: 48_000,
    proposedLot: "2026-0155",
    state: "PENDING",
  },
];

/** The session view of the mockup's scenario: Yellow RGB is being weighed. */
export const B_24187_VIEW: WeighingSessionView = {
  session: {
    sessionId: "session-1",
    batchId: "B-24187",
    operatorId: "OP-1",
    operatorName: "R. Karim",
    startedAt: "2026-08-04T07:41:00.000Z",
    status: "ACTIVE",
    components: B_24187_COMPONENTS,
    activeChemicalId: "DYE-4471",
  },
  active: B_24187_COMPONENTS[2] ?? null,
  suggested: B_24187_COMPONENTS[3] ?? null,
};

/** The target of Yellow RGB, as the shared kernel derives it. */
const YELLOW_TARGET = createWeighingTarget({
  targetMg: 94_000,
  toleranceMg: 500,
});

/** A reading of the given net weight, with the API's verdict attached. */
export function readingOf(
  netMg: number,
  classification: WeightClassification | null = null,
  isStable = true,
): ScaleReadingBody {
  return {
    scaleId: PRECISION_SCALE.scaleId,
    grossMg: netMg + 214_000,
    netMg,
    tareMg: 214_000,
    isStable,
    readAt: "2026-08-04T07:42:00.000Z",
    lagMs: 12,
    ...(classification === null
      ? {}
      : {
          classification,
          hints: { isTargetAchieved: false, isApproaching: false },
          surplus:
            classification === WeightClassification.OVER
              ? { amountMg: netMg - 94_000, percentOfTarget: 2.55 }
              : null,
        }),
  };
}

/** The rail of the mockup's scenario. */
export function railOf(view: WeighingSessionView = B_24187_VIEW): RailModel {
  return railModel(view, SCALE_RULE);
}

/** The readout of a reading against Yellow RGB's target. */
export function readoutOf(
  reading: ScaleReadingBody | null,
  result: WeightResult | null = null,
): ReadoutModel {
  return readoutModel(YELLOW_TARGET, PRECISION_PROFILE, reading, result);
}

/** The bar of a reading against Yellow RGB's target, on the precision scale. */
export function barOf(
  reading: ScaleReadingBody | null,
  result: WeightResult | null = null,
  fullScaleMg: number = PRECISION_SCALE.capacityMg,
): BarModel {
  return barModel(
    YELLOW_TARGET,
    PRECISION_PROFILE,
    fullScaleMg,
    reading,
    result,
  );
}

/** The status line of a reading against Yellow RGB's target. */
export function statusOf(
  reading: ScaleReadingBody | null,
  result: WeightResult | null = null,
  options: {
    readonly hasComponent?: boolean;
    readonly hasJustWeighed?: boolean;
    readonly isScaleAvailable?: boolean;
  } = {},
): ReturnType<typeof statusModel> {
  return statusModel(
    {
      classification: result?.classification ?? null,
      hints: result?.hints ?? null,
      isStable: reading?.isStable ?? false,
      hasComponent: options.hasComponent ?? true,
      hasJustWeighed: options.hasJustWeighed ?? false,
      isScaleAvailable: options.isScaleAvailable ?? true,
      remainingText: reading === null ? "--" : "0.0000 kg",
      surplusText:
        result?.surplus === null || result?.surplus === undefined
          ? null
          : "0.0064 kg",
    },
    createTextReader(),
  );
}
