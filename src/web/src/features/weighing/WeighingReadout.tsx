import { WeightClassification } from "@weighingms/shared";

import { useText } from "../../text/use-text";
import type { ReadoutModel } from "./readout-model";

export interface WeighingReadoutProps {
  /** The readout as the screen shows it. */
  readonly model: ReadoutModel;
}

/**
 * The live readout (mockup element E7): the three cells the operator reads while pouring.
 *
 * The first cell is the weight on the scale, and it is the biggest thing on the screen: the
 * operator reads it from a step away, so it is the mockup's 52 px.
 *
 * **The zone colours the number** the way the mockup does, and it is never the only cue: the cell
 * carries a `data-zone` attribute that the CSS turns into a border and a glyph, and the status
 * line beside the bar says the same thing in words.
 */
export function WeighingReadout({ model }: WeighingReadoutProps) {
  const { t } = useText();

  return (
    <div
      className="readout"
      role="group"
      aria-label={t("readout.label")}
      data-zone={zoneOf(model.classification)}
    >
      <div className="cell live" data-zone={zoneOf(model.classification)}>
        <span className="k">{t("readout.now")}</span>
        <span className="v">
          {model.nowText} <span className="u">{unitOf(model.nowText)}</span>
        </span>
      </div>

      <div className="cell">
        <span className="k">{t("readout.remaining")}</span>
        <span className="v">
          {model.remainingText}{" "}
          <span className="u">{unitOf(model.remainingText)}</span>
        </span>
      </div>

      <div className="cell">
        <span className="k">{t("readout.target")}</span>
        <span className="v">
          {model.targetValueText}{" "}
          <span className="u">{unitOf(model.targetValueText)}</span>
        </span>
      </div>
    </div>
  );
}

/**
 * The zone a verdict belongs to.
 *
 * The zone is a **presentation** of the three-state verdict: the mockup had four zones (under,
 * near, ok, over) and this UI has three (UNDER, ACCEPTABLE, OVER), because the "near" zone was
 * the prototype's own rule and the "approaching" hint replaced it. The hint is shown as a hint.
 */
export function zoneOf(
  classification: WeightClassification | null,
): "under" | "ok" | "over" | "none" {
  switch (classification) {
    case WeightClassification.UNDER:
      return "under";
    case WeightClassification.ACCEPTABLE:
      return "ok";
    case WeightClassification.OVER:
      return "over";
    default:
      return "none";
  }
}

/**
 * The unit of a written weight.
 *
 * The kernel writes the unit into the text ("0.0940 kg"), so the unit is the part after the
 * space. A value that carries no unit — the "--" of a cell with nothing in it — carries no unit
 * either.
 */
function unitOf(text: string): string {
  const space = text.indexOf(" ");
  return space < 0 ? "" : text.slice(space + 1);
}
