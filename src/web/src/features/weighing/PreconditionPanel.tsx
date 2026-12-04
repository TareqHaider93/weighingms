import { useText } from "../../text/use-text";
import type { PreconditionKind, PreconditionModel } from "./precondition-model";

/**
 * The precondition panel: the three checks a weighing cannot start without.
 *
 * **Each row says what is missing.** A row that only said "not confirmed" would leave the operator
 * to work out whether to scan a barcode, find a lot number or look for a container; the row names
 * the thing to do instead.
 *
 * **The state is never colour-only.** Each row carries the state's own **word** and a **glyph**
 * whose shape differs between met and unmet, so the panel can be read in greyscale and by a screen
 * reader — which the unit brief asks for.
 */
export interface PreconditionPanelProps {
  /** The rows, as the model built them. */
  readonly model: PreconditionModel;
  /** Whether a precondition call is in flight. */
  readonly isWorking?: boolean;
  /** The wrong-dyestuff message, when the station refused the identity. */
  readonly mismatch?: string | null;
  /** The code that was scanned, when the station refused the identity. */
  readonly scannedCode?: string | null;
  /** Called when the operator asks to verify the identity. */
  readonly onVerifyIdentity?: (() => void) | undefined;
  /** Called when the operator asks to confirm the lot. */
  readonly onConfirmLot?: (() => void) | undefined;
  /** Called when the operator asks to confirm the container. */
  readonly onConfirmContainer?: (() => void) | undefined;
}

/** The panel, as the screen shows it. */
export function PreconditionPanel({
  model,
  isWorking = false,
  mismatch = null,
  scannedCode = null,
  onVerifyIdentity,
  onConfirmLot,
  onConfirmContainer,
}: PreconditionPanelProps) {
  const { t, tf } = useText();

  return (
    <section
      className="preconditions"
      aria-label={t("preconditions.title")}
      data-ready={model.isReady}
    >
      <h2 className="preconditions-title">{t("preconditions.title")}</h2>

      {mismatch === null ? null : (
        <p className="preconditions-mismatch" role="alert">
          {scannedCode === null
            ? mismatch
            : tf("preconditions.mismatchWithCode", {
                message: mismatch,
                code: scannedCode,
              })}
        </p>
      )}

      <ul className="preconditions-list">
        {model.rows.map((row) => (
          <li
            key={row.kind}
            className="precondition"
            data-kind={row.kind}
            data-met={row.isMet}
          >
            <span
              className="precondition-glyph"
              data-met={row.isMet}
              aria-hidden="true"
            >
              {row.glyph}
            </span>
            <span className="precondition-label">{row.label}</span>
            <span className="precondition-state">{row.state}</span>
            <span className="precondition-missing">
              {row.missing === "" ? null : row.missing}
            </span>
            {row.kind === "identity" &&
            onVerifyIdentity === undefined ? null : (
              <button
                type="button"
                className="key key-ghost precondition-action"
                onClick={() => {
                  if (row.kind === "identity") {
                    onVerifyIdentity?.();
                  } else if (row.kind === "lot") {
                    onConfirmLot?.();
                  } else {
                    onConfirmContainer?.();
                  }
                }}
                disabled={isWorking || row.isMet}
              >
                {actionLabel(row.kind, t)}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The key that acts on a check.
 *
 * The word comes from the table, so a language changes it without touching this module.
 */
function actionLabel(
  kind: PreconditionKind,
  t: (path: string) => string,
): string {
  switch (kind) {
    case "identity":
      return t("preconditions.action.verify");
    case "lot":
      return t("preconditions.action.confirmLot");
    case "container":
      return t("preconditions.action.confirmContainer");
  }
}
