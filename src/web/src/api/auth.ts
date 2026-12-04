import { ApiError, type ApiClient } from "./api-client";

/**
 * The operator sign-in calls.
 *
 * The shape of the answers is the API's own: `POST /auth/sign-in` answers with the token, when it
 * expires and who the operator is, and `GET /auth/me` answers with the operator alone.
 */

/** The role an operator holds. */
export type OperatorRole = "OPERATOR" | "SUPERVISOR";

/** Who is signed in. Carries nothing secret. */
export interface SignedInOperator {
  readonly operatorId: string;
  readonly name: string;
  readonly role: OperatorRole;
}

/** The answer to a sign-in. */
export interface SignInResult {
  readonly token: string;
  /** When the session ends, as an ISO timestamp. */
  readonly expiresAt: string;
  readonly operator: SignedInOperator;
}

/** Signs in with a badge and a PIN. */
export async function signIn(
  client: ApiClient,
  badgeId: string,
  pin: string,
): Promise<SignInResult> {
  return await client.post<SignInResult>("/auth/sign-in", { badgeId, pin });
}

/** Reads who the held session belongs to. It fails when there is no valid session. */
export async function readCurrentOperator(
  client: ApiClient,
): Promise<SignedInOperator> {
  return await client.get<SignedInOperator>("/auth/me");
}

/** Ends the session. The route answers 204, so there is no body to read. */
export async function signOut(client: ApiClient): Promise<void> {
  await client.post<undefined>("/auth/sign-out");
}

/**
 * Whether the failure means "the badge or the PIN is wrong".
 *
 * The API answers a wrong badge or a wrong PIN with `INVALID_CREDENTIALS`, and says nothing else
 * about which of the two was wrong — that is deliberate, so a stranger cannot use the error to find
 * out whether a badge exists. The UI therefore says "badge or PIN", never one of the two.
 */
export function isInvalidCredentials(error: unknown): boolean {
  return error instanceof ApiError && error.isInvalidCredentials;
}
