import { useText } from "../../text/use-text";
import { reasonText } from "./action-model";

/**
 * The panel that shows why the station refused a confirmation.
 *
 * **This is the operator-safety-critical surface of the screen.** A confirmation that the station
 * refused must never look like a confirmation that succeeded: the operator would carry on with a
 * weighing that was never recorded.
 *
 * **Every reason the station gave is shown, one per line.** The station names every condition that
 * is missing rather than only the first one, and the panel keeps them all: an operator who fixes
 * one condition and presses OK again should find the next one already on screen, not discover it by
 * pressing again. A refusal that showed only the first reason would send the operator round the loop
 * once per missing scan.
 *
 * **The reasons are the station's own.** The codes are the API's vocabulary and the table turns each
 * of them into the word the operator reads; a reason the table does not know by name is shown as the
 * station wrote it, because a refusal that names a condition this build cannot word must still be
 * visible.
 *
 * The panel is an `alert`, so a screen reader says it as soon as it appears.
 */
export interface ConfirmRefusalPanelProps {
  /** Whether the panel is showing. */
  readonly isVisible: boolean;
  /** The station's reason codes, in the station's order. */
  readonly reasons: readonly string[];
  /** The station's own sentence, when it gave one. */
  readonly message?: string | null;
}

/** The refusal, as the screen shows it. */
export function ConfirmRefusalPanel({
  isVisible,
  reasons,
  message = null,
}: ConfirmRefusalPanelProps) {
  const text = useText();

  if (!isVisible) {
    return null;
  }

  return (
    <section className="confirm-refusal" role="alert">
      <h2 className="confirm-refusal-title">
        {text.t("errors.confirmationBlocked")}
      </h2>

      {message === null ? null : (
        <p className="confirm-refusal-message">{message}</p>
      )}

      {reasons.length === 0 ? null : (
        <ul className="confirm-refusal-list">
          {reasons.map((reason, index) => (
            <li key={`${index}-${reason}`} className="confirm-refusal-reason">
              {reasonText(reason, text)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
