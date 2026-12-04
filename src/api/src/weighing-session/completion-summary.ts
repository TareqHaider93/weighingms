import { AppError } from "@weighingms/shared";

import type { RecordOverride, WeighingRecord } from "./weighing-record";
import type { WeighingSession } from "./weighing-session";

/**
 * The completion summary: the read model over the stored weighing records.
 *
 * The summary is **not** a record of its own. Every number it shows is read from a weighing record
 * that is already in the store, so a restart of the application changes nothing about it and a
 * recipe edited after the weighing does not rewrite it. That is what FR-31 asks for: "all fields
 * shown are derived from stored records".
 *
 * The rule that builds the summary is a **pure function**. It is given the session, the records and
 * the states of the outside systems, and it derives everything it shows. It holds nothing and writes
 * nothing.
 *
 * The summary is the module's own file rather than a part of the aggregate, because it is the read
 * side of the module and the aggregate is the write side. Keeping them apart is what makes it
 * obvious that the summary duplicates nothing.
 */

/** The final status of one component of a finished batch. */
export const SUMMARY_COMPONENT_STATUSES = ["WEIGHED", "OVERRIDDEN"] as const;

export type SummaryComponentStatus =
  (typeof SUMMARY_COMPONENT_STATUSES)[number];

/** Whether a value is a status the summary knows. */
export function isSummaryComponentStatus(
  value: unknown,
): value is SummaryComponentStatus {
  return (SUMMARY_COMPONENT_STATUSES as readonly unknown[]).includes(value);
}

/** One component of a finished batch, as the summary states it. */
export interface SummaryComponent {
  /** The chemical's own id, as the outside system names it. */
  readonly chemicalId: string;
  /** The chemical's name. */
  readonly name: string;
  /** Whether the chemical is a dye or an auxiliary. */
  readonly kind: string;
  /** Where the component sits in the recipe, from 1. */
  readonly sequence: number;
  /** The quantity the recipe asked for, in whole milligrams. */
  readonly targetMg: number;
  /** The quantity that was actually weighed, in whole milligrams. */
  readonly actualMg: number;
  /** The lowest acceptable weight at the time, in whole milligrams. */
  readonly toleranceMinMg: number;
  /** The highest acceptable weight at the time, in whole milligrams. */
  readonly toleranceMaxMg: number;
  /**
   * The component's final status.
   *
   * It is `OVERRIDDEN` when the weighing was accepted on a supervisor's judgement and `WEIGHED`
   * when it was accepted on its weight.
   */
  readonly status: SummaryComponentStatus;
  /**
   * The supervisor's authorisation, or null when the weighing was accepted on its weight.
   *
   * This is the field the summary's "all within tolerance" answer is computed from, and the one the
   * ticket's status line is built from.
   */
  readonly override: RecordOverride | null;
}

/** The state of the write-back to the outside system, as the summary shows it. */
export interface SummaryWriteback {
  /** `CONFIRMED` when the outside system took the consumption, `PENDING` when it did not. */
  readonly state: "CONFIRMED" | "PENDING";
  /** When the outside system confirmed the write-back. Null while it is still pending. */
  readonly confirmedAt: string | null;
  /** Why the write-back is pending, when it is. */
  readonly failureReason: string | null;
}

/** The state of the print, as the summary shows it. */
export interface SummaryPrint {
  /** `PRINTED` when the ticket was printed, `FAILED` when it was not. */
  readonly state: "PRINTED" | "FAILED";
  /** When the printer printed the ticket. Null when it did not. */
  readonly printedAt: string | null;
  /** Why the print failed, when it did. */
  readonly failureReason: string | null;
}

