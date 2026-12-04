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

  return {
    batchId,
    orderNumber,
    machine,
    shade,
    date,
    operator,
    statusLine,
    components,
  };
}
