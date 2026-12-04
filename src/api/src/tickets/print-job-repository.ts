import type { PrintJob } from "./ticket-types";

/**
 * The storage boundary for the print jobs.
 *
 * The print job's key is its idempotency key: the same completion printed twice is one job, and a
 * reprint is a second job under its own key. The business logic depends on this interface, never on
 * the storage, so the store can change without touching the rules.
 */
export interface PrintJobRepository {
  /** The job with this idempotency key, or null when there is none. */
  findByKey(idempotencyKey: string): Promise<PrintJob | null>;
  /** Stores a job, replacing any earlier one under the same key. */
  save(job: PrintJob): Promise<void>;
  /** Every job of a batch, oldest first. */
  listByBatch(batchId: string): Promise<PrintJob[]>;
}
