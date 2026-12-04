import {
  WeightClassification,
  acceptableRange,
  quantityFromMilligrams,
  type ScaleProfile,
  type Surplus,
  type WeightHints,
} from "@weighingms/shared";

import type { WeightJudgement } from "./weighing-session-gate";
import type { SessionComponent } from "./weighing-session";

/**
 * The overshoot of a live reading.
 *
 * An overshoot is a fact about **a reading**, not a state of the session. The operator can remove
 * material and bring the weight back into range, so a recorded overshoot would be a fact that can
 * stop being true. Everything here is therefore **derived**: it is recomputed from the reading
 * every time it is asked for, and it is never stored.
 *
 * The surplus is the **shared kernel's** own `Surplus`. This module never computes an amount or a
 * percentage itself, so the API and the browser can never disagree about how much was poured past
 * the target (FR-12).
 */

/** The state of a reading against the active component's target. */
export interface OvershootState {
  /** Whether the reading is above the upper edge of the acceptable band. */
  readonly isOvershooting: boolean;
  /** The reading's classification. Null when there was nothing to judge. */
  readonly classification: WeightClassification | null;
  /**
   * The surplus: how much was poured past the target.
   *
   * Present exactly when the reading is `OVER`. It is **absent** for `UNDER` and `ACCEPTABLE`,
   * rather than zero: "there is no surplus" and "the surplus is nothing" are different statements,
   * and only the first is true.
   */
  readonly surplus: Surplus | null;
  /** The advisory hints. Null when there was nothing to judge. */
  readonly hints: WeightHints | null;
  /** The target the surplus is a percentage of, in whole milligrams. Null when there is no component. */
  readonly targetMg: number | null;
  /** The reading the state was computed from, in whole milligrams. Null when there was no reading. */
  readonly netMg: number | null;
  /** The message the operator reads. Empty when the reading is not over the band. */
  readonly message: string;
}

/** The surplus report for the active component. */
export interface SurplusReport {
  /** The state of the reading against the active component. */
  readonly state: OvershootState;
  /** The active component's target, in whole milligrams. Null when there is no component. */
  readonly targetMg: number | null;
  /** The active component's tolerance, in whole milligrams. Null when there is no component. */
  readonly toleranceMg: number | null;
  /** The lower edge of the acceptable band, inclusive. Null when there is no component. */
  readonly minMg: number | null;
  /** The upper edge of the acceptable band, inclusive. Null when there is no component. */
  readonly maxMg: number | null;
  /** The scale the rule selects for the active component. */
  readonly scaleId: string | null;
  /** The scale's name, for the operator's display. */
  readonly scaleName: string | null;
}

/** What the report needs to know. */
export interface OvershootFacts {
  /** The component the operator is working on, or null when there is none. */
  readonly component: SessionComponent | null;
  /** The scale the rule selects for the component, when one was selected. */
  readonly scale: ScaleProfile | null;
  /**
   * The reading the caller submitted, in whole milligrams.
   *
   * This is the reading that is judged. The scale's own held reading is never substituted for it.
   */
  readonly netMg: number | null;
  /**
   * The result of judging the reading, when there was a reading to judge.
   *
   * The judgement is the shared one — the same function the confirmation gate uses — so the gate
   * and this report cannot disagree about a reading.
   */
  readonly result: WeightJudgement | null;
}

/**
 * The message the operator reads when the reading is over the band.
 *
 * The message says what happened and what can be done about it. It names the three things an
 * overshoot offers — Re-tare, Quit and Supervisor override — because those are the actions the
 * story names; the actions themselves belong to the bolts that own them.
 */
function overshootMessage(surplus: Surplus): string {
  const amount = (surplus.amountMg / 1000).toFixed(1);
  const percent = surplus.percentOfTarget.toFixed(2);
  return (
    `Over target by ${amount} g (+${percent}%). ` +
    "Remove material to bring the weight back into range, quit the component, " +
    "or ask a supervisor to override."
  );
}

/**
 * The state of a reading against the active component.
 *
 * The state is derived from the judgement the caller supplies, so the surplus and the
 * classification always come from the same reading.
 */
export function evaluateOvershoot(facts: OvershootFacts): OvershootState {
  const result = facts.result;

  if (result === null) {
    return {
      isOvershooting: false,
      classification: null,
      surplus: null,
      hints: null,
      targetMg: facts.component?.targetMg ?? null,
      netMg: facts.netMg,
      message: "",
    };
  }

  const isOvershooting = result.classification === WeightClassification.OVER;
  const surplus = isOvershooting ? result.surplus : null;

  return {
    isOvershooting,
    classification: result.classification,
    surplus,
    hints: result.hints,
    targetMg: facts.component?.targetMg ?? null,
    netMg: facts.netMg,
    message: surplus === null ? "" : overshootMessage(surplus),
  };
}

/**
 * The surplus report for the active component.
 *
 * The band is derived by the shared kernel's `acceptableRange`, so the browser draws the same band
 * the server judged against — inclusive at both edges, with the lower bound clamped at zero.
 */
export function evaluateSurplusReport(facts: OvershootFacts): SurplusReport {
  const component = facts.component;
  const band =
    component === null
      ? null
      : acceptableRange(
          quantityFromMilligrams(component.targetMg),
          quantityFromMilligrams(component.toleranceMg),
        );

  return {
    state: evaluateOvershoot(facts),
    targetMg: component?.targetMg ?? null,
    toleranceMg: component?.toleranceMg ?? null,
    minMg: band?.minMg ?? null,
    maxMg: band?.maxMg ?? null,
    scaleId: facts.scale?.id ?? null,
    scaleName: facts.scale?.name ?? null,
  };
}