/** The completion summary of a finished batch. */
export interface CompletionSummary {
  /** The batch the summary is about. */
  readonly batchId: string;
  /** The session the weighing happened in. */
  readonly sessionId: string;
  /** The recipe the components were weighed against. */
  readonly recipeId: string;
  /** That recipe's name. */
  readonly recipeName: string;
  /** The components, in recipe order. */
  readonly components: readonly SummaryComponent[];
  /** The total that was dispensed, in whole milligrams. */
  readonly totalDispensedMg: number;
  /** When the session was opened, as an ISO timestamp. */
  readonly startedAt: string;
  /** When the batch was completed, as an ISO timestamp. */
  readonly completedAt: string;
  /** How long the weighing took, in milliseconds. */
  readonly elapsedMs: number;
  /** The operator who weighed the batch. */
  readonly operatorId: string;
  /** That operator's name. */
  readonly operatorName: string;
  /** Every override of the batch, in recipe order. */
  readonly overrides: readonly RecordOverride[];
  /**
   * Whether every component of the batch was accepted on its weight.
   *
   * It is **false** for a batch with an override. A weighing that was accepted on a supervisor's
   * judgement was out of tolerance, and a summary that said "all within tolerance" would be wrong.
   */
  readonly allWithinTolerance: boolean;
  /** The write-back's own state. */
  readonly writeback: SummaryWriteback;
  /** The print's own state. */
  readonly print: SummaryPrint;
}

/** The facts the summary is built from, beyond the session and the records. */
export interface SummaryFacts {
  /** The write-back's state, or null when the batch has no write-back at all. */
  readonly writeback: SummaryWriteback | null;
  /** The print's state, or null when the ticket was never printed. */
  readonly print: SummaryPrint | null;
}

/** The write-back state of a batch that has never been written back. */
export const NO_WRITEBACK: SummaryWriteback = {
  state: "PENDING",
  confirmedAt: null,
  failureReason: null,
};

/** The print state of a batch whose ticket was never printed. */
export const NO_PRINT: SummaryPrint = {
  state: "FAILED",
  printedAt: null,
  failureReason: null,
};

/**
 * A stored record that does not match the session it belongs to.
 *
 * The summary reads the records and the session's own components, and the two have to agree: a
 * component the session calls `OVERRIDDEN` whose record carries no authorisation would be shown as
 * an exception with no exception to show, and a component the session calls `WEIGHED` whose record
 * carries one would hide the exception. A broken store is refused rather than summarised.
 */
export function summaryRecordMismatch(
  sessionId: string,
  chemicalId: string,
  reason: string,
): AppError {
  return new AppError(
    "WEIGHING_RECORD_INVALID",
    "The stored weighing record is not valid",
    {
      status: 500,
      details: { sessionId, chemicalId, reason },
    },
  );
}

/**
 * The status a component's record states.
 *
 * The presence of an authorisation is what makes a record overridden. The record's own `result`
 * stays a measurement — `UNDER`, `ACCEPTABLE` or `OVER` — and says where the weight fell; the
 * authorisation says how the weighing was accepted (ADR-1 of bolt 026).
 */
export function statusOf(record: WeighingRecord): SummaryComponentStatus {
  return record.override === null ? "WEIGHED" : "OVERRIDDEN";
}

/**
 * How far a session's weighing has got: the "n of N" the supervisor's progress view shows.
 *
 * It is the same rule the summary tells, read from the same place: a component is finished when
 * the **store** holds a record for it, and it is finished on its weight or on a supervisor's
 * judgement. The count is therefore derived from the records rather than from the session's own
 * component states, because a component the session calls `WEIGHED` whose record is missing is a
 * broken store, and a progress view that claimed such a component was done would be wrong.
 *
 * The **total** is the recipe the session was opened with: the session's own component list is a
 * snapshot taken when the session started (ADR-3 of bolt 024), so the total does not move while
 * the batch is being weighed and a recipe edited afterwards does not move it either.
 *
 * The function is **pure**, like `buildSummary`: it is given the session and the records, it
 * derives everything it shows, and it holds nothing and writes nothing. It exists because
 * `buildSummary` refuses a session that has not been completed — which is right for a summary of
 * a finished batch, and wrong for the progress of one that is still being weighed.
 */
