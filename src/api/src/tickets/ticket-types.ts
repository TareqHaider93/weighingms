import type { Quantity } from "@weighingms/shared";

/**
 * The station's own ticket types.
 *
 * They are the plain summary the ticket is built from and the ticket that comes out. Nothing here
 * knows about the printer's wire format: the adapter translates at the boundary.
 */

/** A quantity as it leaves the station: exact decimal text and a unit. */
export interface TicketQuantity {
  value: string;
  unit: string;
}

/**
 * One component of a ticket: the target and what was actually weighed.
 *
 * The kind travels with the component because it decides the unit the quantities are written in when
 * they leave the station: dyes in grams, auxiliaries in kilograms.
 */
export interface TicketComponent {
  name: string;
  kind: "DYE" | "AUXILIARY";
  target: TicketQuantity;
  actual: TicketQuantity;
}

/**
 * A supervisor's override of one component's weight.
 *
 * It is the fact that a weighing was accepted on a judgement rather than on its weight, which is
 * exactly what the status line must not hide.
 */
export interface TicketOverride {
  /** Why the weighing was accepted. The operator sees this. */
  reason: string;
  /** Who authorised it. */
  authorizedBy: string;
}

/**
 * The plain summary the ticket is built from.
 *
 * It is deliberately plain: no session, no aggregate and no clock. The date and the operator's name
 * travel in it, so the builder is a pure function and can be tested without any of the station's
 * machinery.
 */
export interface TicketSummary {
  batchId: string;
  orderNumber: string;
  machine: string;
  shade: string;
  /** The date the batch was weighed, as the station states it. */
  date: string;
  /** The name of the operator who weighed the batch. */
  operator: string;
  /**
   * The batch's own status, when the station knows it. A reprint of a batch whose write-back is still
   * pending shows "PENDING", because that is the truth about the batch.
   */
  batchStatus?: string;
  /** The components, in the order they were weighed. */
  components: readonly TicketSummaryComponent[];
  /** The override on this batch, when there is one. */
  override?: TicketOverride;
}

/** One component as the summary states it: the name, the target and the actual, all in milligrams. */
export interface TicketSummaryComponent {
  name: string;
  kind: "DYE" | "AUXILIARY";
  /** The quantity to weigh, in whole milligrams. */
  targetMg: Quantity;
  /** The quantity that was weighed, in whole milligrams. */
  actualMg: Quantity;
}

/**
 * The ticket as the station holds it.
 *
 * It carries both what is printed and what the panel shows: the truncated name for the label and the
 * full name for the data.
 */
export interface Ticket {
  batchId: string;
  orderNumber: string;
  machine: string;
  shade: string;
  date: string;
  operator: string;
  /** The overall outcome line. It names an override when there is one. */
  statusLine: string;
  /** The barcode the ticket carries. Its value is the batch id. */
  barcode: string;
  /** Whether this ticket is a reprint of a ticket that was already printed. */
  isReprint: boolean;
  /** The batch's own status, when the summary stated one. */
  batchStatus?: string;
  /** The override, when the summary carried one. */
  override?: TicketOverride;
  components: readonly TicketComponent[];
  /** The full names of the components, where the printed name was truncated. */
  fullNames: readonly string[];
}

/** The state of a print attempt. */
export type PrintJobState = "PRINTED" | "FAILED";

/**
 * One print attempt: the printer's answer, kept with the batch.
 *
 * The idempotency key is the job's identity. The same completion printed twice is one job, and a
 * reprint is deliberately a second job under a different key.
 */
export interface PrintJob {
  /** The key that makes the print idempotent. Safe to show: it carries nothing but a digest. */
  idempotencyKey: string;
  batchId: string;
  state: PrintJobState;
  /** Whether this job was a reprint of a ticket that was already printed. */
  isReprint: boolean;
  /** The printer's own id for the job, when the printer answered. */
  printerJobId?: string;
  /** The time the printer printed, when it did. */
  printedAt?: Date;
  /** Why the print failed, when it did. Enough to diagnose without access to the printer. */
  failureReason?: string;
  /** The time the job was made. */
  createdAt: Date;
  /**
   * The summary the ticket was built from.
   *
   * It is kept with the job so a retry and a reprint can rebuild the same ticket without the caller
   * having to produce the summary again.
   */
  summary: TicketSummary;
}
