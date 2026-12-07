import { useText } from "../../text/use-text";
import type { SessionComponent } from "../../api/weighing-session";

/**
 * The weighing header: which chemical is being weighed, and on which scale (mockup element E6).
 *
 * **The scale badge is not a control.** FR-14 says the operator may not choose the scale, and the
 * station has no route that would set one, so the badge is a `<span>` and carries no handler: there
 * is nothing to change it with. The scale it names is the one the **rule** selected, and the badge
 * says so in words — "automatic" — so the operator is not left wondering whether they chose it.
 *
 * The badge never depends on colour alone: the word "automatic" is in the text, and the badge
 * carries a shape of its own.
 */
export interface WeighHeaderProps {
  /** The component being weighed, or null when there is none. */
  readonly component: SessionComponent | null;
  /** The scale the rule selected, or null when there is none. */
  readonly scaleName: string | null;
}

/** The header, as the screen shows it. */
export function WeighHeader({ component, scaleName }: WeighHeaderProps) {
  const { t, tf } = useText();

  if (component === null) {
    return (
      <header className="weigh-header" aria-label={t("weigh.header.title")}>
        <p className="weigh-header-empty">{t("weigh.header.noChemical")}</p>
      </header>
    );
  }

  const lot = component.preconditions?.lot.lot ?? component.proposedLot ?? "";
  const container: string | null =
    component.preconditions?.container.containerId ??
    component.preconditions?.container.tag ??
    null;
  const tareMg = component.preconditions?.container.tareMg ?? null;

  const meta: string[] = [component.chemicalId];
  if (lot !== "") {
    meta.push(tf("weigh.header.lot", { lot }));
  }
  if (container !== null && container !== "") {
    meta.push(tf("weigh.header.container", { container }));
  }
  if (tareMg !== null) {
    meta.push(tf("weigh.header.tare", { tare: String(tareMg) }));
  }

  return (
    <header className="weigh-header" aria-label={t("weigh.header.title")}>
      <div className="weigh-header-main">
        <p className="weigh-header-name">{component.name}</p>
        <p className="weigh-header-meta">{meta.join(" · ")}</p>
      </div>
      <div className="weigh-header-scale">
        <span className="weigh-header-scale-label">
          {t("weigh.header.scaleSelected")}
        </span>
        <span className="weigh-header-scale-name">
          {scaleName ?? t("weigh.header.noScale")}
        </span>
        <span className="weigh-header-scale-mode" data-mode="automatic">
          {t("weigh.header.scaleMode")}
        </span>
      </div>
    </header>
  );
}
