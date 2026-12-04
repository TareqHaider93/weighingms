import type {
  TicketComponent,
  TicketQuantity,
  TicketRequest,
} from "./ticket-request";

/** The heading of the printed ticket. The wording is invented for training (UQ-5). */
export const TICKET_HEADING = "FCI DYEING - WEIGHING TICKET";

/** The marker a reprinted ticket carries on its heading. */
export const REPRINT_MARKER = "REPRINT";

const FIELD_LABELS: ReadonlyArray<readonly [string, string]> = [
  ["BATCH", "batchId"],
  ["ORDER", "orderNumber"],
  ["MACHINE", "machine"],
  ["SHADE", "shade"],
  ["DATE", "date"],
  ["OPER.", "operator"],
];

function pad(label: string, width: number): string {
  return label.padEnd(width, " ");
}

/** A quantity as it is printed: the exact text the caller sent, then the unit. */
function formatQuantity(quantity: TicketQuantity): string {
  return `${quantity.value} ${quantity.unit}`;
}

function formatComponent(component: TicketComponent): string {
  return `${pad(component.name, 16)}${pad(formatQuantity(component.target), 12)}${formatQuantity(component.actual)}`;
}

/**
 * Renders the ticket as plain text, in the field order of the prototype's ticket: a heading, the
 * batch fields, one line per component with its target and actual quantity, the status line, the
 * barcode and the batch id.
 *
 * The rendering is a pure function of the ticket, so the same ticket always prints the same text.
 * The quantities keep their exact text: the printer prints what it is given, and the formatting of
 * a quantity is the WeighingMS API's job.
 *
 * A reprint is marked on the heading, so a replacement can never be mistaken for the original.
 */
export function renderTicket(ticket: TicketRequest): string {
  const heading =
    ticket.isReprint === true
      ? `${REPRINT_MARKER} ${TICKET_HEADING}`
      : TICKET_HEADING;
  const lines: string[] = [heading, "-".repeat(TICKET_HEADING.length)];

  for (const [label, field] of FIELD_LABELS) {
    lines.push(
      `${pad(label, 8)}${ticket[field as keyof TicketRequest] as string}`,
    );
  }

  lines.push("-".repeat(TICKET_HEADING.length));
  lines.push(`${pad("COMPONENT", 16)}${pad("TARGET", 12)}ACTUAL`);

  for (const component of ticket.components) {
    lines.push(formatComponent(component));
  }

  lines.push("-".repeat(TICKET_HEADING.length));
  lines.push(ticket.statusLine);
  lines.push(`[BARCODE] ${ticket.barcode ?? ticket.batchId}`);
  lines.push(ticket.batchId);

  return lines.join("\n");
}
