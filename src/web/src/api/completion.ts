import type { ApiClient } from "./api-client";

/**
 * The completion, the summary and the ticket, as the API reports them.
 *
 * The types mirror `weighing-session-completion-routes.ts`, `tickets/ticket-routes.ts` and
 * `writeback/writeback-routes.ts` exactly. The UI reads the summary **whole** and renders it: the
 * summary is a read model over the stored weighing records (bolt 026), so it already carries the
 * components, the total, the elapsed time and the "all within tolerance" answer. The UI does not
 * add the components up again and does not decide the tolerance answer for itself.
 *
 * The states are the API's own vocabulary and are deliberately **not** closed for the outside
 * system's batch statuses: an outside system may add a state, and the station must not fail when it
 * does. The write-back's and the print's states, on the other hand, are the station's own, and they
 * are closed.
 */

/** The final status of one component of a finished batch. */
export type SummaryComponentStatus = "WEIGHED" | "OVERRIDDEN";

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
  /** The component's final status. */
  readonly status: SummaryComponentStatus;
  /** The supervisor's authorisation, or null when the weighing was accepted on its weight. */
  readonly override: RecordOverride | null;
}

/** A supervisor's override of one component's weight. */
export interface RecordOverride {
  /** Why the weighing was accepted. */
  readonly reason: string;
  /** Who authorised it. */
  readonly supervisorId: string;
  /** That supervisor's name. */
  readonly supervisorName: string;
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
   * It is **false** for a batch with an override. The UI shows the answer it is given: it does not
   * work the answer out from the components, because the server owns the rule.
   */
  readonly allWithinTolerance: boolean;
  /** The write-back's own state. */
  readonly writeback: SummaryWriteback;
  /** The print's own state. */
  readonly print: SummaryPrint;
}

/** A quantity as it leaves the station: exact decimal text and a unit. */
export interface TicketQuantity {
  readonly value: string;
  readonly unit: string;
}

/** One component of a ticket: the target and what was actually weighed. */
export interface TicketComponent {
  readonly name: string;
  readonly kind: "DYE" | "AUXILIARY";
  readonly target: TicketQuantity;
  readonly actual: TicketQuantity;
}

/** A supervisor's override on a ticket. */
export interface TicketOverride {
  readonly reason: string;
  readonly authorizedBy: string;
}

/** The ticket as the station holds it. */
export interface Ticket {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly shade: string;
  readonly date: string;
  readonly operator: string;
  /** The overall outcome line. It names an override when there is one. */
  readonly statusLine: string;
  /** The barcode the ticket carries. Its value is the batch id. */
  readonly barcode: string;
  /** Whether this ticket is a reprint of a ticket that was already printed. */
  readonly isReprint: boolean;
  /** The batch's own status, when the summary stated one. */
  readonly batchStatus?: string;
  /** The override, when the summary carried one. */
  readonly override?: TicketOverride;
  readonly components: readonly TicketComponent[];
  /** The full names of the components, where the printed name was truncated. */
  readonly fullNames: readonly string[];
}

/** The outcome of a print attempt, as the operator sees it. */
export interface PrintResult {
  readonly batchId: string;
  /** The state of the print job. */
  readonly state: "PRINTED" | "FAILED";
  /** The key the job was made under. Safe to show: it carries nothing but a digest. */
  readonly idempotencyKey: string;
  /** Whether this job was a reprint. */
  readonly isReprint: boolean;
  /** The printer's own id for the job, when the printer answered. */
  readonly printerJobId?: string;
  /** The time the printer printed, when it did. */
  readonly printedAt?: string;
  /** Why the print failed, when it did. */
  readonly failureReason?: string;
  /** The ticket as it was sent, so the panel can show what was printed. */
  readonly ticket: Ticket;
}

/** The outcome of a write-back attempt, as the operator sees it. */
export interface WritebackResult {
  readonly batchId: string;
  /** `CONFIRMED` when the outside system took the consumption, `PENDING` when it did not. */
  readonly state: "CONFIRMED" | "PENDING";
  /** When the outside system confirmed the write-back. Null while it is still pending. */
  readonly confirmedAt: string | null;
  /** The key the posting was made under. Safe to show: it carries nothing but a digest. */
  readonly idempotencyKey: string;
  /** Why the write-back is pending, when it is. */
  readonly failureReason?: string;
}

