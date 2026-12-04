import type { Quantity } from "@weighingms/shared";

/**
 * The printer adapter's own business types.
 *
 * They speak in business terms: a ticket with quantities in whole milligrams and no wire format. The
 * adapter behind the port may be replaced (the dummy, a real printer, a fake) without any caller changing.
 */

/** A quantity as the station holds it: a whole number of milligrams. */
export interface PrinterQuantity {
  mg: Quantity;
}

/**
 * One component on a ticket: what must be weighed and what was weighed.
 *
 * The kind travels with the component because it decides the unit the quantities are written in when
 * they leave the station: dyes in grams, auxiliaries in kilograms.
 */
export interface PrinterComponent {
  name: string;
  /** The kind of material, which decides the unit of the printed quantities. */
  kind: "DYE" | "AUXILIARY";
  /** The quantity to weigh, in whole milligrams. */
  targetMg: Quantity;
  /** The quantity that was weighed, in whole milligrams. */
  actualMg: Quantity;
}

/** The ticket as the station sends it to the printer. */
export interface PrinterTicket {
  batchId: string;
  orderNumber: string;
  machine: string;
  shade: string;
  /** The date the batch was weighed, as the station states it. */
  date: string;
  /** The name of the operator who weighed the batch. */
  operator: string;
  /** The overall outcome line, which names an override when there is one. */
  statusLine: string;
  /** The barcode the ticket carries. Its value is the batch id. */
  barcode: string;
  /** Whether this print is a reprint of a ticket that was already printed. */
  isReprint: boolean;
  components: readonly PrinterComponent[];
}

/** What the printer answered: the job it created and when it printed. */
export interface PrinterPrintResult {
  /** The printer's own id for the print job. */
  jobId: string;
  /** The batch the job belongs to, as the printer saw it. */
  batchId: string;
  /** The time the printer printed. */
  printedAt: Date;
}
