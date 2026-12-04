import type { PrintJobRepository } from "../print-job-repository";
import type { PrintJob } from "../ticket-types";

/**
 * The in-memory print job store, used by the tests and as the store until the durable one arrives.
 *
 * It keeps one job per idempotency key, and it hands the jobs of a batch back oldest first.
 */
export class InMemoryPrintJobRepository implements PrintJobRepository {
  private readonly jobs = new Map<string, PrintJob>();

  async findByKey(idempotencyKey: string): Promise<PrintJob | null> {
    const found = this.jobs.get(idempotencyKey);
    return found ? { ...found } : null;
  }

  async save(job: PrintJob): Promise<void> {
    this.jobs.set(job.idempotencyKey, { ...job });
  }

  async listByBatch(batchId: string): Promise<PrintJob[]> {
    return [...this.jobs.values()]
      .filter((job) => job.batchId === batchId)
      .sort(
        (left, right) => left.createdAt.getTime() - right.createdAt.getTime(),
      )
      .map((job) => ({ ...job }));
  }
}
