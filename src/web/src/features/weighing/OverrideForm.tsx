import { useText } from "../../text/use-text";
import type { OverrideDraft, OverrideModel } from "./override-model";

/**
 * The supervisor override form: the badge, the PIN and the reason.
 *
 * **The form says what is missing.** The submit key stays disabled until the badge, the PIN and a
 * non-blank reason are all there, so the operator is told what to fill in rather than pressing a
 * key that the station will refuse.
 *
 * **The PIN is the supervisor's own secret, and the form treats it that way.** It is typed into a
 * password field, it is held in the form's own state while the form is open, and **it is cleared as
 * soon as the attempt finishes** — success or failure. It is never put in an error message, never
 * logged and never sent anywhere but the override route. The station guarantees it never reaches an
 * audit detail; this form guarantees it never reaches anything else.
 *
 * The station decides the authorisation (FR-26): the form sends the credentials and reports what
 * came back.
 */
export interface OverrideFormProps {
  /** The form's contents. */
  readonly draft: OverrideDraft;
  /** Whether the form may be sent, and what is missing. */
  readonly model: OverrideModel;
  /** Whether the attempt is in flight. */
  readonly isWorking?: boolean;
  /** Puts a value into the form. */
  readonly onChange: (draft: OverrideDraft) => void;
  /** Called when the operator submits the form. */
  readonly onSubmit: () => void;
  /** Called when the operator goes back. */
  readonly onCancel: () => void;
}

/** The form, as the screen shows it. */
export function OverrideForm({
  draft,
  model,
  isWorking = false,
  onChange,
  onSubmit,
  onCancel,
}: OverrideFormProps) {
  const { t, tf } = useText();

  /**
   * The field ids, so each label names one field and nothing else.
   *
   * **The labels are bound by `htmlFor` rather than by wrapping.** A label that wraps its field
   * takes *everything* inside it as the field's accessible name — so the reason field, whose label
   * is followed by a hint, would be announced as "Reason, the reason is recorded with the
   * weighing". The hint is advice about the field, not part of its name, so it is bound to the
   * field by `aria-describedby` instead.
   */
  return (
    <form
      className="override-form"
      aria-label={t("override.title")}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h2 className="override-title">{t("override.title")}</h2>

      <div className="field">
        <label className="field-label" htmlFor="override-badge">
          {t("override.badgeLabel")}
        </label>
        <input
          id="override-badge"
          className="field-input"
          type="text"
          autoComplete="off"
          value={draft.badgeId}
          onChange={(event) => {
            onChange({ ...draft, badgeId: event.target.value });
          }}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="override-pin">
          {t("override.pinLabel")}
        </label>
        <input
          id="override-pin"
          className="field-input"
          type="password"
          autoComplete="off"
          value={draft.pin}
          onChange={(event) => {
            onChange({ ...draft, pin: event.target.value });
          }}
        />
      </div>

      <div className="field">
        <label className="field-label" htmlFor="override-reason">
          {t("override.reasonLabel")}
        </label>
        <input
          id="override-reason"
          className="field-input"
          type="text"
          autoComplete="off"
          value={draft.reason}
          aria-describedby="override-reason-hint"
          onChange={(event) => {
            onChange({ ...draft, reason: event.target.value });
          }}
        />
        <span className="field-hint" id="override-reason-hint">
          {t("override.reasonHint")}
        </span>
      </div>

      {model.missingLabels.length === 0 ? null : (
        <p className="override-missing" role="status">
          {tf("override.missing", {
            fields: model.missingLabels.join(", "),
          })}
        </p>
      )}

      <div className="override-actions">
        <button
          type="submit"
          className="key key-primary"
          disabled={!model.canSubmit || isWorking}
        >
          {isWorking ? t("override.working") : t("override.submit")}
        </button>
        <button
          type="button"
          className="key key-ghost"
          onClick={() => {
            onCancel();
          }}
          disabled={isWorking}
        >
          {t("override.cancel")}
        </button>
      </div>
    </form>
  );
}