export function progressOf(
  session: WeighingSession,
  records: readonly WeighingRecord[],
): { readonly weighed: number; readonly total: number } {
  const byChemicalId = new Map<string, WeighingRecord>();
  for (const record of records) {
    byChemicalId.set(record.chemicalId, record);
  }

  // A component is finished when the store holds a record for it. The record's own `override` is
  // what says whether it was accepted on its weight or on a supervisor's judgement, and both
  // count as finished — the same rule `isFinishedComponent` states for the session.
  const weighed = session.components.filter(
    (component) => byChemicalId.get(component.chemicalId) !== undefined,
  ).length;

  return { weighed, total: session.components.length };
}

/**
 * Builds the completion summary of a session from its stored records.
 *
 * The records are the source of truth for everything about the weighing: the target, the actual,
 * the band, the name and the authorisation. The session is the source of truth for the operator and
 * for the two moments — when the weighing started and when it was completed.
 *
 * The components are put in **recipe order**, which is the session's own order, so the summary reads
 * the way the operator weighed.
 */
export function buildSummary(
  session: WeighingSession,
  records: readonly WeighingRecord[],
  facts: SummaryFacts,
): CompletionSummary {
  if (session.status !== "COMPLETED" || session.completedAt === null) {
    throw new AppError(
      "SESSION_NOT_COMPLETED",
      "This weighing session has not been completed",
      {
        status: 409,
        details: { sessionId: session.sessionId, status: session.status },
      },
    );
  }

  const byChemicalId = new Map<string, WeighingRecord>();
  for (const record of records) {
    byChemicalId.set(record.chemicalId, record);
  }

  const components: SummaryComponent[] = session.components.map(
    (component): SummaryComponent => {
      const record = byChemicalId.get(component.chemicalId);
      if (record === undefined) {
        // A finished component always has a record (ADR-4). A component without one means the
        // store is broken, and the summary says so rather than showing a blank row.
        throw summaryRecordMismatch(
          session.sessionId,
          component.chemicalId,
          "the component has no weighing record",
        );
      }
      if (record.override !== null && component.state !== "OVERRIDDEN") {
        throw summaryRecordMismatch(
          session.sessionId,
          component.chemicalId,
          "the record carries an override but the component does not",
        );
      }
      if (record.override === null && component.state === "OVERRIDDEN") {
        throw summaryRecordMismatch(
          session.sessionId,
          component.chemicalId,
          "the component was overridden but the record carries no authorisation",
        );
      }
      return {
        chemicalId: component.chemicalId,
        name: component.name,
        kind: component.kind,
        sequence: component.sequence,
        targetMg: record.targetMg,
        actualMg: record.actualMg,
        toleranceMinMg: record.toleranceMinMg,
        toleranceMaxMg: record.toleranceMaxMg,
        status: statusOf(record),
        override: record.override,
      };
    },
  );

  const overrides = components
    .filter((component) => component.override !== null)
    .map((component) => component.override as RecordOverride);

  const totalDispensedMg = components.reduce(
    (total, component) => total + component.actualMg,
    0,
  );

  const startedAt = Date.parse(session.startedAt);
  const completedAt = Date.parse(session.completedAt);
  // The elapsed time is never negative: a clock that went backwards is a clock that is wrong, and
  // a negative duration on a summary would be nonsense.
  const elapsedMs = Math.max(0, completedAt - startedAt);

  return {
    batchId: session.batchId,
    sessionId: session.sessionId,
    recipeId: records[0]?.recipeId ?? session.batchId,
    recipeName: records[0]?.recipeName ?? session.batchId,
    components,
    totalDispensedMg,
    startedAt: session.startedAt,
    completedAt: session.completedAt,
    elapsedMs,
    operatorId: session.operatorId,
    operatorName: session.operatorName,
    overrides,
    // "All within tolerance" is true exactly when no component was accepted on a judgement.
    allWithinTolerance: overrides.length === 0,
    writeback: facts.writeback ?? NO_WRITEBACK,
    print: facts.print ?? NO_PRINT,
  };
}
