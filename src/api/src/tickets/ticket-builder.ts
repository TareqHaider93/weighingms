import type { Quantity } from "@weighingms/shared";

import { statusLineFor } from "./ticket-status-line";
import type {
  Ticket,
  TicketComponent,
  TicketQuantity,
  TicketSummary,
  TicketSummaryComponent,
} from "./ticket-types";

/**
 * The ticket builder: a plain summary in, a ticket out.
 *
 * It is a pure function: no clock, no session and no aggregate. Everything it needs is in the
 * summary, which is what makes it exhaustively testable and keeps it independent of the weighing
 * session (unit 009), which will produce the summary.
 */

/**
 * The longest component name the printed label shows.
 *
 * The label's width is invented (UQ-5), so this number is a starting point rather than a fact about
 * the real label. It is wide enough for the real component names, which the dummy's own recipe seeds
 * use, and a longer name is truncated for the print while the full name stays in the ticket's data.
 */
export const MAX_COMPONENT_NAME_LENGTH = 24;

/**
 * The longest override reason the printed line shows.
 *
 * The full reason stays in the ticket's data; the line stays short enough for a label.
 */
export const MAX_OVERRIDE_REASON_LENGTH = 64;

/**
 * Writes a quantity the way it leaves the station: exact decimal text and a unit.
 *
 * The unit follows the kind of the component, because that is how the quantities are stated in the
 * recipe the batch came from: dyes in grams, auxiliaries in kilograms. The text never carries more
 * detail than a milligram, and no floating point is involved in the arithmetic beyond the division
 * that writes the text.
 */
export function ticketQuantity(
  milligrams: Quantity,
  kind: TicketSummaryComponent["kind"],
): TicketQuantity {
  if (kind === "DYE") {
    return { value: (milligrams / 1_000).toFixed(3), unit: "g" };
  }
  return { value: (milligrams / 1_000_000).toFixed(6), unit: "kg" };
}

/**
 * Shortens a text for the printed label.
 *
 * The shortened text ends with an ellipsis, so a truncated name is never mistaken for a complete one.
 * The result is exactly `maxLength` characters long: the ellipsis takes one of them.
 */
export function truncateForDisplay(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

/** The barcode of a batch. Its value is the batch id. */
export function barcodeFor(batchId: string): string {
  return batchId;
}

/**
 * Builds the ticket of a batch.
 *
 * The override, when there is one, is what the status line is built from, so a batch that was
 * accepted on a judgement never claims that every component was within tolerance.
 */
export function buildTicket(summary: TicketSummary): Ticket {
  const components: TicketComponent[] = [];
  const fullNames: string[] = [];

  for (const component of summary.components) {
    components.push({
      name: truncateForDisplay(component.name, MAX_COMPONENT_NAME_LENGTH),
      kind: component.kind,
      target: ticketQuantity(component.targetMg, component.kind),
      actual: ticketQuantity(component.actualMg, component.kind),
    });
    fullNames.push(component.name);
  }

  const override =
    summary.override === undefined
      ? undefined
      : {
          reason: truncateForDisplay(
            summary.override.reason,
            MAX_OVERRIDE_REASON_LENGTH,
          ),
          authorizedBy: summary.override.authorizedBy,
        };

  return {
    batchId: summary.batchId,
    orderNumber: summary.orderNumber,
    machine: summary.machine,
    shade: summary.shade,
    date: summary.date,
    operator: summary.operator,
    statusLine: statusLineFor(override),
    barcode: barcodeFor(summary.batchId),
    isReprint: false,
    ...(summary.batchStatus === undefined
      ? {}
      : { batchStatus: summary.batchStatus }),
    ...(override === undefined ? {} : { override }),
    components,
    fullNames,
  };
}

/**
 * Builds the reprint of a ticket.
 *
 * A reprint is the same ticket with one thing changed: it is marked, so a replacement can never be
 * mistaken for the original on the container.
 */
export function buildReprint(ticket: Ticket): Ticket {
  return {
    ...ticket,
    isReprint: true,
    statusLine: reprintStatusLine(ticket.statusLine),
  };
}

/**
 * The status line of a reprint.
 *
 * The reprint marks itself on the line that carries the outcome, so the marker is on the label's
 * most prominent line and cannot be missed. The outcome itself is kept, because a reprint says the
 * same thing about the batch as the original did.
 */
export function reprintStatusLine(statusLine: string): string {
  return `REPRINT - ${statusLine}`;
}
