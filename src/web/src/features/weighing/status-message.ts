import { WeightClassification } from "@weighingms/shared";

import type { TextReader } from "../../text/use-text";
import {
  statusHints,
  statusSituation,
  type StatusModel,
  type StatusSituation,
} from "./readout-model";

/**
 * The status line's sentence, put together from the text table.
 *
 * The wording is a **presentation** of the situation, so it lives here rather than in the model:
 * the model decides *what* the situation is and the table decides *how it is said*. A language
 * therefore changes every sentence on the line without touching the logic.
 */
export interface StatusMessageInput {
  /** The three-state verdict of the reading, or null when there is no verdict yet. */
  readonly classification: WeightClassification | null;
  /** The advisory flags the kernel gave. */
  readonly hints: {
    readonly isTargetAchieved: boolean;
    readonly isApproaching: boolean;
  } | null;
  /** Whether the reading has settled. */
  readonly isStable: boolean;
  /** Whether there is a component to weigh. */
  readonly hasComponent: boolean;
  /**
   * Whether the component that was just weighed has been confirmed.
   *
   * **The finished component and the next one are different facts.** The line says the component
   * is weighed, so the operator knows the confirmation landed, and the panel moves on to the next
   * one.
   */
  readonly hasJustWeighed: boolean;
  /** Whether the scale is still answering. */
  readonly isScaleAvailable: boolean;
  /** How much is still to weigh, as it is written on screen. */
  readonly remainingText: string;
  /** The surplus, as it is written on screen. */
  readonly surplusText: string | null;
}

/**
 * Builds the status line.
 *
 * The situation is decided first and the sentence follows from it, so the sentence can never
 * describe a situation the line is not in. The surplus is only ever named when the verdict is
 * OVER: a reading that is under has no surplus, and saying so would be inventing a number.
 */
export function statusModel(
  input: StatusMessageInput,
  text: TextReader,
): StatusModel {
  const situation = statusSituation(
    input.classification,
    input.isStable,
    input.hasComponent,
    input.isScaleAvailable,
    input.hasJustWeighed,
  );

  return {
    situation,
    text: sentenceFor(situation, input, text),
    hints: statusHints(situation, input.hints),
    classification: input.classification,
    isAlert: situation === "OVER" || situation === "SCALE_UNAVAILABLE",
  };
}

/**
 * The sentence for a situation.
 *
 * Every situation has a case, and the switch is exhaustive over the closed `StatusSituation`
 * union — so a situation added later will not compile until it has a sentence of its own.
 */
function sentenceFor(
  situation: StatusSituation,
  input: StatusMessageInput,
  text: TextReader,
): string {
  switch (situation) {
    case "SCALE_UNAVAILABLE":
      return text.t("status.situations.SCALE_UNAVAILABLE");
    case "COMPONENT_WEIGHED":
      return text.t("status.situations.COMPONENT_WEIGHED");
    case "NO_COMPONENT":
      return text.t("status.situations.NO_COMPONENT");
    case "SETTLING":
      return text.t("status.situations.SETTLING");
    case "UNDER":
      return text.tf("status.messages.UNDER", {
        remaining: input.remainingText,
      });
    case "ACCEPTABLE":
      return text.t("status.messages.ACCEPTABLE");
    case "OVER":
      return text.tf("status.messages.OVER", {
        surplus: input.surplusText ?? "",
      });
  }
}
