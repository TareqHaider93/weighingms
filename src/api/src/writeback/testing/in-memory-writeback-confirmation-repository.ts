import type {
  WritebackConfirmation,
  WritebackConfirmationRepository,
} from "../writeback-confirmation-repository";

/**
 * The in-memory confirmation store, used in tests and as the store until the durable one arrives.
 *
 * It keeps at most one confirmation per batch. It is the counterpart of the pending store: the
 * pending store is emptied when the outside system confirms, and this one is filled at the same
 * moment, so the station can still answer "was this written back?" afterwards.
 */
export class InMemoryWritebackConfirmationRepository implements WritebackConfirmationRepository {
  private readonly items = new Map<string, WritebackConfirmation>();

  async findByBatchId(batchId: string): Promise<WritebackConfirmation | null> {
    return this.items.get(batchId) ?? null;
  }

  async save(confirmation: WritebackConfirmation): Promise<void> {
    this.items.set(confirmation.batchId, confirmation);
  }

  async remove(batchId: string): Promise<void> {
    this.items.delete(batchId);
  }
}
