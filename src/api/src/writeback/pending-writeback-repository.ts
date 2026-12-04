import type { PendingWriteback } from "./writeback-types";

/**
 * The storage boundary for the pending write-back.
 *
 * One pending item per batch — there is no full offline queue (D-8, D-11). The business logic
 * depends on this interface, never on the storage, so the store can change without touching the
 * rules.
 */
export interface PendingWritebackRepository {
  /** The pending item of a batch, or null when there is none. */
  findByBatchId(batchId: string): Promise<PendingWriteback | null>;
  /** Stores the pending item of a batch, replacing any earlier one. */
  save(pending: PendingWriteback): Promise<void>;
  /** Removes the pending item of a batch, once the write-back is confirmed. */
  remove(batchId: string): Promise<void>;
  /** Every pending item, oldest first. */
  list(): Promise<PendingWriteback[]>;
}
