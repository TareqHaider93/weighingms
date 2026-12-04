import type { Quantity } from "@weighingms/shared";

import type { OrgatexComponentKind } from "../orgatex/orgatex-types";

/**
 * The station's own types for the write-back.
 *
 * These speak in business terms and carry no wire format: the write-back is either confirmed by
 * the outside system or pending, and the station keeps what it needs to retry it.
 */

/** What the operator sees next to the summary: the write-back's own state. */
export type WritebackState = "PENDING" | "CONFIRMED";

/** One component of a weighing, as the station holds it: the code, the kind and the actual weight. */
export interface WeighedComponent {
  code: string;
  kind: OrgatexComponentKind;
  /** The quantity that was actually weighed, in whole milligrams. */
  actualMg: Quantity;
}

/** The weighing the write-back posts: the batch and every component of it. */
export interface ConsumptionPosting {
  batchId: string;
  components: readonly WeighedComponent[];
}

/** The outcome of a write-back, as the operator sees it. */
export interface WritebackResult {
  batchId: string;
  state: WritebackState;
  /** The time the outside system confirmed the write-back. Null while it is still pending. */
  confirmedAt: Date | null;
  /** The key that makes the posting idempotent. Safe to show: it carries nothing but a digest. */
  idempotencyKey: string;
  /** Why the write-back is pending, when it is. Enough to diagnose without OrgaTEX access. */
  failureReason?: string;
}

/** The one pending write-back kept for a batch, with everything a retry needs. */
export interface PendingWriteback {
  batchId: string;
  /** The session the weighing happened in, so a retry repeats the same posting. */
  sessionId: string;
  components: readonly WeighedComponent[];
  /** The key the posting was made under. A retry uses the same key, so no second record appears. */
  idempotencyKey: string;
  /** Why the last attempt failed. */
  failureReason: string;
  /** When the last attempt failed. */
  failedAt: Date;
  /** How many times the posting has been tried. */
  attempts: number;
}
