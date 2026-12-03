import { AppError } from "@weighingms/shared";

import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexBatchStatus } from "../orgatex/orgatex-types";
import { eligibilityFor } from "./batch-eligibility";

/**
 * The production-order view of the station: which batches exist, and which of them may be started.
 *
 * The queue reads through the OrgaTEX adapter on every request and holds nothing, so a list can never go
 * stale. If the outside system cannot be reached the adapter's error is passed on unchanged: the operator
 * sees an error, not an empty list that looks like there is no work.
 */

/** One row of the queue: the batch as the outside system describes it, plus what the station may do with it. */
export interface BatchQueueEntry {
  batchId: string;
  orderNumber: string;
  machine: string;
  fabricDescription: string;
  shade: string;
  componentCount: number;
  status: OrgatexBatchStatus;
  /** Whether the operator may start this batch. */
  selectable: boolean;
  /** Why not, when the batch cannot be started. */
  reason?: string;
}

export interface BatchQueue {
  batches: BatchQueueEntry[];
}

export interface BatchQueueService {
  /** Every batch the outside system knows, with its eligibility. */
  listBatches(): Promise<BatchQueue>;
  /**
   * Refuses a batch that may not be started, with 409 and the reason the operator sees.
   *
   * Starting the weighing session itself is unit 009's work; this is the check that route will make, kept
   * here because unit 008 owns the eligibility rule.
   */
  assertStartable(batchId: string): Promise<void>;
}

export interface BatchQueueServiceDependencies {
  orgatex: OrgatexPort;
}

function notEligible(batchId: string, reason: string): AppError {
  return new AppError("BATCH_NOT_ELIGIBLE", "This batch cannot be started", {
    status: 409,
    details: { batchId, reason },
  });
}

function unknownBatch(batchId: string): AppError {
  return new AppError("BATCH_NOT_FOUND", "No batch has this id", {
    status: 404,
    details: { batchId },
  });
}

export function createBatchQueueService({
  orgatex,
}: BatchQueueServiceDependencies): BatchQueueService {
  async function entryFor(batchId: string) {
    const batches = await orgatex.getAllBatches();
    const batch = batches.find((candidate) => candidate.batchId === batchId);
    if (!batch) {
      throw unknownBatch(batchId);
    }
    return batch;
  }

  return {
    async listBatches(): Promise<BatchQueue> {
      const batches = await orgatex.getAllBatches();
      return {
        batches: batches.map((batch) => {
          const eligibility = eligibilityFor(batch.status);
          return {
            batchId: batch.batchId,
            orderNumber: batch.orderNumber,
            machine: batch.machine,
            fabricDescription: batch.fabricDescription,
            shade: batch.shade,
            componentCount: batch.componentCount,
            status: batch.status,
            selectable: eligibility.selectable,
            ...(eligibility.reason === undefined
              ? {}
              : { reason: eligibility.reason }),
          };
        }),
      };
    },

    async assertStartable(batchId: string): Promise<void> {
      const batch = await entryFor(batchId);
      const eligibility = eligibilityFor(batch.status);
      if (!eligibility.selectable) {
        throw notEligible(batchId, eligibility.reason ?? "Not available");
      }
    },
  };
}
