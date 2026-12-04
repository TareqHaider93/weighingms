import { useText } from "../../text/use-text";

/**
 * The in-app confirmation for Quit.
 *
 * **Quitting abandons the attempt**, so it is confirmed before it happens — and the confirmation
 * is the station's own panel, not the browser's `confirm()`. A browser dialog is outside the
 * station's styling, cannot be translated with the rest of the screen, and does not carry the
 * touch targets the terminal's keys use.
 */
export interface QuitConfirmProps {
  /** Whether the confirmation is showing. */
  readonly isOpen: boolean;
  /** Called when the operator confirms the quit. */
  readonly onConfirm: () => void;
  /** Called when the operator goes back. */
  readonly onCancel: () => void;
}

/** The confirmation, as the screen shows it. */
export function QuitConfirm({ isOpen, onConfirm, onCancel }: QuitConfirmProps) {
  const { t } = useText();

  if (!isOpen) {
    return null;
  }

  return (
    <div className="quit-confirm" role="dialog" aria-label={t("quit.title")}>
      <p className="quit-confirm-body">{t("quit.body")}</p>
      <div className="quit-confirm-actions">
        <button
          type="button"
          className="key key-primary"
          onClick={() => {
            onConfirm();
          }}
        >
          {t("quit.confirm")}
        </button>
        <button
          type="button"
          className="key key-ghost"
          onClick={() => {
            onCancel();
          }}
        >
          {t("quit.cancel")}
        </button>
      </div>
    </div>
  );
}
