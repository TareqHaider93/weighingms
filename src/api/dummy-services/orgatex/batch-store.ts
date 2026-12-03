import {
  createSeedBatches,
  type BatchStatus,
  type OrgatexBatch,
} from "./seed-data";

/** The statuses a client may ask for. A batch only moves forward: RELEASED, WEIGHING, WEIGHED. */
export type StatusTarget = "WEIGHING" | "WEIGHED";

export interface StatusChange {
  /** `unchanged` when the batch already had the requested status, so a retry is harmless. */
  outcome: "updated" | "unchanged" | "rejected";
  previousStatus: BatchStatus;
}

export interface BatchStore {
  list(): OrgatexBatch[];
  find(batchId: string): OrgatexBatch | undefined;
  changeStatus(batch: OrgatexBatch, target: StatusTarget): StatusChange;
  reset(): void;
}

const NEXT_STATUS: Readonly<Record<BatchStatus, BatchStatus | undefined>> = {
  QUEUED: undefined,
  RELEASED: "WEIGHING",
  WEIGHING: "WEIGHED",
  WEIGHED: undefined,
};

/** The batches of the dummy OrgaTEX, in memory. Reset replaces them with a fresh copy of the seed. */
export function createBatchStore(): BatchStore {
  let batches = createSeedBatches();

  return {
    list: () => batches,
    find: (batchId) => batches.find((batch) => batch.batchId === batchId),
    changeStatus(batch, target) {
      const previousStatus = batch.status;
      if (previousStatus === target) {
        return { outcome: "unchanged", previousStatus };
      }
      if (NEXT_STATUS[previousStatus] !== target) {
        return { outcome: "rejected", previousStatus };
      }
      batch.status = target;
      return { outcome: "updated", previousStatus };
    },
    reset() {
      batches = createSeedBatches();
    },
  };
}
