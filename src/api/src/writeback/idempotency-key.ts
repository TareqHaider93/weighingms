import { createHash } from "node:crypto";

/**
 * The key that makes a consumption posting idempotent.
 *
 * The key is derived from the session and the batch, so the same completion posted twice always
 * produces the same key, while two different weighings of the same batch never collide. Only the
 * digest leaves the API: the session id itself is never sent to OrgaTEX.
 */

/** The tag that ties the derivation to this version of the contract. */
const DERIVATION_TAG = "weighingms-consumption-v1";

/** A character that cannot appear in a session id or a batch id, so the parts cannot be shifted. */
const PART_SEPARATOR = "|";

/**
 * Derives the idempotency key of one consumption posting.
 *
 * The version tag is hashed together with the parts, so a later version of the derivation produces
 * different keys instead of silently re-using the old ones.
 */
export function idempotencyKeyFor(sessionId: string, batchId: string): string {
  const text = [DERIVATION_TAG, sessionId, batchId].join(PART_SEPARATOR);
  return createHash("sha256").update(text).digest("hex");
}
