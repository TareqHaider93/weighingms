import { useText } from "../../text/use-text";

export interface ReadoutProps {
  /** The live weight, already formatted, or null when there is no reading at all. */
  readonly live: string | null;
  /** The unit of the live weight. */
  readonly unit?: string;
  /** What is still to weigh, already formatted. */
  readonly remaining?: string | null;
  /** The target weight, already formatted. */
  readonly target?: string | null;
  /**
   * Whether the live value is a live reading.
   *
   * **It is false when the scale is gone.** The number on the screen is then the last reading the
   * station had, and saying so is the difference between a live weight and a stale one. The station's
   * rule — two seconds of silence and the scale counts as unavailable — is the API's; the UI only
   * reports what it was told.
   */
  readonly isLive?: boolean;
  /** The colour zone the reading is in, as the mockup names it. */
  readonly zone?: "under" | "near" | "ok" | "over";
}

/**
 * The weight readout: the three cells of the mockup's E7.
 *
 * **The live value is at least the mockup's size.** The mockup draws the live cell at `52px`; the
 * stylesheet here draws it at the same size, and the test compares the two numbers by reading the
 * mockup's own stylesheet — so if the mockup is ever enlarged, the test says so rather than letting
 * the readout quietly fall behind it.
 *
 * NFR-08 asks for the weight to be readable at 1.5 m, and that is a size question, not a colour one.
 *
 * **The readout says whether it is live.** A cell that shows a number after the scale has gone quiet
 * is showing a stale value, and the label beside it says so.
 */
export function Readout({
  live,
  unit,
  remaining = null,
  target = null,
  isLive = true,
  zone = "under",
}: ReadoutProps) {
  const { t } = useText();
  const none = t("readout.none");

  return (
    <div className="readout">
      <div className="cell cell-live" data-zone={zone}>
        <span className="k">{t("readout.live")}</span>
        <span className="v">
          <span className="readout-value">{live ?? none}</span>{" "}
          {unit === undefined ? null : <span className="u">{unit}</span>}
        </span>
        <span className="readout-state">
          {isLive ? t("readout.liveLabel") : t("readout.notLiveLabel")}
        </span>
      </div>
      <div className="cell">
        <span className="k">{t("readout.remaining")}</span>
        <span className="v">
          <span className="readout-value">{remaining ?? none}</span>{" "}
          {unit === undefined ? null : <span className="u">{unit}</span>}
        </span>
      </div>
      <div className="cell">
        <span className="k">{t("readout.target")}</span>
        <span className="v">
          <span className="readout-value">{target ?? none}</span>{" "}
          {unit === undefined ? null : <span className="u">{unit}</span>}
        </span>
      </div>
    </div>
  );
}
