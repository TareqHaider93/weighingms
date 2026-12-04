import { useText } from "../../text/use-text";
import type { ActionModel } from "./action-model";

/**
 * The action keys: OK, Re-tare, Quit and Supervisor override (mockup element E11).
 *
 * **The OK key is disabled until the station would accept the confirmation.** Its state comes from
 * the action model, which combines the server's gate verdict with the live reading's
 * classification — the UI does not hold a rule of its own about when a weighing may be confirmed.
 *
 * **The reason the key is disabled is shown.** A key that is greyed out with no explanation leaves
 * the operator guessing, so every reason is listed under the keys: the ones the station named, plus
 * the reading's own verdict.
 *
 * The **function-key labels** F1, F2 and F4 are the mockup's own. They are on the keys so the
 * operator can find them by the label the terminal's hardware keys carry.
 */
export interface ActionKeysProps {
  /** The keys' states, as the model decided them. */
  readonly model: ActionModel;
  /** Which action is in flight, so only that key shows as working. */
  readonly workingAction?: string | null;
  /** Called when the operator presses OK. */
  readonly onConfirm?: (() => void) | undefined;
  /** Called when the operator presses Re-tare. */
  readonly onRetare?: (() => void) | undefined;
  /** Called when the operator presses Quit. */
  readonly onQuit?: (() => void) | undefined;
  /** Called when the operator presses Supervisor override. */
  readonly onOverride?: (() => void) | undefined;
}

/** The keys, as the screen shows them. */
export function ActionKeys({
  model,
  workingAction = null,
  onConfirm,
  onRetare,
  onQuit,
  onOverride,
}: ActionKeysProps) {
  const { t } = useText();

  return (
    <section className="actions" aria-label={t("actions.title")}>
      <div className="action-keys">
        <button
          type="button"
          className="key key-primary action-key action-ok"
          onClick={() => {
            onConfirm?.();
          }}
          disabled={!model.canConfirm || workingAction !== null}
        >
          <span className="key-fn" aria-hidden="true">
            {t("actions.fnF1")}
          </span>
          <span className="key-label">{t("actions.ok")}</span>
        </button>

        <button
          type="button"
          className="key key-ghost action-key action-retare"
          onClick={() => {
            onRetare?.();
          }}
          disabled={!model.canRetare || workingAction !== null}
        >
          <span className="key-fn" aria-hidden="true">
            {t("actions.fnF2")}
          </span>
          <span className="key-label">{t("actions.retare")}</span>
        </button>

        <button
          type="button"
          className="key key-ghost action-key action-quit"
          onClick={() => {
            onQuit?.();
          }}
          disabled={!model.canQuit || workingAction !== null}
        >
          <span className="key-fn" aria-hidden="true">
            {t("actions.fnF4")}
          </span>
          <span className="key-label">{t("actions.quit")}</span>
        </button>

        <button
          type="button"
          className="key key-ghost action-key action-override"
          onClick={() => {
            onOverride?.();
          }}
          disabled={!model.canOverride || workingAction !== null}
        >
          <span className="key-label">{t("actions.override")}</span>
        </button>
      </div>

      {model.disabledReasons.length === 0 ? null : (
        <p className="actions-disabled" role="status">
          {model.disabledReasons.map((reason, index) => (
            <span key={`${index}-${reason}`} className="actions-reason">
              {reason}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
