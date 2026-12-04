import { DummyError } from "../dummy-error";

/** A quantity on the ticket, the way the WeighingMS API sends it: exact decimal text and a unit. */
export interface TicketQuantity {
  value: string;
  unit: string;
}

export interface TicketComponent {
  name: string;
  target: TicketQuantity;
  actual: TicketQuantity;
}

export interface TicketRequest {
  batchId: string;
  orderNumber: string;
  machine: string;
  shade: string;
  date: string;
  operator: string;
  statusLine: string;
  components: TicketComponent[];
  /**
   * The barcode the ticket carries. Its value is the batch id.
   *
   * It is optional: a ticket that was written before the barcode existed still prints, and the
   * renderer falls back to the batch id.
   */
  barcode?: string;
  /**
   * Whether this print is a reprint of a ticket that was already printed.
   *
   * It is optional, and a ticket that does not say is not a reprint.
   */
  isReprint?: boolean;
}

function invalid(message: string): DummyError {
  return new DummyError(400, "INVALID_TICKET", message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readText(
  source: Record<string, unknown>,
  field: string,
  label: string,
): string {
  const value = source[field];
  if (typeof value !== "string" || value.trim() === "") {
    throw invalid(`The ticket needs a ${label}`);
  }
  return value;
}

function readQuantity(
  source: Record<string, unknown>,
  field: string,
  label: string,
): TicketQuantity {
  const value = source[field];
  if (!isRecord(value)) {
    throw invalid(`${label} needs a quantity and a unit`);
  }
  const text = value["value"];
  const unit = value["unit"];
  if (typeof text !== "string" || text.trim() === "") {
    throw invalid(`${label} needs a quantity`);
  }
  if (typeof unit !== "string" || unit.trim() === "") {
    throw invalid(`${label} needs a unit`);
  }
  return { value: text, unit };
}

/**
 * Reads an optional barcode. A ticket without one is not refused: the renderer falls back to the
 * batch id, which is what the barcode's value is anyway.
 */
function readOptionalText(
  source: Record<string, unknown>,
  field: string,
): string | undefined {
  const value = source[field];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw invalid(`The ${field} must be text`);
  }
  return value;
}

/**
 * Reads the reprint flag. A ticket that does not say is not a reprint, so the flag is optional and
 * never refused.
 */
function readOptionalFlag(
  source: Record<string, unknown>,
  field: string,
): boolean | undefined {
  const value = source[field];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw invalid(`The ${field} must be true or false`);
  }
  return value;
}

/**
 * Reads the body of a ticket post. Every field the printed ticket shows is required: a ticket with
 * a missing field is a 400 in the dummy's error format. The quantities keep their exact text, so
 * the printer prints what it is given and never re-formats it.
 */
export function parseTicketRequest(body: unknown): TicketRequest {
  if (!isRecord(body)) {
    throw invalid("The request body must contain the ticket");
  }

  const batchId = readText(body, "batchId", "batch id");
  const orderNumber = readText(body, "orderNumber", "order number");
  const machine = readText(body, "machine", "machine");
  const shade = readText(body, "shade", "shade");
  const date = readText(body, "date", "date");
  const operator = readText(body, "operator", "operator");
  const statusLine = readText(body, "statusLine", "status line");

  const entries = body["components"];
  if (!Array.isArray(entries) || entries.length === 0) {
    throw invalid("The ticket needs a components list");
  }

  const components = entries.map((entry: unknown, index) => {
    const label = `component ${String(index + 1)}`;
    if (!isRecord(entry)) {
      throw invalid(`${label} must be an object`);
    }
    const name = readText(entry, "name", `${label} name`);
    const target = readQuantity(entry, "target", `${label} target`);
    const actual = readQuantity(entry, "actual", `${label} actual`);
    return { name, target, actual };
  });

  const barcode = readOptionalText(body, "barcode");
  const isReprint = readOptionalFlag(body, "isReprint");

  return {
    batchId,
    orderNumber,
    machine,
    shade,
    date,
    operator,
    statusLine,
    components,
    ...(barcode === undefined ? {} : { barcode }),
    ...(isReprint === undefined ? {} : { isReprint }),
  };
}
