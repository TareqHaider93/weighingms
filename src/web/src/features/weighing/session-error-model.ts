/**
 * Why a weighing session could not be opened.
 *
 * **The station's refusal is worth more than a generic failure.** The API refuses an open for
 * reasons the operator can act on — the batch is being weighed by somebody else, the batch is not
 * one the station knows, the recipe is empty — and each of those wants a different sentence. The
 * container's job is to name the reason, not to say "something went wrong".
 *
 * The API's own **code** is what is read, never its message: the code is stable, the message is
 * prose the station may reword at any time. The words themselves come from the text table, because
 * they are operator-visible text and the table is where operator-visible text lives (NFR-13).
 */

import { ApiError } from "../../api/api-client";

/** The API's code for a batch another operator already has open. */
export const SESSION_OWNED_BY_ANOTHER_OPERATOR_CODE =
  "SESSION_OWNED_BY_ANOTHER_OPERATOR";

/** The API's code for a batch the station does not know. */
export const BATCH_NOT_FOUND_CODE = "BATCH_NOT_FOUND";

/** The API's code for a recipe with no components. */
export const SESSION_RECIPE_EMPTY_CODE = "SESSION_RECIPE_EMPTY";

/** The API's code for an open with no signed-in operator to own it. */
export const SESSION_OWNER_MISSING_CODE = "SESSION_OWNER_MISSING";

/**
 * The reason a session could not be opened.
 *
 * Each member is a key into the text table's `weighing.failures` section. `unknown` is the
 * fallback for a failure the station did not name — it still reads as a sentence rather than as a
 * code.
 */
export type SessionOpenFailure =
  | "ownedByAnother"
  | "batchNotFound"
  | "recipeEmpty"
  | "noOperator"
  | "unreachable"
  | "unknown";

/**
 * The name of the operator who owns the batch, when the station says who it is.
 *
 * The API puts the owner's name in the error's details, because the operator has to know who to
 * look for. That is the one place another operator's name is shown, so the name is read from
 * there and from nowhere else.
 */
function ownerNameOf(error: ApiError): string | null {
  const name = error.details["operatorName"];
  return typeof name === "string" && name !== "" ? name : null;
}

/**
 * The reason the API gave for refusing to open the session.
 *
 * The unreachable case comes first: a station that cannot be reached has said nothing at all, and
 * that is a different thing from a station that said no.
 */
export function sessionOpenFailureOf(cause: unknown): SessionOpenFailure {
  if (!(cause instanceof ApiError)) {
    return "unknown";
  }
  if (cause.isUnreachable) {
    return "unreachable";
  }
  switch (cause.code) {
    case SESSION_OWNED_BY_ANOTHER_OPERATOR_CODE:
      return "ownedByAnother";
    case BATCH_NOT_FOUND_CODE:
      return "batchNotFound";
    case SESSION_RECIPE_EMPTY_CODE:
      return "recipeEmpty";
    case SESSION_OWNER_MISSING_CODE:
      return "noOperator";
    default:
      return "unknown";
  }
}

/**
 * The name of the operator who owns the batch, or null when the station did not say.
 *
 * Only the "owned by another operator" refusal carries one; every other failure has no owner to
 * name.
 */
export function sessionOwnerNameOf(cause: unknown): string | null {
  if (
    !(cause instanceof ApiError) ||
    cause.code !== SESSION_OWNED_BY_ANOTHER_OPERATOR_CODE
  ) {
    return null;
  }
  return ownerNameOf(cause);
}
