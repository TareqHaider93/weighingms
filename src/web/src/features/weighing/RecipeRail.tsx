import { useText } from "../../text/use-text";
import type { RailModel, RailRow } from "./readout-model";

export interface RecipeRailProps {
  /** The rail as the screen shows it. */
  readonly model: RailModel;
  /**
   * Called when the operator chooses a row.
   *
   * The rail does not select a component itself: the selection is the station's rule, and the
   * screen that owns the session makes the call. The callback is how that screen says "this row".
   */
  readonly onSelect: ((chemicalId: string) => void) | undefined;
}

/**
 * The recipe rail (mockup elements E4 and E5): what must be weighed for this batch, in order.
 *
 * The head carries the batch and the count — "n of N components weighed" — so the operator always
 * knows how far the batch has got. Each row carries the component's name, its code, the scale it
 * is weighed on, its target and its state.
 *
 * **The states are told apart three ways**, so the rail is readable in greyscale: a word, a glyph
 * and a shape. A finished row is dimmed and struck through its target, the active row is raised
 * and marked with a left bar, and a pending row is flat. Colour is never the only cue.
 *
 * The row is a real button, so it is reachable with the keyboard. A row that is finished cannot be
 * chosen — the station refuses it — so the button is disabled rather than pretending to work.
 */
export function RecipeRail({ model, onSelect }: RecipeRailProps) {
  const { t, tf } = useText();

  return (
    <aside className="rail" aria-label={t("rail.label")}>
      <div className="rail-head">
        <span className="t">{t("rail.title")}</span>
        <span className="v">{model.batchId}</span>
        <span className="m">
          {tf("rail.progress", {
            done: String(model.weighedCount),
            total: String(model.totalCount),
          })}
        </span>
      </div>

      <ul className="comps">
        {model.rows.map((row) => (
          <li key={row.chemicalId}>
            <RecipeRow row={row} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    </aside>
  );
}

interface RecipeRowProps {
  readonly row: RailRow;
  readonly onSelect: ((chemicalId: string) => void) | undefined;
}

/** One component's row. */
function RecipeRow({ row, onSelect }: RecipeRowProps) {
  const { t, tf } = useText();
  const stateWord = t(`rail.states.${row.state}`);
  const marker = t(`rail.markers.${row.state}`);
  const glyph = t(`rail.glyphs.${row.state}`);

  return (
    <button
      type="button"
      className="comp"
      data-state={row.state.toLowerCase()}
      data-active={row.isActive ? "true" : "false"}
      data-suggested={row.isSuggested ? "true" : "false"}
      disabled={!row.isSelectable}
      aria-disabled={row.isSelectable ? undefined : "true"}
      aria-label={tf("rail.rowLabel", {
        name: row.name,
        code: row.code,
        target: row.targetText,
        scale: row.scaleName,
        state: stateWord,
      })}
      onClick={() => {
        onSelect?.(row.chemicalId);
      }}
    >
      <span
        className="comp-kind"
        data-kind={row.kind === "AUXILIARY" ? "auxiliary" : "dye"}
        aria-hidden="true"
      />

      <span className="comp-body">
        <span className="nm">{row.name}</span>
        <span className="sub">
          {row.code} {t("common.separator")}{" "}
          {tf("rail.scaleLabel", { scale: row.scaleName })}
        </span>
      </span>

      <span className="comp-qty">
        <span className="qty">{row.targetText}</span>
        <span className="st">
          <span aria-hidden="true">{glyph} </span>
          {marker}
        </span>
        {row.actualText === null ? null : (
          <span className="act">
            {t("rail.actualLabel")} {row.actualText}
          </span>
        )}
        {row.isSuggested ? (
          <span className="next">{t("rail.suggested")}</span>
        ) : null}
      </span>
    </button>
  );
}
