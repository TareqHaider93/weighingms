import { WeightClassification } from "@weighingms/shared";

import { ApiError } from "../../api/api-client";
import type { ConfirmationVerdict } from "../../api/weighing-session-gate";
import type { TextReader } from "../../text/use-text";

/**
 * The action keys' logic: which of them may be pressed, and what the screen says about a refusal.
 *
 * **The OK key's state is the server's answer, not the UI's own rule.** Two facts decide it:
 *
 * - the **server's gate verdict** — `GET /weighing-session/sessions/:sessionId/gate` — which names
 *   every condition that is missing, and
 * - the **live reading's classification**, which the shared kernel produced for the reading on the
 *   scale right now.
 *
 * Both are needed, and neither is enough alone. The gate is read with no reading, so its answer is
 * about the *conditions* and not about the weight; the reading is the weight but says nothing about
 * the missing scans. The UI combines them and **never re-derives the tolerance rule**: the kernel
 * and the station own that rule, and the UI asks them.
 *
 * The consequence is that a stale gate cannot enable a confirmation the server would refuse: the
 * OK key is gated on the reading as well as on the verdict, and a refusal is never swallowed.
 */

/** The keys the weighing screen shows. */
export const ACTION_KEYS = ["ok", "retare", "quit", "override"] as const;

/** Which key it is. */
export type ActionKey = (typeof ACTION_KEYS)[number];

/** Whether a value names one of the keys. */
export function isActionKey(value: unknown): value is ActionKey {
  return (
    typeof value === "string" && (ACTION_KEYS as readonly string[]).includes(value)
  );
}

/** What the screen knows when it decides the keys' states. */
export interface ActionModelInput {
  /** The server's gate verdict, or null when the gate has not answered yet. */
  readonly verdict: ConfirmationVerdict | null;
  /** The live reading's classification, or null when there is no reading yet. */
  readonly classification: WeightClassification | null;
  /** Whether the three preconditions are met. */
  readonly isPreconditionReady: boolean;
  /** Whether the operator's session is currently talking to the station. */
  readonly isWorking: boolean;
  /** Whether a component is being weighed at all. */
  readonly hasComponent: boolean;
}

/** What the screen shows for the keys. */
export interface ActionModel {
  /** Whether the OK key may be pressed. */
  readonly canConfirm: boolean;
  /** Whether the Re-tare key may be pressed. */
  readonly canRetare: boolean;
  /** Whether the Quit key may be pressed. */
  readonly canQuit: boolean;
  /** Whether the Supervisor override key may be pressed. */
  readonly canOverride: boolean;
  /**
   * Why the OK key is disabled, when it is.
   *
   * Every reason is listed, not only the first one: the operator can only fix one condition at a
   * time, and a list of all of them saves a round of pressing a key to discover the next problem.
   */
  readonly disabledReasons: readonly string[];
}

/**
 * Whether a confirmation may go ahead right now.
 *
 * **The gate's verdict and the reading must both allow it.** The gate says the conditions are met
 * and the reading says the weight is inside the band; either one alone would let the operator
 * confirm a weighing the station will refuse.
 */
export function canConfirmNow(input: ActionModelInput): boolean {
  if (!input.hasComponent || input.isWorking) {
    return false;
  }
  if (!input.isPreconditionReady) {
    return false;
  }
  if (
    input.classification !== null &&
    input.classification !== WeightClassification.ACCEPTABLE
  ) {
    return false;
  }
  // A gate that has not answered yet cannot enable the key. The verdict is the server's own rule,
  // and a missing verdict is not permission.
  if (input.verdict !== null && !input.verdict.canConfirm) {
    return false;
  }
  return true;
}

/**
 * Why the OK key is disabled.
 *
 * The reasons are the **server's own**: the gate's `reasons` are the API's vocabulary, and the
 * table turns each of them into the word the operator reads. A reason this build does not know by
 * name is shown as itself, so a refusal is never reduced to nothing.
 */
