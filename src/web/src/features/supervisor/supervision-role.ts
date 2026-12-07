import type { SignedInOperator } from "../../api/auth";

/**
 * The role rule: who may be *offered* the supervisor screens.
 *
 * **The server is the authority.** `requireRole("SUPERVISOR")` on the API answers **403
 * `FORBIDDEN`** to an operator's session, and that is the decision that matters. This rule is the
 * screen's own courtesy: it decides that an operator is not *offered* a view they will be refused
 * anyway, so the station does not send a call it knows will be turned down.
 *
 * **The rule reads the session that already exists.** The role comes from `GET /auth/me` through
 * `readCurrentOperator`, and it is already on `SignedInOperator`. There is no second auth module,
 * no second token store and no parallel sign-in here: this file reads a value and compares it, and
 * that is all.
 *
 * **Nobody signed in is not a supervisor.** The screen is behind the app's own guard, so an
 * operator with no session never reaches it — but the rule says so rather than assuming it, because
 * "not signed in" and "signed in as an operator" lead to the same answer for the wrong reasons.
 */
export function isSupervisor(operator: SignedInOperator | null): boolean {
  return operator !== null && operator.role === "SUPERVISOR";
}

/**
 * Whether the screens may be offered to this operator.
 *
 * It is the same question as `isSupervisor` and it is asked in the words the screen asks it in, so
 * the screen reads as a sentence and not as an adjective.
 */
export function maySeeSupervisorScreens(
  operator: SignedInOperator | null,
): boolean {
  return isSupervisor(operator);
}
