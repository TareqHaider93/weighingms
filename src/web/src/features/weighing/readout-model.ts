import {
  createWeighingTarget,
  formatKilograms,
  quantityFromMilligrams,
  selectScale,
  WeightClassification,
  type ScaleProfile,
  type ScaleSelectionRule,
  type WeighingTarget,
} from "@weighingms/shared";

import type {
  ScaleReadingBody,
  WeightHints,
  WeightResult,
} from "../../api/live-weight";
import type {
  ComponentState,
  SessionComponent,
  WeighingSessionView,
} from "../../api/weighing-session";

/**
 * The model behind the weighing screen: what the rail shows, what the readout reads, where the
 * bar's band and target sit, and what the status line says.
 *
 * **The model never classifies a reading on its own.** The verdict comes from the API when the API
 * gives one, and from the shared kernel when it does not — and the kernel is the *same* code the
 * API uses, so the screen and the station cannot come to different conclusions about one reading.
 * The only arithmetic this module does on a weight is the subtraction that answers "how much is
 * still to weigh", which FR-17 defines as never negative.
 */

/**
 * The scale profile of a scale the shared kernel chose.
 *
 * The kernel's own `selectScale` hands back a profile, so the profile is used as it is rather
 * than rebuilt from a summary that may not be the same scale.
 */
export function profileOfScale(scale: ScaleProfile): ScaleProfile {
  return scale;
}

/** The weighing target of a component, with its acceptable range derived from the tolerance. */
export function targetOf(component: SessionComponent): WeighingTarget {
  return createWeighingTarget({
    targetMg: component.targetMg,
    toleranceMg: component.toleranceMg,
  });
}

/* ── The recipe rail ─────────────────────────────────────────────── */

/** One row of the rail: a component with everything the row shows. */
export interface RailRow {
  /** The chemical's own id. */
  readonly chemicalId: string;
  /** The chemical's name. */
  readonly name: string;
  /** The chemical's code, as the recipe gives it. */
  readonly code: string;
  /** Where the component sits in the recipe, from 1. */
  readonly sequence: number;
  /**
   * What kind of component this is: a dye or an auxiliary.
   *
   * The rail's leading marker is drawn from this, as a **shape** — a solid bar for a dye, an
   * outlined bar for an auxiliary. It is never drawn in a dyestuff's own colour: the colour of a
   * dyestuff belongs to the recipe, not to the interface.
   */
  readonly kind: string;
  /** The target, in whole milligrams. */
  readonly targetMg: number;
  /** The target as it is written on screen. */
  readonly targetText: string;
  /** The name of the scale this component is weighed on. */
  readonly scaleName: string;
  /** Where the component is in its life. */
  readonly state: ComponentState;
  /** The weight that was actually weighed, when the session view carries one. */
  readonly actualMg: number | null;
  /** The actual as it is written on screen, when there is one. */
  readonly actualText: string | null;
  /** Whether this row is the one the operator is working on. */
  readonly isActive: boolean;
  /** Whether this row is the one the station suggests next. */
  readonly isSuggested: boolean;
  /** Whether the row may be chosen. A finished component cannot. */
  readonly isSelectable: boolean;
}

/** The rail as the screen shows it. */
export interface RailModel {
  /** The rows, in recipe order. */
  readonly rows: readonly RailRow[];
  /** How many components have been weighed, overridden ones included. */
  readonly weighedCount: number;
  /** How many components the recipe has. */
  readonly totalCount: number;
  /** The batch the recipe is for. */
  readonly batchId: string;
}

/**
 * Whether a state means the component is finished.
 *
 * An `OVERRIDDEN` component was weighed by exception, so it counts towards the progress: the
 * operator did weigh it, and the rail says so rather than leaving it looking outstanding.
 */
export function isFinishedState(state: ComponentState): boolean {
  return state === "WEIGHED" || state === "OVERRIDDEN";
}

/**
 * The scale a component is weighed on.
 *
 * The scale is chosen by FR-11's rule — the target against the scale-selection threshold — and
 * that rule lives in the shared kernel. The UI calls it rather than keeping a rule of its own, so
 * the rail's "selected scale" is the scale the station would choose.
 */
export function scaleFor(
  component: SessionComponent,
  rule: ScaleSelectionRule,
): ScaleProfile {
  return selectScale(quantityFromMilligrams(component.targetMg), rule);
}

/**
 * Builds the rail.
 *
 * The rows keep the recipe's order, because that order is the order the components are weighed
 * in. A component the API left in a state the UI does not recognise is shown as `PENDING` rather
 * than dropped: a row the operator can see is safer than a component that silently vanishes from
 * the list of work.
 */