/**
 * The summary of a finished batch, read from the stored records.
 *
 * It is found through the records of the batch, so it works for a batch the reader never opened a
 * session for — which is what makes the review of a completed batch possible.
 */
export async function readBatchSummary(
  client: ApiClient,
  batchId: string,
): Promise<CompletionSummary> {
  return await client.get<CompletionSummary>(
    `/weighing-session/batches/${encodeURIComponent(batchId)}/summary`,
  );
}

/**
 * One print job of a batch, as the API keeps it.
 *
 * The job carries the **summary the ticket was built from**, so a reader can rebuild the very
 * ticket that was printed — the same quantities, the same status line, the same barcode — without
 * the API having to keep a second copy of it.
 */
export interface PrintJob {
  /** The key that made the print idempotent. */
  readonly idempotencyKey: string;
  /** The batch the job belongs to. */
  readonly batchId: string;
  /** Whether the job printed. */
  readonly state: "PRINTED" | "FAILED";
  /** Whether the job is a reprint of a ticket that was already printed. */
  readonly isReprint: boolean;
  /** When the printer printed the ticket. */
  readonly printedAt?: string;
  /** Why the print failed, when it did. */
  readonly failureReason?: string;
  /** The summary the ticket was built from. */
  readonly summary: TicketSummary;
}

/** The plain summary a ticket is built from, as the API keeps it. */
export interface TicketSummary {
  /** The batch the ticket is about. */
  readonly batchId: string;
  /** The production order the batch belongs to. */
  readonly orderNumber: string;
  /** The machine the batch is for. */
  readonly machine: string;
  /** The shade the batch is for. */
  readonly shade: string;
  /** The date the batch was weighed. */
  readonly date: string;
  /** The operator who weighed the batch. */
  readonly operator: string;
  /** The batch's own status, when the station knew one. */
  readonly batchStatus?: string;
  /** The components of the batch, with their target and their actual in milligrams. */
  readonly components: readonly {
    readonly name: string;
    readonly kind: "DYE" | "AUXILIARY";
    readonly targetMg: number;
    readonly actualMg: number;
  }[];
  /** The override on the batch, when there was one. */
  readonly override?: {
    readonly reason: string;
    readonly authorizedBy: string;
  };
}

/** The print jobs of a batch, as the API reports them. */
export interface BatchPrintJobs {
  /** The batch the jobs belong to. */
  readonly batchId: string;
  /** The jobs, oldest first. */
  readonly printJobs: readonly PrintJob[];
}

/**
 * Reads the print jobs of a batch.
 *
 * **The ticket preview needs this.** The summary says whether the ticket was printed, but it does
 * not carry the ticket itself: the preview is built from the job the printer was sent, and the job
 * is what holds it. Without this read the preview would say "not printed yet" beside a summary that
 * says it was.
 */
export async function readBatchPrintJobs(
  client: ApiClient,
  batchId: string,
): Promise<BatchPrintJobs> {
  return await client.get<BatchPrintJobs>(
    `/tickets/${encodeURIComponent(batchId)}`,
  );
}

/**
 * Prints the ticket of a batch.
 *
 * The route is idempotent under the session's own key, so a double press is one print job: a job
 * that already printed is returned as it is, and a job that failed is printed again.
 */
export async function printTicket(
  client: ApiClient,
  batchId: string,
): Promise<PrintResult> {
  return await client.post<PrintResult>(
    `/tickets/${encodeURIComponent(batchId)}/retry`,
  );
}

/**
 * Prints a replacement for a ticket that was lost.
 *
 * A reprint is deliberately a second job under a different key, and it carries the reprint marker so
 * a replacement can never be mistaken for the original on the container.
 */
export async function reprintTicket(
  client: ApiClient,
  batchId: string,
): Promise<PrintResult> {
  return await client.post<PrintResult>(
    `/tickets/${encodeURIComponent(batchId)}/reprint`,
  );
}

/**
 * Retries a pending write-back.
 *
 * The retry repeats the **stored** posting under the **stored** key, so the outside system sees a
 * posting it already knows and creates no second record.
 */
export async function retryWriteback(
  client: ApiClient,
  batchId: string,
): Promise<WritebackResult> {
  return await client.post<WritebackResult>(
    `/writeback/batches/${encodeURIComponent(batchId)}/retry`,
  );
}
