import type { ApiClient } from "./api-client";

/**
 * The failure-facing calls the station's screens make.
 *
 * The types mirror the API's route files exactly: the scale's status route, the confirmation gate, the
 * write-back's pending list and its retry, and the ticket's print and its retry.
 *
 * **The API's answers about failures are outcomes, not errors.** A write-back that could not be made is
 * answered with `200` and `state: "PENDING"`; a print that failed is answered with `200` and
 * `state: "FAILED"`. The request was valid and the station kept what it needs to try again. A screen
 * that treated either as a failure would show a red banner for a batch that is perfectly fine and merely
 * waiting for the outside system — so the types here keep the two apart.
 *
 * The genuinely failed calls — a scale that cannot be reached, an unreachable station — throw an
 * `ApiError` from the client, and the caller reads the error's **code**.
 */

/** The state of a write-back: confirmed by the outside system, or waiting to be retried. */
export type WritebackState = "PENDING" | "CONFIRMED";

/** The outcome of a write-back, as `POST /writeback/consumption` and the retry route answer it. */
export interface WritebackResult {
  readonly batchId: string;
  readonly state: WritebackState;
  /** When the outside system confirmed it, or null while it is still pending. */
  readonly confirmedAt: string | null;
  /** The key that makes the posting idempotent. Safe to show: it carries nothing but a digest. */
  readonly idempotencyKey: string;
  /** Why it is pending, when it is. Enough to diagnose without access to the outside system. */
  readonly failureReason?: string;
}

/** One pending write-back, as `GET /writeback/pending` answers it. */
export interface PendingWriteback {
  readonly batchId: string;
  readonly state: WritebackState;
  readonly confirmedAt: string | null;
  readonly idempotencyKey: string;
  readonly failureReason?: string;
}

/** The pending write-backs, as the route answers them. */
export interface PendingWritebacks {
  readonly pending: readonly PendingWriteback[];
}

/**
 * The scale's health, as `GET /scales/:scaleId/status` answers it.
 *
 * `isAvailable` and `isCalibrationDue` are the **station's own judgements**, made against the station's
 * own clock. The device's own opinion about its calibration date is extra information rather than the
 * answer, so the UI reads these two and not the device's flag.
 */
export interface ScaleStatus {
  readonly scaleId: string;
  /** Whether the device says the scale is plugged in. */
  readonly isConnected: boolean;
  /** When the scale is next due for calibration, as an ISO timestamp, or null when it has no date. */
  readonly calibrationDueDate: string | null;
  /** Whether the scale is past its calibration due date. */
  readonly isCalibrationDue: boolean;
  /** Whether the scale is still answering. */
  readonly isAvailable: boolean;
  /** Whether the reading the station holds has settled. */
  readonly isStable: boolean;
}

/** Why a confirmation may not go ahead. The API's own vocabulary. */
export const CONFIRMATION_BLOCK_REASONS = [
  "READING_NOT_STABLE",
  "SCALE_UNAVAILABLE",
  "SCALE_OUT_OF_CALIBRATION",
  "READING_NOT_ACCEPTABLE",
] as const;

/** One of the reasons a confirmation may not go ahead. */
export type ConfirmationBlockReason =
  (typeof CONFIRMATION_BLOCK_REASONS)[number];

/** True when the value names one of the gate's reasons. */
export function isConfirmationBlockReason(
  value: unknown,
): value is ConfirmationBlockReason {
  return (
    typeof value === "string" &&
    (CONFIRMATION_BLOCK_REASONS as readonly string[]).includes(value)
  );
}

/**
 * The gate's answer, as `GET /scales/:scaleId/confirmation-gate` and the attempt route answer it.
 *
 * `reasons` carries **every** reason the confirmation may not go ahead, not only the first one. That is
 * the API's rule and the UI shows them all.
 */
export interface ConfirmationGate {
  readonly scaleId: string;
  /** Whether the confirmation may go ahead. */
  readonly canConfirm: boolean;
  /** Why it may not, when it may not. Empty when it may. */
  readonly reasons: readonly ConfirmationBlockReason[];
  /** The message the operator reads. Empty when the confirmation may go ahead. */
  readonly message: string;
  /** The name of the scale, for the message. */
  readonly scaleName?: string;
}

/** The state of a print attempt. */
export type PrintJobState = "PRINTED" | "FAILED";

/** The outcome of a print attempt, as `POST /tickets/print` and the retry route answer it. */
export interface PrintResult {
  readonly batchId: string;
  readonly state: PrintJobState;
  readonly idempotencyKey: string;
  readonly isReprint: boolean;
  /** The printer's own id for the job, when the printer answered. */
  readonly printerJobId?: string;
  /** When the printer printed, when it did. */
  readonly printedAt?: string;
  /** Why the print failed, when it did. Enough to diagnose without access to the printer. */
  readonly failureReason?: string;
  /** The ticket as it was built, whether it printed or not. */
  readonly ticket: Ticket;
}