export function railModel(
  view: WeighingSessionView,
  rule: ScaleSelectionRule,
): RailModel {
  const rows = view.session.components.map((component): RailRow => {
    const profile = profileOfScale(scaleFor(component, rule));
    // The actual is there when the session view carries one, and it is a number when it is there:
    // a component that was never weighed carries no actual at all.
    const actualMg = component.actualMg ?? null;

    return {
      chemicalId: component.chemicalId,
      name: component.name,
      code: component.chemicalId,
      sequence: component.sequence,
      kind: component.kind,
      targetMg: component.targetMg,
      targetText: formatKilograms(
        quantityFromMilligrams(component.targetMg),
        profile,
      ),
      scaleName: profile.name,
      state: component.state,
      actualMg,
      actualText:
        actualMg === null
          ? null
          : formatKilograms(quantityFromMilligrams(actualMg), profile),
      isActive: view.active?.chemicalId === component.chemicalId,
      isSuggested: view.suggested?.chemicalId === component.chemicalId,
      isSelectable: !isFinishedState(component.state),
    };
  });

  return {
    rows,
    weighedCount: rows.filter((row) => isFinishedState(row.state)).length,
    totalCount: rows.length,
    batchId: view.session.batchId,
  };
}

/* ── The live readout ────────────────────────────────────────────── */

/** The three cells of the readout. */
export interface ReadoutModel {
  /** What is on the scale now, as it is written on screen. */
  readonly nowText: string;
  /** What is still to weigh, as it is written on screen. Never negative. */
  readonly remainingText: string;
  /** The target, as it is written on screen. */
  readonly targetText: string;
  /** The target, as it is written on screen, without its unit. */
  readonly targetValueText: string;
  /** The lowest acceptable weight, as it is written on screen. */
  readonly minText: string;
  /** The highest acceptable weight, as it is written on screen. */
  readonly maxText: string;
  /** How much is still to weigh, in whole milligrams. Zero once the target is passed. */
  readonly remainingMg: number;
  /** The three-state verdict of the reading, or null when there is no reading yet. */
  readonly classification: WeightClassification | null;
  /** Whether the reading has settled. */
  readonly isStable: boolean;
  /** Whether the weight is still moving. */
  readonly isSettling: boolean;
}

/**
 * How much is still to weigh.
 *
 * FR-17 says the value is never negative, and the story's second acceptance criterion says it
 * reads zero once the target is exceeded. So the answer is clamped at zero rather than turned into
 * a negative weight, which a scale cannot show anyway.
 */
export function remainingMg(targetMg: number, netMg: number): number {
  return Math.max(0, targetMg - netMg);
}

/**
 * Builds the readout.
 *
 * With no reading there is nothing to show but the target and the range: the cells say "--"
 * rather than a zero, because a zero would look like a weighing that has been done.
 */
export function readoutModel(
  target: WeighingTarget,
  profile: ScaleProfile,
  reading: ScaleReadingBody | null,
  result: WeightResult | null,
): ReadoutModel {
  const targetText = formatKilograms(target.targetMg, profile);
  const minText = formatKilograms(target.minMg, profile);
  const maxText = formatKilograms(target.maxMg, profile);

  if (reading === null) {
    return {
      nowText: "--",
      remainingText: "--",
      targetText,
      targetValueText: targetText,
      minText,
      maxText,
      remainingMg: 0,
      classification: result?.classification ?? null,
      isStable: false,
      isSettling: true,
    };
  }

  const toGo = remainingMg(target.targetMg, reading.netMg);

  return {
    nowText: formatKilograms(quantityFromMilligrams(reading.netMg), profile),
    remainingText: formatKilograms(quantityFromMilligrams(toGo), profile),
    targetText,
    targetValueText: targetText,
    minText,
    maxText,
    remainingMg: toGo,
    classification: result?.classification ?? null,
    isStable: reading.isStable,
    isSettling: !reading.isStable,
  };
}

/* ── The band bar ────────────────────────────────────────────────── */

/** The geometry of the band bar, as percentages of the bar's width. */
export interface BarModel {
  /** How far the fill has run, as a percentage of the bar. Never below zero, never above 100. */
  readonly fillPercent: number;
  /** Where the acceptable band starts, as a percentage of the bar. */
  readonly bandStartPercent: number;
  /** How wide the acceptable band is, as a percentage of the bar. */
  readonly bandWidthPercent: number;
  /** Where the target sits, as a percentage of the bar. */
  readonly targetPercent: number;
  /** The bar's full-scale value, in whole milligrams. */
  readonly fullScaleMg: number;
  /** The full-scale value as it is written on screen. */
  readonly fullScaleText: string;
  /** The target as it is written on screen. */
  readonly targetText: string;
  /** The lowest acceptable weight as it is written on screen. */
  readonly minText: string;
  /** The highest acceptable weight as it is written on screen. */
  readonly maxText: string;
  /** The tolerance as it is written on screen. */
  readonly toleranceText: string;
  /** The three-state verdict of the reading, or null when there is no reading yet. */
  readonly classification: WeightClassification | null;
}

/**
 * The narrowest the band may be drawn, as a percentage of the bar.
 *
 * A tolerance of half a percent of a 3 kg target is a band a hundredth of the bar's width, which
 * is thinner than a pixel on the terminal. The story's edge case asks for a minimum visible
 * width, so the band is drawn at this width when the real one is narrower.
 *
 * **This is a drawing floor and nothing else.** The caption always states the band's real
 * numbers, so the operator is never told a tolerance that is not the tolerance.
 */
