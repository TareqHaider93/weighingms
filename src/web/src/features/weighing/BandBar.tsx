import { useText } from "../../text/use-text";
import { zoneOf } from "./WeighingReadout";
import type { BarModel } from "./readout-model";

export interface BandBarProps {
  /** The bar as the screen shows it. */
  readonly model: BarModel;
}

/**
 * The band bar (mockup element E8): how far the weighing has come, with the acceptable band and
 * the target marked on it.
 *
 * The bar carries three marks, and they are told apart by shape as well as by position:
 *
 * - the **fill**, which grows from the left as the weight goes on the scale,
 * - the **band**, the acceptable range, drawn as a hatched block between its two edges,
 * - the **target**, a vertical line at the target's own position.
 *
 * The band and the target are both always visible, which is the story's third acceptance
 * criterion. A band narrower than a few pixels is drawn at the model's minimum width, and the
 * caption below states the band's real numbers, so the drawing never lies about the tolerance.
 *
 * The bar is a `progressbar` with its value in the accessibility tree, so a screen reader is told
 * how far along the weighing is.
 */
export function BandBar({ model }: BandBarProps) {
  const { t, tf } = useText();
  const zone = zoneOf(model.classification);

  return (
    <div className="bar-block">
      <div
        className="bar"
        data-zone={zone}
        role="progressbar"
        aria-label={t("bar.label")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(model.fillPercent)}
      >
        <div
          className="fill"
          data-zone={zone}
          style={{ width: `${model.fillPercent.toFixed(2)}%` }}
        />
        <div
          className="band"
          data-testid="band"
          style={{
            left: `${model.bandStartPercent.toFixed(2)}%`,
            width: `${model.bandWidthPercent.toFixed(2)}%`,
          }}
        />
        <div
          className="target-line"
          data-testid="target-line"
          style={{ left: `${model.targetPercent.toFixed(2)}%` }}
        />
      </div>

      <div className="bar-caption">
        <span className="cap-left">0</span>
        <span className="cap-mid">
          {tf("bar.tolerance", { tolerance: model.toleranceText })}{" "}
          {t("common.separator")}{" "}
          {tf("bar.range", { min: model.minText, max: model.maxText })}
        </span>
        <span className="cap-right">
          {tf("bar.fullScale", { fullScale: model.fullScaleText })}
        </span>
      </div>

      <span className="sr-only">
        {tf("bar.fillLabel", {
          percent: String(Math.round(model.fillPercent)),
        })}
      </span>
    </div>
  );
}
