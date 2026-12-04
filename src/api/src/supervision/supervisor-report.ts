import type { AuditEvent } from "../audit/audit-event";
import type { WeighingRecord } from "../weighing-session/weighing-record";

/**
 * The supervisor's period report (FR-46): the tolerance failures and the overrides of a chosen
 * date range.
 *
 * The report is built **from the records and the audit events**, as the story's technical note
 * says. The two sources have different jobs, and it is worth being precise about which is which:
 *
 * - **The records are the source of the list.** A record is the self-contained snapshot of one
 *   weighing (bolt 023): it carries the batch, the chemical, the operator, the weight, the result
 *   and the supervisor's authorisation with the reason. Everything the report shows is on it, so
 *   the list never has to be assembled from several places.
 * - **The audit trail is the corroboration.** The `OVERRIDE` event is the immutable record of the
 *   action (bolt 004). An authorisation that the trail does not know about is an **exception in
 *   its own right**: an override happened without leaving an audit event, and that is a gap in the
 *   trail a supervisor needs to see.
 *
 * **The two categories overlap, and that is a fact about the station rather than a flaw in the
 * report.** A plain confirmation writes a record **only** when the weight is `ACCEPTABLE`; an
 * out-of-tolerance weighing is refused at the confirmation gate and can only become a record
 * through an override. So every tolerance failure that exists is also an override.
 *
 * The report therefore counts both and says how they relate, rather than pretending they are two
 * independent lists: the **tolerance failures** are the records whose result is not `ACCEPTABLE`,
 * and the **overrides** are the ones among them that carry an authorisation. A supervisor sees
 * "7 tolerance failures, of which 5 were overridden", not "12 problems".
 */

/** One exception of the period report: a weighing that was out of tolerance. */
export interface SupervisorException {
  /** The record's own id, so the exception can be traced back to the weighing. */
  readonly recordId: string;
  /** The batch the weighing was for. */
  readonly batchId: string;
  /** The chemical that was weighed. */
  readonly chemicalId: string;
  /** That chemical's name. */
  readonly chemicalName: string;
  /** The operator who weighed it. */
  readonly operatorId: string;
  /** That operator's name. */
  readonly operatorName: string;
  /** Where the weight fell: `UNDER` or `OVER`. */
  readonly result: "UNDER" | "OVER";
  /** The weight that was read, in whole milligrams. */
  readonly actualMg: number;
  /** The lowest acceptable weight at the time, in whole milligrams. */
  readonly toleranceMinMg: number;
  /** The highest acceptable weight at the time, in whole milligrams. */
  readonly toleranceMaxMg: number;
  /** The supervisor who authorised the weighing, or null when the trail does not know of one. */
  readonly supervisorId: string | null;
  /** That supervisor's name, or null. */
  readonly supervisorName: string | null;
  /** Why the weighing was accepted, or null when there was no authorisation. */
  readonly reason: string | null;
  /** When the weighing was confirmed, as an ISO timestamp. */
  readonly confirmedAt: string;
  /**
   * Whether the audit trail holds an `OVERRIDE` event for this weighing.
   *
   * It is `false` for an authorisation the trail never saw. That is a gap in the trail, and it is
   * reported rather than hidden.
   */
  readonly audited: boolean;
}

/** The answer of the period report. */
export interface SupervisorReport {
  /** The first day of the range, as the station wrote it. */
  readonly from: string;
  /** The last day of the range, as the station wrote it. Both ends are inclusive. */
  readonly to: string;
  /** How many weighings in the range fell outside the tolerance. */
  readonly toleranceFailureCount: number;
  /** How many of those a supervisor authorised. */
  readonly overrideCount: number;
  /** The exceptions themselves, oldest first. */
  readonly exceptions: readonly SupervisorException[];
  /**
   * How many weighings in the range were accepted on a supervisor's judgement but have **no**
   * audit event for it.
   *
   * A number of zero is the normal case. A number above zero is a gap in the trail.
   */
  readonly unauditedOverrideCount: number;
}

/** Everything the report is built from. */
export interface ReportFacts {
  /** The records confirmed within the range, oldest first. */
  readonly records: readonly WeighingRecord[];
  /** The audit events of the range. The `OVERRIDE` events are the ones that matter. */
  readonly auditEvents: readonly AuditEvent[];
}

/**
 * Whether a record's result is a tolerance failure.
 *
 * `ACCEPTABLE` is not a failure. The record's own `result` is the measurement of where the weight
 * fell, and an out-of-tolerance weighing is one whose result is `UNDER` or `OVER`.
 */
export function isToleranceFailure(record: WeighingRecord): boolean {
  return record.result === "UNDER" || record.result === "OVER";
}

/**
 * The report of a period.
 *
 * The list is the **failures**, oldest first, and the counts say how many of them were
 * overridden. The records are the source of the list; the audit events say which of them left a
 * trail.
 */
export function buildReport(
  facts: ReportFacts,
  range: { readonly from: string; readonly to: string },
): SupervisorReport {
  // The audit trail knows an override by the session it happened in. The records name their
  // session too, so the two can be matched without a second identifier.
  const auditedSessions = new Set(
    facts.auditEvents
      .filter((event) => event.type === "OVERRIDE")
      .map((event) => event.sessionId)
      .filter((sessionId): sessionId is string => sessionId !== undefined),
  );

  const exceptions: SupervisorException[] = [];
  let overrideCount = 0;
  let unauditedOverrideCount = 0;

  // The list is put in order **here**, not left to the order the records arrived in. The report is
  // a pure function of the facts it is given, and two callers giving the same records in a
  // different order must get the same report.
  const failures = facts.records
    .filter(isToleranceFailure)
    .slice()
    .sort(
      (left, right) =>
        Date.parse(left.confirmedAt) - Date.parse(right.confirmedAt) ||
        left.recordId.localeCompare(right.recordId),
    );

  for (const record of failures) {
    const override = record.override;
    const audited = auditedSessions.has(record.sessionId);

    if (override !== null) {
      overrideCount += 1;
      if (!audited) {
        unauditedOverrideCount += 1;
      }
    }

    exceptions.push({
      recordId: record.recordId,
      batchId: record.batchId,
      chemicalId: record.chemicalId,
      chemicalName: record.chemicalName,
      operatorId: record.operatorId,
      operatorName: record.operatorName,
      result: record.result === "UNDER" ? "UNDER" : "OVER",
      actualMg: record.actualMg,
      toleranceMinMg: record.toleranceMinMg,
      toleranceMaxMg: record.toleranceMaxMg,
      supervisorId: override?.supervisorId ?? null,
      supervisorName: override?.supervisorName ?? null,
      reason: override?.reason ?? null,
      confirmedAt: record.confirmedAt,
      audited,
    });
  }

  return {
    from: range.from,
    to: range.to,
    toleranceFailureCount: exceptions.length,
    overrideCount,
    exceptions,
    unauditedOverrideCount,
  };
}