export const MIN_BAND_WIDTH_PERCENT = 2;

/**
 * A weight as a percentage of the bar's full scale.
 *
 * The percentage is clamped to the bar: a weight past the full scale is drawn at the end rather
 * than outside it, and a negative weight is drawn at the start.
 */
export function percentOfFullScale(
  weightMg: number,
  fullScaleMg: number,
): number {
  if (fullScaleMg <= 0) {
    return 0;
  }
  const percent = (weightMg / fullScaleMg) * 100;
  if (percent < 0) {
    return 0;
  }
  return Math.min(100, percent);
}

/**
 * Builds the bar.
 *
 * The bar's full scale is the selected scale's capacity. The mockup used a hand-set number per
 * component, which was prototype data; the capacity is the API's own fact about the scale, and it
 * makes the fill mean something absolute — the weight as a fraction of what the scale can hold.
 *
 * The band is drawn from the target's own acceptable range, which the shared kernel derived from
 * the tolerance. The UI never re-derives a tolerance.
 */
export function barModel(
  target: WeighingTarget,
  profile: ScaleProfile,
  fullScaleMg: number,
  reading: ScaleReadingBody | null,
  result: WeightResult | null,
): BarModel {
  const bandStart = percentOfFullScale(target.minMg, fullScaleMg);
  const bandEnd = percentOfFullScale(target.maxMg, fullScaleMg);
  const realWidth = Math.max(0, bandEnd - bandStart);

  return {
    fillPercent:
      reading === null ? 0 : percentOfFullScale(reading.netMg, fullScaleMg),
    bandStartPercent: bandStart,
    bandWidthPercent: Math.max(MIN_BAND_WIDTH_PERCENT, realWidth),
    targetPercent: percentOfFullScale(target.targetMg, fullScaleMg),
    fullScaleMg,
    fullScaleText: formatKilograms(
      quantityFromMilligrams(fullScaleMg),
      profile,
    ),
    targetText: formatKilograms(target.targetMg, profile),
    minText: formatKilograms(target.minMg, profile),
    maxText: formatKilograms(target.maxMg, profile),
    toleranceText: formatKilograms(target.toleranceMg, profile),
    classification: result?.classification ?? null,
  };
}

/* ── The status line ─────────────────────────────────────────────── */

/**
 * The situation the status line describes.
 *
 * The situations are ordered by how much they matter to the operator, and the order is the
 * order they are decided in: a scale that is not answering makes every other statement about the
 * weight untrue, a component that has just been weighed makes the weight itself irrelevant, and a
 * weight that is still moving makes the verdict premature. So "the scale is unavailable" comes
 * first, "the component is weighed" second, "there is nothing to weigh" third, "the weight is
 * settling" fourth, and the three-state message last.
 */
export type StatusSituation =
  | "SCALE_UNAVAILABLE"
  | "COMPONENT_WEIGHED"
  | "NO_COMPONENT"
  | "SETTLING"
  | "UNDER"
  | "ACCEPTABLE"
  | "OVER";

/** What the status line shows. */
export interface StatusModel {
  /** Which situation the line describes. */
  readonly situation: StatusSituation;
  /** The text of the line, as it is written on screen. */
  readonly text: string;
  /** The advisory hints, as they are written on screen. */
  readonly hints: readonly string[];
  /** The three-state verdict, or null when there is no verdict yet. */
  readonly classification: WeightClassification | null;
  /** Whether the line is announcing something the operator must act on. */
  readonly isAlert: boolean;
}

/**
 * The situation the status line describes.
 *
 * The classification is the API's own verdict when there is one, so the line and the server cannot
 * disagree. A reading with no verdict at all — no reading yet, or a reading the station
 * deliberately left unclassified — leaves the situation at `SETTLING`, because the station has
 * said nothing the screen may repeat.
 */
export function statusSituation(
  classification: WeightClassification | null,
  isStable: boolean,
  hasComponent: boolean,
  isScaleAvailable: boolean,
  hasJustWeighed: boolean,
): StatusSituation {
  if (!isScaleAvailable) {
    return "SCALE_UNAVAILABLE";
  }
  if (hasJustWeighed) {
    return "COMPONENT_WEIGHED";
  }
  if (!hasComponent) {
    return "NO_COMPONENT";
  }
  if (!isStable) {
    return "SETTLING";
  }
  switch (classification) {
    case WeightClassification.UNDER:
      return "UNDER";
    case WeightClassification.OVER:
      return "OVER";
    case WeightClassification.ACCEPTABLE:
      return "ACCEPTABLE";
    default:
      return "SETTLING";
  }
}

/** The hints the line shows, as the situation and the kernel's flags decide them. */
export function statusHints(
  situation: StatusSituation,
  hints: WeightHints | null,
): readonly string[] {
  const shown: string[] = [];

  if (hints?.isApproaching === true && situation === "UNDER") {
    shown.push("APPROACHING");
  }
  if (hints?.isTargetAchieved === true) {
    shown.push("TARGET_ACHIEVED");
  }
  if (situation === "SETTLING") {
    shown.push("SETTLING");
  }

  return shown;
}
