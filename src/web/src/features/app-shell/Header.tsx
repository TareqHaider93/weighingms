import type { SignedInOperator } from "../../api/auth";
import type { BatchContext } from "../../session/session-store";
import { useText } from "../../text/use-text";

export interface HeaderProps {
  /** The station's own name, e.g. "Station 01". */
  readonly station: string;
  /** The open batch, or null when no batch is selected. */
  readonly batch: BatchContext | null;
  /** The signed-in operator, or null when nobody is signed in. */
  readonly operator: SignedInOperator | null;
}

/**
 * The header: the brand, the station, the open batch and who is signed in.
 *
 * With no batch open the header shows the station only — the story's own edge case. The batch
 * context comes from the session, so the header never fetches it and never decides what it is.
 *
 * Every word on screen comes from the text table. The separator between the batch fields is a
 * character like any other, so it is in the table too: a language may want a different one.
 */
export function Header({ station, batch, operator }: HeaderProps) {
  const { t, tf } = useText();
  const separator = t("common.separator");

  return (
    <header className="topbar">
      <span className="brandmark">
        <span className="n">{t("common.brand")}</span>
        <span className="s">
          {tf("header.stationLabel", { station: station.toUpperCase() })}
        </span>
      </span>

      {batch === null ? null : (
        <span className="crumb">
          {t("header.batchLabel")} <b>{batch.batchId}</b>
          {batch.orderNumber === undefined ? null : (
            <>
              {separator}
              {t("header.orderLabel")} <b>{batch.orderNumber}</b>
            </>
          )}
          {batch.machine === undefined ? null : (
            <>
              {separator}
              {t("header.machineLabel")} <b>{batch.machine}</b>
            </>
          )}
          {batch.shade === undefined ? null : (
            <>
              {separator}
              {t("header.shadeLabel")} <b>{batch.shade}</b>
            </>
          )}
        </span>
      )}

      <span className="spacer" />

      <span className="op-chip">
        {operator === null ? null : <span className="dot" aria-hidden="true" />}
        {operator === null
          ? t("header.signedOut")
          : tf("header.operatorLabel", { operator: operator.name })}
      </span>
    </header>
  );
}
