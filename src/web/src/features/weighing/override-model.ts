import { ApiError } from "../../api/api-client";
import type { TextReader } from "../../text/use-text";

/**
 * The supervisor override form's logic: whether the form may be sent, and what the PIN's lifetime
 * is.
 *
 * **The form says what is missing rather than letting the station refuse it.** The submit key
 * stays disabled until the badge, the PIN and a non-blank reason are all there, so the operator is
 * told what to fill in rather than pressing a key that fails.
 *
 * **The PIN is the supervisor's own secret and the form treats it that way.** It is held in the
 * form's own state while the form is open, it is sent once in the override request body, and it is
 * **cleared as soon as the attempt finishes** — success or failure. It is never written to the
 * session store, never logged, never put in an error message and never sent anywhere but the
 * override route. The station guarantees it never reaches an audit detail; the UI guarantees it
 * never reaches anything else.
 */

/** The fields of the override form. */
export const OVERRIDE_FIELDS = ["badge", "pin", "reason"] as const;

/** Which field it is. */
export type OverrideField = (typeof OVERRIDE_FIELDS)[number];

/** Whether a value names one of the fields. */
export function isOverrideField(value: unknown): value is OverrideField {
  return (
    typeof value === "string" &&
    (OVERRIDE_FIELDS as readonly string[]).includes(value)
  );
}

/** What the operator has typed into the form. */
export interface OverrideDraft {
  /** The supervisor's badge id. */
  readonly badgeId: string;
  /** The supervisor's PIN. */
  readonly pin: string;
  /** Why the weighing is being accepted. */
  readonly reason: string;
}

/** The form, as the screen shows it. */
export interface OverrideModel {
  /** Whether the form may be sent. */
  readonly canSubmit: boolean;
  /** The fields that are still missing, in the order they appear. */
  readonly missing: readonly OverrideField[];
  /** The names of the missing fields, as the operator reads them. */
  readonly missingLabels: readonly string[];
}

/** The draft as the form starts: empty. */
export function emptyOverrideDraft(): OverrideDraft {
  return { badgeId: "", pin: "", reason: "" };
}

/**
 * Whether a draft may be sent.
 *
 * **A blank reason is not a reason.** Whitespace is not a reason either: the reason is the
 * accountability, and an empty one defeats the purpose of the whole flow. The station refuses it
 * with `OVERRIDE_REASON_MISSING`, and the form refuses it first.
 */
export function overrideFormState(
  draft: OverrideDraft,
  text: TextReader,
): OverrideModel {
  const missing: OverrideField[] = [];

  if (draft.badgeId.trim() === "") {
    missing.push("badge");
  }
  if (draft.pin.trim() === "") {
    missing.push("pin");
  }
  if (draft.reason.trim() === "") {
    missing.push("reason");
  }

  return {
    canSubmit: missing.length === 0,
    missing,
    missingLabels: missing.map((field) => labelOf(field, text)),
  };
}

/** The name of a field, as the operator reads it. */
export function labelOf(field: OverrideField, text: TextReader): string {
  switch (field) {
    case "badge":
      return text.t("override.badgeLabel");
    case "pin":
      return text.t("override.pinLabel");
    case "reason":
      return text.t("override.reasonLabel");
  }
}

/**
 * The API's own code for a badge or PIN that is not right.
 *
 * The station refuses an operator's PIN with the same answer it gives any other bad badge, so the
 * UI cannot tell the two apart — and does not try to: it says the credentials were refused.
 */
export const INVALID_CREDENTIALS_CODE = "INVALID_CREDENTIALS";

/** The API's own code for a blank reason. */
export const OVERRIDE_REASON_MISSING_CODE = "OVERRIDE_REASON_MISSING";

/**
 * Whether an error is a refusal of the supervisor's credentials.
 *
 * The credentials themselves are **never** put in the message: the error's `code` says what
 * happened, and the table says what the operator reads.
 */
export function isCredentialsRefused(error: unknown): boolean {
  return (
    error instanceof ApiError && error.code === INVALID_CREDENTIALS_CODE
  );
}

/**
 * Whether an error is the station refusing the reason.
 */
export function isReasonRefused(error: unknown): boolean {
  return (
    error instanceof ApiError && error.code === OVERRIDE_REASON_MISSING_CODE
  );
}

/**
 * The request the form sends.
 *
 * The PIN is passed straight through and **is not trimmed**: a PIN is the supervisor's own secret
 * and the station is the judge of it, so the UI changes nothing about it.
 */
export function overrideRequest(
  draft: OverrideDraft,
  netMg: number,
): {
  readonly badgeId: string;
  readonly pin: string;
  readonly reason: string;
  readonly netMg: number;
} {
  return {
    badgeId: draft.badgeId.trim(),
    pin: draft.pin,
    reason: draft.reason.trim(),
    netMg,
  };
}
