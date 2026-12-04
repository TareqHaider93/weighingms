import type { PendingWritebackRepository } from "../pending-writeback-repository";
import type { PendingWriteback } from "../writeback-types";

/**
 * The in-memory pending store, used in tests and as the store until the durable one arrives.
 *
 * It keeps at most one item per batch, and it hands the items back oldest first.
 */
export class InMemoryPendingWritebackRepository implements PendingWritebackRepository {
  private readonly items = new Map<string, PendingWriteback>();

  async findByBatchId(batchId: string): Promise<PendingWriteback | null> {
    return this.items.get(batchId) ?? null;
  }

  async save(pending: PendingWriteback): Promise<void> {
    this.items.set(pending.batchId, pending);
  }

  async remove(batchId: string): Promise<void> {
    this.items.delete(batchId);
  }

  async list(): Promise<PendingWriteback[]> {
    return [...this.items.values()].sort(
      (left, right) => left.failedAt.getTime() - right.failedAt.getTime(),
    );
  }
}
