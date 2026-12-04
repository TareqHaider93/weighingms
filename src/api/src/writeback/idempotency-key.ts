import { createHash } from "node:crypto";

/**
 * The key that makes a posting idempotent.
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

/**
 * The tag of the printing derivation.
 *
 * It is its own tag, so a print key can never be the same text as a consumption key, even for the
 * same session and batch.
 */
const PRINT_DERIVATION_TAG = "weighingms-print-v1";

/**
 * Derives the idempotency key of one print job.
 *
 * The key is derived from the session and the batch, exactly as the consumption key is, because the
 * rule is the same: the same completion printed twice is one print job. A reprint is deliberately a
 * *second* job, so it is given its own key by its own derivation.
 */
export function printIdempotencyKeyFor(
  sessionId: string,
  batchId: string,
): string {
  const text = [PRINT_DERIVATION_TAG, sessionId, batchId].join(PART_SEPARATOR);
  return createHash("sha256").update(text).digest("hex");
}

/**
 * Derives the idempotency key of one reprint.
 *
 * A reprint is a second, visible print of a ticket, so it must never share a key with the first
 * print. The attempt number is part of the hashed text, so the first reprint, the second reprint
 * and so on are all different keys and each one is its own job.
 */
export function reprintIdempotencyKeyFor(
  sessionId: string,
  batchId: string,
  attempt: number,
): string {
  const text = [
    PRINT_DERIVATION_TAG,
    "reprint",
    sessionId,
    batchId,
    attempt.toString(),
  ].join(PART_SEPARATOR);
  return createHash("sha256").update(text).digest("hex");
}
