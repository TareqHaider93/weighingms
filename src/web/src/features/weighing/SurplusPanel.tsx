import { useText } from "../../text/use-text";
import type { SurplusModel } from "./surplus-model";

/**
 * The surplus panel: how much was poured past the target (mockup element E10).
 *
 * **The panel shows the surplus and nothing else.** The mockup carried a table of recalculated
 * targets — what the other components of the recipe would become — and that table is not adopted
 * (D-13). The station has no route that changes a component's target, so a panel that showed one
 * would be showing a number the station has never agreed to.
 *
 * **The panel is not rendered at all when there is no surplus.** A reading that is under has no
 * surplus, and "there is no surplus" and "the surplus is nothing" are different statements.
 */
export interface SurplusPanelProps {
  /** The panel's contents, as the model built them. */
  readonly model: SurplusModel;
}

/** The panel, as the screen shows it. */
export function SurplusPanel({ model }: SurplusPanelProps) {
  const { t } = useText();

  if (!model.isVisible) {
    return null;
  }

  return (
    <section className="surplus" aria-label={t("surplus.title")}>
      <h2 className="surplus-title">{t("surplus.title")}</h2>
      <p className="surplus-amount">{model.amountText}</p>
      <p className="surplus-percent">{model.percentText}</p>
    </section>
  );
}