/** One component of a ticket, as the ticket carries it. */
export interface TicketComponent {
  readonly name: string;
  readonly kind: "DYE" | "AUXILIARY";
  readonly target: { readonly value: string; readonly unit: string };
  readonly actual: { readonly value: string; readonly unit: string };
}

/** The ticket as the station holds it. */
export interface Ticket {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly shade: string;
  readonly date: string;
  readonly operator: string;
  /** The overall outcome line. */
  readonly statusLine: string;
  /** The barcode the ticket carries. */
  readonly barcode: string;
  readonly isReprint: boolean;
  /** The batch's own status, when the summary stated one. */
  readonly batchStatus?: string;
  readonly components: readonly TicketComponent[];
  /** The full names of the components, where the printed name was truncated. */
  readonly fullNames: readonly string[];
}

/** The summary a print is asked for. */
export interface TicketSummary {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly shade: string;
  readonly date: string;
  readonly operator: string;
  readonly components: readonly {
    readonly name: string;
    readonly kind: "DYE" | "AUXILIARY";
    readonly targetMg: number;
    readonly actualMg: number;
  }[];
}

/**
 * Reads the scale's health.
 *
 * A scale that cannot be reached throws an `ApiError` with the code `SCALE_UNAVAILABLE`; the caller
 * reads that code rather than catching a message.
 */
export async function readScaleStatus(
  client: ApiClient,
  scaleId: string,
): Promise<ScaleStatus> {
  return await client.get<ScaleStatus>(
    `/scales/${encodeURIComponent(scaleId)}/status`,
  );
}

/**
 * Asks whether a confirmation may go ahead right now.
 *
 * The route writes nothing, so the browser may ask as often as it likes.
 */
export async function readConfirmationGate(
  client: ApiClient,
  scaleId: string,
): Promise<ConfirmationGate> {
  return await client.get<ConfirmationGate>(
    `/scales/${encodeURIComponent(scaleId)}/confirmation-gate`,
  );
}

/**
 * Attempts a confirmation and reads the verdict.
 *
 * The answer carries the same body as the question, so a refused attempt tells the operator **every**
 * reason it was refused rather than only the first.
 */
export async function attemptConfirmation(
  client: ApiClient,
  scaleId: string,
  body: {
    readonly target?: number;
    readonly tolerance?: number;
    readonly scale?: {
      readonly id: string;
      readonly name?: string;
      readonly capacity: number;
      readonly resolution: number;
      readonly displayDecimals: number;
    };
  } = {},
): Promise<ConfirmationGate> {
  return await client.post<ConfirmationGate>(
    `/scales/${encodeURIComponent(scaleId)}/confirmation-attempt`,
    body,
  );
}

/** Reads the write-backs that are waiting to be retried. */
export async function readPendingWritebacks(
  client: ApiClient,
): Promise<readonly PendingWriteback[]> {
  const answer = await client.get<PendingWritebacks>("/writeback/pending");
  return answer.pending ?? [];
}

/**
 * Retries a pending write-back.
 *
 * The retry repeats the stored posting under the stored idempotency key, so the outside system sees a
 * posting it already knows and no second record appears. A batch with nothing pending is refused with
 * `404 WRITEBACK_NOT_PENDING`.
 */
export async function retryWriteback(
  client: ApiClient,
  batchId: string,
): Promise<WritebackResult> {
  return await client.post<WritebackResult>(
    `/writeback/batches/${encodeURIComponent(batchId)}/retry`,
  );
}

/**
 * Prints a batch's ticket.
 *
 * A printer that is down is answered with `200` and `state: "FAILED"`: the request was valid, the job was
 * kept, and the operator can retry it. A printer that cannot be reached at all throws an `ApiError` with
 * the code `PRINTER_UNAVAILABLE`.
 */
export async function printTicket(
  client: ApiClient,
  summary: TicketSummary,
): Promise<PrintResult> {
  return await client.post<PrintResult>("/tickets/print", summary);
}

/**
 * Prints a batch's ticket again, under the same idempotency key.
 *
 * The retry is the same print attempt and never a second job. A batch with no print job is refused with
 * `404 PRINT_JOB_NOT_FOUND`.
 */
export async function retryPrint(
  client: ApiClient,
  batchId: string,
): Promise<PrintResult> {
  return await client.post<PrintResult>(
    `/tickets/${encodeURIComponent(batchId)}/retry`,
  );
}
