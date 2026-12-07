/**
 * The storage boundary for the confirmed write-back.
 *
 * **It sits beside the pending store, not inside it.** The pending store holds one item per batch
 * and is emptied the moment the outside system confirms the posting — that is what makes the retry
 * a *pending* retry, and it is what keeps `GET /writeback/pending` a list of the batches that still
 * need attention. A confirmation is a different fact: the batch is done, and the summary has to be
 * able to say so long after the fact (FR-31, FR-33).
 *
 * Without this store the summary falls back to "no write-back", and "no write-back" is reported as
 * PENDING. That is a lie: the outside system *did* take the consumption, and the summary must show
 * CONFIRMED once it has (FR-33's acceptance criterion 3).
 *
 * One confirmation per batch — there is no full offline queue (D-8, D-11).
 */
export interface WritebackConfirmationRepository {
  /** The confirmation of a batch, or null when the batch has none. */
  findByBatchId(batchId: string): Promise<WritebackConfirmation | null>;
  /** Stores the confirmation of a batch, replacing any earlier one. */
  save(confirmation: WritebackConfirmation): Promise<void>;
  /** Removes the confirmation of a batch. */
  remove(batchId: string): Promise<void>;
}

/** The confirmation of one batch's write-back. */
export interface WritebackConfirmation {
  /** The batch the write-back was for. */
  readonly batchId: string;
  /** The key the posting was made under. */
  readonly idempotencyKey: string;
  /** When the outside system confirmed the write-back. */
  readonly confirmedAt: Date;
}