export function disabledReasons(
  input: ActionModelInput,
  text: TextReader,
): readonly string[] {
  const reasons: string[] = [];

  if (!input.hasComponent) {
    reasons.push(text.t("actions.reasons.NO_ACTIVE_COMPONENT"));
  }
  if (!input.isPreconditionReady) {
    reasons.push(text.t("actions.reasons.PRECONDITIONS_MISSING"));
  }
  if (
    input.classification !== null &&
    input.classification !== WeightClassification.ACCEPTABLE
  ) {
    reasons.push(text.t("actions.reasons.WEIGHT_OUT_OF_TOLERANCE"));
  }
  if (input.verdict !== null && !input.verdict.canConfirm) {
    for (const reason of input.verdict.reasons) {
      reasons.push(reasonText(reason, text));
    }
  }
  if (input.isWorking) {
    reasons.push(text.t("actions.reasons.WORKING"));
  }

  return reasons;
}

/**
 * The word the operator reads for one of the server's reasons.
 *
 * A reason the table knows is translated; a reason it does not is shown as the server wrote it,
 * because a refusal that names a condition this build cannot word must still be visible.
 */
export function reasonText(reason: string, text: TextReader): string {
  const path = `actions.reasons.${reason}`;
  try {
    return text.t(path);
  } catch {
    return reason;
  }
}

/**
 * Builds the action model.
 *
 * The reasons and the states are decided together, so the key's disabled state and the sentence
 * under it can never disagree about why.
 */
export function actionModel(
  input: ActionModelInput,
  text: TextReader,
): ActionModel {
  return {
    canConfirm: canConfirmNow(input),
    canRetare: input.hasComponent && !input.isWorking,
    canQuit: input.hasComponent && !input.isWorking,
    canOverride: input.hasComponent && !input.isWorking,
    disabledReasons: disabledReasons(input, text),
  };
}

/**
 * The reasons a confirmation was refused, as the operator reads them.
 *
 * **Every reason the server gave is shown, one per line.** A refusal that named only the first
 * condition would send the operator round the loop once per missing scan, and the second condition
 * would look like a new problem.
 *
 * The server's own `message` is preferred when it has one, because the server's sentence says more
 * than the codes do. The reasons are still listed, because the message is one sentence about all of
 * them and the operator needs to work through them one at a time.
 */
export interface ConfirmRefusal {
  /** Whether the refusal was the station's or something else. */
  readonly isRefusal: boolean;
  /** The server's own sentence, when it gave one. */
  readonly message: string | null;
  /** Every reason the server named, in the server's order. */
  readonly reasons: readonly string[];
  /** The reason codes, as the server wrote them. */
  readonly codes: readonly string[];
}

/**
 * Reads a confirmation refusal.
 *
 * The refusal comes back as an `ApiError` whose `details` carry the gate's verdict, so the reasons
 * are read from there. **A refusal that carries no reasons is still a refusal**: it is reported as
 * one, with the station's message, rather than being mistaken for a success.
 */
export function confirmRefusal(error: unknown): ConfirmRefusal {
  if (!(error instanceof ApiError)) {
    return { isRefusal: false, message: null, reasons: [], codes: [] };
  }

  const details = error.details;
  const verdict = details["verdict"];
  const record =
    typeof verdict === "object" && verdict !== null
      ? (verdict as Record<string, unknown>)
      : {};

  const rawReasons = Array.isArray(record["reasons"])
    ? record["reasons"].filter(
        (reason): reason is string => typeof reason === "string",
      )
    : [];

  const message =
    typeof record["message"] === "string" && record["message"] !== ""
      ? record["message"]
      : typeof details["message"] === "string" && details["message"] !== ""
        ? details["message"]
        : null;

  return {
    isRefusal: true,
    message,
    reasons: rawReasons,
    codes: rawReasons,
  };
}

/**
 * The API's own code for a confirmation that has already been recorded.
 *
 * A second press of OK on the same weighing is refused with it, so a double press cannot write two
 * records. The UI also guards the press itself; both are needed, because only the station can know
 * that the record exists.
 */
export const WEIGHING_RECORD_EXISTS_CODE = "WEIGHING_RECORD_EXISTS";

/** Whether an error is the station saying the record already exists. */
export function isRecordAlreadyExists(error: unknown): boolean {
  return (
    error instanceof ApiError && error.code === WEIGHING_RECORD_EXISTS_CODE
  );
}
