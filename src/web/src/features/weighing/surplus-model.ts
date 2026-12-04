import {
  WeightClassification,
  formatKilograms,
  quantityFromMilligrams,
  type ScaleProfile,
} from "@weighingms/shared";

import type { SurplusReport } from "../../api/weighing-session-overshoot";
import type { TextReader } from "../../text/use-text";

/**
 * The surplus panel's logic: what the panel shows when a weighing is over its target.
 *
 * **The panel shows the surplus and nothing else.** The mockup carried a table of recalculated
 * targets — what the other components of the recipe would become once this one was over — and that
 * table is not adopted (D-13). The station has no route that changes a component's target, and a
 * panel that showed a recalculated target would be showing a number the station has never agreed
 * to.
 *
 * **The amount and the percent are the kernel's own.** They come from the surplus the API computed
 * with the shared kernel's `computeSurplus`, so the panel and the confirmation gate can never
 * disagree about how much was poured past the target. The UI formats the amount; it never computes
 * one.
 */

/** What the surplus panel shows. */
export interface SurplusModel {
  /** Whether the panel is shown at all. */
  readonly isVisible: boolean;
  /** The surplus, as it is written on screen. */
  readonly amountText: string;
  /** The surplus as a percentage of the target, as it is written on screen. */
  readonly percentText: string;
  /** The reading the surplus was computed from, in whole milligrams. */
  readonly netMg: number | null;
}

/**
 * Builds the surplus panel.
 *
 * **The panel appears only for an `OVER` reading.** A reading that is under has no surplus, and
 * "there is no surplus" and "the surplus is nothing" are different statements — so the panel is
 * absent rather than showing a zero.
 */
export function surplusModel(
  report: SurplusReport | null,
  scale: ScaleProfile | null,
  text: TextReader,
): SurplusModel {
  const state = report?.state ?? null;
  const surplus = state?.surplus ?? null;
  const isOver =
    state?.classification === WeightClassification.OVER &&
    state.isOvershooting &&
    surplus !== null;

  if (!isOver || surplus === null) {
    return {
      isVisible: false,
      amountText: text.t("surplus.none"),
      percentText: "",
      netMg: state?.netMg ?? null,
    };
  }

  return {
    isVisible: true,
    // The amount is labelled either way: the panel says what the number is, so an operator
    // reading the screen knows the number is the surplus and not the weight on the scale.
    amountText:
      scale === null
        ? text.tf("surplus.amountRaw", { amount: String(surplus.amountMg) })
        : text.tf("surplus.amount", {
            amount: formatKilograms(
              quantityFromMilligrams(surplus.amountMg),
              scale,
            ),
          }),
    percentText: text.tf("surplus.percent", {
      percent: surplus.percentOfTarget.toFixed(2),
    }),
    netMg: state.netMg,
  };
}
