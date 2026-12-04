import type { ApiClient } from "./api-client";

/**
 * The supervisor's two views, as the API answers them.
 *
 * The types mirror `src/api/src/supervision/supervisor-progress.ts` and
 * `src/api/src/supervision/supervisor-report.ts` exactly: the same field names, the same types, the
 * same closed vocabularies. The station reads what the server decided and derives nothing of its
 * own — the "n of N" and the counts are the server's arithmetic, and a screen that re-derived them
 * would be a second rule that could disagree with the first.
 *
 * **The report's weights carry no unit.** `actualMg`, `toleranceMinMg` and `toleranceMaxMg` are
 * whole milligrams, and the report does not say whether the chemical is a dye (weighed in grams)
 * or an auxiliary (weighed in kilograms) — the report's exception has no `kind`, and this screen
 * does not invent one. The weight is therefore shown in **kilograms**, the station-wide unit (D-1),
 * and the column says so in its own name. See `supervisor-format.ts`.
 */

/** The states the progress view shows. */
export type ProgressBatchStatus = "WEIGHING" | "WEIGHED";

/** The write-back's own state. */
export type ProgressWritebackState = "CONFIRMED" | "PENDING";

/** The write-back's state of one batch, as the progress view shows it. */
export interface ProgressWriteback {
  readonly state: ProgressWritebackState;
  /** When the outside system confirmed the write-back. Null while it is still pending. */
  readonly confirmedAt: string | null;
  /** Why the write-back is pending, when it is. */
  readonly failureReason: string | null;
}

/** One batch of the progress view. */
export interface SupervisorProgressBatch {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly shade: string;
  readonly status: ProgressBatchStatus;
  /** How many of the recipe's components have been weighed. */
  readonly weighed: number;
  /** How many components the recipe asks for. */
  readonly total: number;
  readonly operatorId: string | null;
  readonly operatorName: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly writeback: ProgressWriteback;
}

/** The answer of the progress view. */
export interface SupervisorProgress {
  readonly batches: readonly SupervisorProgressBatch[];
}

/** Where the weight fell. */
export type ExceptionResult = "UNDER" | "OVER";

/** One exception of the period report: a weighing that was out of tolerance. */
export interface SupervisorException {
  readonly recordId: string;
  readonly batchId: string;
  readonly chemicalId: string;
  readonly chemicalName: string;
  readonly operatorId: string;
  readonly operatorName: string;
  /** Where the weight fell. */
  readonly result: ExceptionResult;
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
  /** Whether the audit trail holds an `OVERRIDE` event for this weighing. */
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
   */
  readonly unauditedOverrideCount: number;
}

/**
 * Reads the progress view.
 *
 * A station with no batch in progress answers with an empty list, not an error, so the answer is
 * read as it came. A failed read is not caught here: the flow above this module decides what a
 * failure means, and the two cases — "the station could not be reached" and "the station refused"
 * — are different problems for the person in front of the screen.
 */
export async function readSupervisorProgress(
  client: ApiClient,
): Promise<SupervisorProgress> {
  const progress = await client.get<SupervisorProgress>("/supervisor/progress");
  return { batches: progress.batches ?? [] };
}

/**
 * Reads the period report for a date range.
 *
 * The two dates are **required** and are **inclusive local dates** in the station's own time. They
 * are sent **verbatim**: the range is the server's rule, and a screen that widened, narrowed or
 * re-interpreted it in its own time zone would be answering a different question from the one the
 * supervisor asked.
 *
 * A range the server refuses — an impossible one, or one that is not a pair of calendar days — is
 * refused here too, and the error carries the API's own code. That is deliberate: "you asked for
 * something impossible" must never be shown as "nothing happened in that period".
 */
export async function readSupervisorReport(
  client: ApiClient,
  range: { readonly from: string; readonly to: string },
): Promise<SupervisorReport> {
  const query = `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
  return await client.get<SupervisorReport>(`/supervisor/report${query}`);
}
