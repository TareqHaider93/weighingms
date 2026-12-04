import type { AuditService } from "../audit/audit-service";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import type { SessionRepository } from "../weighing-session/session-repository";
import type { WeighingRecordRepository } from "../weighing-session/weighing-record-repository";
import type { WritebackService } from "../writeback/writeback-service";

import {
  localDateRange,
  type LocalDateRangeInput,
  type TimeZone,
} from "./supervisor-date-range";
import { buildReport, type SupervisorReport } from "./supervisor-report";
import {
  isProgressBatchStatus,
  progressOfBatch,
  type ProgressWriteback,
  type SupervisorProgress,
} from "./supervisor-progress";

/**
 * The supervisor's two views (FR-45, FR-46): the progress of the batches and the exceptions of a
 * period.
 *
 * The service is the **orchestration**. It reads what is stored and hands it to the two pure read
 * models, which derive everything they show. It holds nothing and writes nothing: there is no
 * route in this module that changes a batch, weighs anything, or touches a record.
 *
 * The outside system's own list is read on every request, exactly as the batch queue reads it. A
 * progress view that could go stale would be worse than a cheap one: the supervisor would be told
 * a batch is being weighed when it finished an hour ago.
 */

/** How many audit events the report reads. */
const REPORT_AUDIT_LIMIT = 500;

export interface SupervisorService {
  /**
   * The progress view: the batches that are `WEIGHING` and the batches that are `WEIGHED`, each
   * with its "n of N" and its write-back state.
   *
   * A station with no batch in progress answers with an empty list, not an error.
   */
  readProgress(): Promise<SupervisorProgress>;
  /**
   * The period report: the tolerance failures and the overrides of a date range.
   *
   * The range is **inclusive** on both ends and is resolved in the **station's local time**. A
   * range with nothing in it answers with an empty report, not an error.
   */
  readReport(range: LocalDateRangeInput): Promise<SupervisorReport>;
}

export interface SupervisorServiceDependencies {
  /** The outside system the batches come from. */
  readonly orgatex: Pick<OrgatexPort, "getAllBatches">;
  /** The sessions the station holds. */
  readonly sessions: Pick<SessionRepository, "findOpenByBatchId" | "findById">;
  /** The weighing records, which carry the exceptions. */
  readonly records: Pick<
    WeighingRecordRepository,
    "findByBatchId" | "findWithinRange"
  >;
  /** The write-back side, whose state the progress view shows. */
  readonly writeback: Pick<WritebackService, "getWritebackState">;
  /** The audit trail, which corroborates the overrides. */
  readonly audit: Pick<AuditService, "query">;
  /** The station's time zone. */
  readonly timeZone: TimeZone;
}

export function createSupervisorService({
  orgatex,
  sessions,
  records,
  writeback,
  audit,
  timeZone,
}: SupervisorServiceDependencies): SupervisorService {
  /**
   * The write-back's state of a batch.
   *
   * A write-back that cannot be read is reported as **pending** rather than as an error: the
   * supervisor must be able to see the batch's progress even when the outside system is down, and
   * a progress view that fails to load is a progress view nobody looks at.
   */
  async function readWriteback(
    batchId: string,
  ): Promise<ProgressWriteback | null> {
    try {
      const state = await writeback.getWritebackState(batchId);
      if (state === null) {
        return null;
      }
      return {
        state: state.state,
        confirmedAt: state.confirmedAt?.toISOString() ?? null,
        failureReason: state.failureReason ?? null,
      };
    } catch {
      return { state: "PENDING", confirmedAt: null, failureReason: null };
    }
  }

  /**
   * The session of a batch, whether it is open or finished.
   *
   * The open session is asked for first, because a batch that is being weighed has one. A batch
   * that has been weighed has a **finished** session instead, and the finished one is found
   * through the batch's records — which is the same way bolt 026's batch summary finds it.
   */
  async function readSession(
    batchId: string,
    batchRecords: Awaited<
      ReturnType<WeighingRecordRepository["findByBatchId"]>
    >,
  ) {
    const open = await sessions.findOpenByBatchId(batchId);
    if (open !== null) {
      return open;
    }
    const sessionId = batchRecords[0]?.sessionId;
    if (sessionId === undefined) {
      return null;
    }
    return await sessions.findById(sessionId);
  }

  return {
    async readProgress(): Promise<SupervisorProgress> {
      const batches: OrgatexBatchSummary[] = await orgatex.getAllBatches();

      const shown = batches.filter((batch) =>
        isProgressBatchStatus(batch.status),
      );

      const rows = [];
      for (const batch of shown) {
        const batchRecords = await records.findByBatchId(batch.batchId);
        const session = await readSession(batch.batchId, batchRecords);
        rows.push(
          progressOfBatch({
            batch: {
              batchId: batch.batchId,
              orderNumber: batch.orderNumber,
              machine: batch.machine,
              shade: batch.shade,
              status: batch.status,
              componentCount: batch.componentCount,
            },
            session,
            records: batchRecords,
            writeback: await readWriteback(batch.batchId),
          }),
        );
      }

      return { batches: rows };
    },

    async readReport(input: LocalDateRangeInput): Promise<SupervisorReport> {
      const range = localDateRange(input, timeZone);

      const rangeRecords = await records.findWithinRange(range.from, range.to);
      const auditEvents = await audit.query({
        type: "OVERRIDE",
        from: range.from,
        to: range.to,
        limit: REPORT_AUDIT_LIMIT,
      });

      return buildReport(
        { records: rangeRecords, auditEvents },
        { from: input.from, to: input.to },
      );
    },
  };
}
