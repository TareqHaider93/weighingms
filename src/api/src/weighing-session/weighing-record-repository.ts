import type { WeighingRecord } from "./weighing-record";

/**
 * The persistence boundary for the weighing records.
 *
 * The interface can only **append** and **read**. There is deliberately no update and no delete,
 * so a confirmed weighing can never be changed through this port: a caller cannot express the
 * operation, because the port does not offer it. A correction is a **new** record that names the
 * original in `correctsRecordId`.
 *
 * The Prisma implementation adds the second layer: the model is in the protected set, so the
 * client extension refuses update, upsert and delete on it.
 */
export interface WeighingRecordRepository {
  /** Writes a record. It is the only write. */
  append(record: WeighingRecord): Promise<void>;
  /** The record with this id, or null when there is none. */
  findById(recordId: string): Promise<WeighingRecord | null>;
  /** The records of a session, in the order they were written. */
  findBySessionId(sessionId: string): Promise<WeighingRecord[]>;
  /**
   * The records of a batch, in the order they were written.
   *
   * This is how the review of a completed batch finds its summary: the summary is a read model
   * over the stored records, and the batch is what the queue lists.
   */
  findByBatchId(batchId: string): Promise<WeighingRecord[]>;
  /**
   * The record of one component of one session, or null when it has none.
   *
   * This is what makes "a second confirmation creates no second record" a question the store can
   * answer.
   */
  findBySessionAndChemicalId(
    sessionId: string,
    chemicalId: string,
  ): Promise<WeighingRecord | null>;
  /**
   * The records confirmed within a range of instants, oldest first.
   *
   * The range is `[from, to)`: the start is inclusive and the end is exclusive, so a range that
   * ends at the first moment of the next day covers the last day whole. The comparison is on the
   * **instants**, never on the calendar days the range was named with — the caller resolves the
   * days into instants before it gets here.
   *
   * This is how the supervisor's period report finds the exceptions of a period (FR-46): the
   * records are the source of the list, and the range is asked of the store rather than filtered
   * out of every record in the database.
   */
  findWithinRange(from: Date, to: Date): Promise<WeighingRecord[]>;
}
