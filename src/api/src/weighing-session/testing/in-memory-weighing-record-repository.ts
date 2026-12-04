import type { WeighingRecordRepository } from "../weighing-record-repository";
import type { WeighingRecord } from "../weighing-record";

/**
 * Test support: an in-memory stand-in for the Prisma weighing record repository.
 *
 * The records are copied on the way in and on the way out, so a test cannot change what the
 * repository holds by holding on to an object it was given.
 *
 * The store is append-only, exactly as the port is: there is no update and no delete here either,
 * so a test that wants to change a record has to write a new one.
 */
export class InMemoryWeighingRecordRepository implements WeighingRecordRepository {
  private readonly records: WeighingRecord[] = [];

  append(record: WeighingRecord): Promise<void> {
    this.records.push(copyOf(record));
    return Promise.resolve();
  }

  findById(recordId: string): Promise<WeighingRecord | null> {
    const found = this.records.find((record) => record.recordId === recordId);
    return Promise.resolve(found === undefined ? null : copyOf(found));
  }

  async findBySessionId(sessionId: string): Promise<WeighingRecord[]> {
    const matching = this.records.filter(
      (record) => record.sessionId === sessionId,
    );
    return matching
      .slice()
      .sort(
        (left, right) =>
          Date.parse(left.confirmedAt) - Date.parse(right.confirmedAt) ||
          left.recordId.localeCompare(right.recordId),
      )
      .map(copyOf);
  }

  findBySessionAndChemicalId(
    sessionId: string,
    chemicalId: string,
  ): Promise<WeighingRecord | null> {
    const matching = this.records.filter(
      (record) =>
        record.sessionId === sessionId && record.chemicalId === chemicalId,
    );
    const oldest = matching
      .slice()
      .sort(
        (left, right) =>
          Date.parse(left.confirmedAt) - Date.parse(right.confirmedAt) ||
          left.recordId.localeCompare(right.recordId),
      )[0];
    return Promise.resolve(oldest === undefined ? null : copyOf(oldest));
  }

  /** Every record held, for a test that wants to look at the store itself. */
  all(): WeighingRecord[] {
    return this.records.map(copyOf);
  }
}

function copyOf(record: WeighingRecord): WeighingRecord {
  return { ...record };
}
