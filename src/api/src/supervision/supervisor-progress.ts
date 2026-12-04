import type { OrgatexBatchStatus } from "../orgatex/orgatex-types";
import { progressOf } from "../weighing-session/completion-summary";
import type { WeighingRecord } from "../weighing-session/weighing-record";
import type { WeighingSession } from "../weighing-session/weighing-session";

/**
 * The supervisor's progress view (FR-45): the batches that are being weighed and the batches that
 * have been weighed, each with how far it has got and where its write-back stands.
 *
 * The view is a **read model**, like bolt 026's completion summary. It is given what is already
 * stored and it derives everything it shows. It holds nothing and writes nothing.
 *
 * Two rules shape it:
 *
 * - **The outside system owns the batch's status.** The queue comes from the outside system's own
 *   list, because the outside system is what knows which batches exist and what state they are in.
 *   The station contributes the progress and the write-back state, and nothing else.
 * - **The progress is bolt 026's own logic.** The "n of N" is counted by `progressOf`, the helper
 *   that lives beside `buildSummary` in the completion summary, so there is one rule for "how far
 *   has this batch got" and not two that could disagree.
 */

/** The states the progress view shows. A batch the outside system has not released is not shown. */
export const PROGRESS_BATCH_STATUSES = ["WEIGHING", "WEIGHED"] as const;

export type ProgressBatchStatus = (typeof PROGRESS_BATCH_STATUSES)[number];

/** Whether a value is a status the progress view shows. */
export function isProgressBatchStatus(
  value: unknown,
): value is ProgressBatchStatus {
  return (PROGRESS_BATCH_STATUSES as readonly unknown[]).includes(value);
}

/** The write-back's own state, as the progress view shows it. */
export interface ProgressWriteback {
  /** `CONFIRMED` when the outside system took the consumption, `PENDING` when it did not. */
  readonly state: "CONFIRMED" | "PENDING";
  /** When the outside system confirmed the write-back. Null while it is still pending. */
  readonly confirmedAt: string | null;
  /** Why the write-back is pending, when it is. */
  readonly failureReason: string | null;
}

/** One batch of the progress view. */
export interface SupervisorProgressBatch {
  /** The batch's own id. */
  readonly batchId: string;
  /** The order number the outside system gives it. */
  readonly orderNumber: string;
  /** The machine the outside system assigns it to. */
  readonly machine: string;
  /** The shade the outside system gives it. */
  readonly shade: string;
  /** The batch's state: `WEIGHING` or `WEIGHED`. */
  readonly status: ProgressBatchStatus;
  /** How many of the recipe's components have been weighed. */
  readonly weighed: number;
  /** How many components the recipe asks for. */
  readonly total: number;
  /** The operator who is weighing the batch, or who weighed it. */
  readonly operatorId: string | null;
  /** That operator's name. */
  readonly operatorName: string | null;
  /** When the weighing started, as an ISO timestamp. Null when the station holds no session. */
  readonly startedAt: string | null;
  /** When the batch was completed, as an ISO timestamp. Null while it is not completed. */
  readonly completedAt: string | null;
  /** The write-back's own state. */
  readonly writeback: ProgressWriteback;
}

/** The answer of the progress view. */
export interface SupervisorProgress {
  /** The batches that are being weighed and the batches that have been weighed. */
  readonly batches: readonly SupervisorProgressBatch[];
}

/** The write-back state of a batch that has never been written back. */
export const NO_PROGRESS_WRITEBACK: ProgressWriteback = {
  state: "PENDING",
  confirmedAt: null,
  failureReason: null,
};

/** The batch's own description, as the outside system gives it. */
export interface ProgressBatchDescription {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly shade: string;
  readonly status: OrgatexBatchStatus;
  /** How many components the outside system's recipe asks for. */
  readonly componentCount: number;
}

/** Everything the progress view needs about one batch. */
export interface ProgressFacts {
  /** The batch's own description, as the outside system gives it. */
  readonly batch: ProgressBatchDescription;
  /** The session the weighing happened in, or null when the station holds none. */
  readonly session: WeighingSession | null;
  /** The records of the batch. */
  readonly records: readonly WeighingRecord[];
  /** The write-back's own state, or null when the batch has none. */
  readonly writeback: ProgressWriteback | null;
}

/**
 * The progress of one batch.
 *
 * A batch the station holds **no session** for shows "0 of N", with `N` being the component count
 * the outside system gives. The row is shown rather than left out: a row the supervisor cannot see
 * is worse than a row that says nothing has been weighed yet. It happens when the outside system
 * says a batch is `WEIGHING` but the station has no session for it — a batch another station
 * weighed, or one whose session was lost.
 *
 * The count of what has been weighed is **bolt 026's own rule**, through `progressOf`. A session
 * that is present gives the recipe's total and the count of the components the store holds a
 * record for; without a session there is no recipe to count against, so the records themselves are
 * the count and the outside system's component count is the total.
 */
export function progressOfBatch(facts: ProgressFacts): SupervisorProgressBatch {
  const session = facts.session;

  const progress =
    session === null
      ? { weighed: facts.records.length, total: facts.batch.componentCount }
      : progressOf(session, facts.records);

  return {
    batchId: facts.batch.batchId,
    orderNumber: facts.batch.orderNumber,
    machine: facts.batch.machine,
    shade: facts.batch.shade,
    status: facts.batch.status as ProgressBatchStatus,
    weighed: progress.weighed,
    total: progress.total,
    operatorId: session?.operatorId ?? null,
    operatorName: session?.operatorName ?? null,
    startedAt: session?.startedAt ?? null,
    completedAt: session?.completedAt ?? null,
    writeback: facts.writeback ?? NO_PROGRESS_WRITEBACK,
  };
}
