import { AppError } from "@weighingms/shared";

import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexBatchStatus } from "../orgatex/orgatex-types";
import type { SessionRepository } from "../weighing-session/session-repository";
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
  /**
   * The id of the batch's open weighing session, when it has one.
   *
   * A batch that is `WEIGHING` has an open session, and that session is what a resume acts on
   * (FR-44). The field is **optional** and additive: a batch with no open session simply does not
   * carry it, so the row's existing shape is untouched.
   */
  sessionId?: string;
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
  /**
   * The id of the batch's open weighing session, or null when it has none.
   *
   * The queue asks the session repository for this and knows nothing else about the session: the
   * repository's port is the whole of the dependency.
   */
  findOpenSessionId(batchId: string): Promise<string | null>;
}

export interface BatchQueueServiceDependencies {
  orgatex: OrgatexPort;
  /**
   * The sessions, for the open session's id on a queue row.
   *
   * It is optional so that a queue wired before the sessions existed still works: the rows then
   * simply carry no session id, and a batch with no id cannot be resumed from the queue.
   */
  sessions?: Pick<SessionRepository, "findOpenByBatchId">;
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
  sessions,
}: BatchQueueServiceDependencies): BatchQueueService {
  async function entryFor(batchId: string) {
    const batches = await orgatex.getAllBatches();
    const batch = batches.find((candidate) => candidate.batchId === batchId);
    if (!batch) {
      throw unknownBatch(batchId);
    }
    return batch;
  }

  /**
   * The id of the batch's open session, or null when it has none.
   *
   * A session that is not `ACTIVE` is not open, and the repository already says so. A queue
   * without a session store answers null for every batch: the rows then carry no session id, which
   * is the same answer a batch with no open session gets.
   */
  async function openSessionId(batchId: string): Promise<string | null> {
    if (sessions === undefined) {
      return null;
    }
    const open = await sessions.findOpenByBatchId(batchId);
    return open === null ? null : open.sessionId;
  }

  return {
    async listBatches(): Promise<BatchQueue> {
      const batches = await orgatex.getAllBatches();
      return {
        batches: await Promise.all(
          batches.map(async (batch) => {
            const eligibility = eligibilityFor(batch.status);
            const sessionId = await openSessionId(batch.batchId);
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
              ...(sessionId === null ? {} : { sessionId }),
            };
          }),
        ),
      };
    },

    async assertStartable(batchId: string): Promise<void> {
      const batch = await entryFor(batchId);
      const eligibility = eligibilityFor(batch.status);
      if (!eligibility.selectable) {
        throw notEligible(batchId, eligibility.reason ?? "Not available");
      }
    },

    findOpenSessionId: openSessionId,
  };
}
