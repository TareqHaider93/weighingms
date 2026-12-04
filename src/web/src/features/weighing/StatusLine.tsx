import { WeightClassification } from "@weighingms/shared";

import { useText } from "../../text/use-text";
import { zoneOf } from "./WeighingReadout";
import type { StatusModel } from "./readout-model";

export interface StatusLineProps {
  /** The status line as the screen shows it. */
  readonly model: StatusModel;
}

/**
 * The status line (mockup element E9): one sentence about what the reading means, and what the
 * operator should do about it.
 *
 * **The state is carried by a word, a glyph and a border** — never by colour alone. The three
 * three-state messages each get their own glyph (a downward triangle, a disc, an upward
 * triangle), and the line's border is dashed, solid or doubled to match, so the three stay apart
 * in greyscale.
 *
 * The line is a live region: the operator's eyes are on the scale, not on the screen, so the
 * sentence that changes must be announced rather than merely redrawn.
 */
export function StatusLine({ model }: StatusLineProps) {
  const { t } = useText();
  const glyph = glyphFor(model, t);

  return (
    <div
      className="status-line"
      data-zone={zoneOf(model.classification)}
      data-situation={model.situation}
      role="status"
      aria-live="polite"
      aria-label={t("status.label")}
    >
      <span className="status-glyph" aria-hidden="true">
        {glyph}
      </span>
      <span className="status-text">{model.text}</span>

      {model.hints.length === 0 ? null : (
        <span className="status-hints">
          {model.hints.map((hint) => (
            <span className="hint" key={hint}>
              {t(`status.hints.${hint}`)}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

/**
 * The glyph that goes with the line.
 *
 * The three three-state verdicts each have one, and it comes from the text table so a language
 * may write a different one. The other situations have none, because they are not a weighing
 * verdict and must not be mistaken for one.
 */
function glyphFor(model: StatusModel, t: (path: string) => string): string {
  switch (model.classification) {
    case WeightClassification.UNDER:
      return t("status.glyphs.UNDER");
    case WeightClassification.ACCEPTABLE:
      return t("status.glyphs.ACCEPTABLE");
    case WeightClassification.OVER:
      return t("status.glyphs.OVER");
    default:
      return "";
  }
}
