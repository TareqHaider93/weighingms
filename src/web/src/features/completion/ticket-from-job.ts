import type {
  PrintJob,
  PrintResult,
  TicketSummary,
} from "../../api/completion";
import type { TextReader } from "../../text/use-text";
import { ticketWeight } from "./completion-format";

/**
 * The longest component name the printed label shows.
 *
 * It is the API's own `MAX_COMPONENT_NAME_LENGTH`, and it is repeated here because the preview is
 * built by the screen from the job the printer was sent. A preview that showed the full name where
 * the label showed a truncated one would be a screen that argues with the printer.
 */
const MAX_COMPONENT_NAME_LENGTH = 24;

/** The longest override reason the printed line shows. The API's own limit. */
const MAX_OVERRIDE_REASON_LENGTH = 64;

/**
 * Shortens a text for the printed label.
 *
 * The shortened text ends with an ellipsis, so a truncated name is never mistaken for a complete
 * one. The result is exactly `maxLength` characters long: the ellipsis takes one of them.
 */
function truncateForDisplay(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

/**
 * The status line of a ticket.
 *
 * **It is the API's own rule, applied to the same data, and the words come from the text table.**
 * With an override the line names the override's reason and nothing else; without one it says the
 * batch was within tolerance. The line must never lie — it is the line on the label that travels to
 * the machine.
 */
function statusLineFor(
  override: TicketSummary["override"],
  text: TextReader,
): string {
  if (override === undefined) {
    return text.t("completion.statusLine.allWithinTolerance");
  }
  const reason = override.reason.trim();
  return reason === ""
    ? text.t("completion.statusLine.override")
    : text.tf("completion.statusLine.overrideWithReason", { reason });
}

/**
 * Builds the ticket of a print job, as the screen shows it.
 *
 * **The preview is the ticket the printer was sent, rebuilt from the job that holds it.** The job
 * keeps the summary the ticket was built from, and this turns that summary back into the ticket:
 * the same quantities in the same units, the same truncated names, the same status line and the
 * same barcode.
 *
 * **A reprint is marked.** The reprint's job carries `isReprint`, and the status line of a reprint
 * says so, exactly as the label on the container does. A replacement can never be mistaken for the
 * original.
 *
 * It returns null for a job that failed: there is no ticket to show for a print that never
 * happened, and the screen says so in words rather than drawing an empty label.
 */
export function ticketFromJob(
  job: PrintJob,
  text: TextReader,
): PrintResult["ticket"] | null {
  if (job.state !== "PRINTED") {
    return null;
  }

  const summary = job.summary;
  const statusLine = statusLineFor(summary.override, text);
  const line = job.isReprint
    ? text.tf("completion.statusLine.reprint", { line: statusLine })
    : statusLine;

  return {
    batchId: summary.batchId,
    orderNumber: summary.orderNumber,
    machine: summary.machine,
    shade: summary.shade,
    date: summary.date,
    operator: summary.operator,
    statusLine: line,
    barcode: summary.batchId,
    isReprint: job.isReprint,
    ...(summary.batchStatus === undefined
      ? {}
      : { batchStatus: summary.batchStatus }),
    ...(summary.override === undefined
      ? {}
      : {
          override: {
            reason: truncateForDisplay(
              summary.override.reason,
              MAX_OVERRIDE_REASON_LENGTH,
            ),
            authorizedBy: summary.override.authorizedBy,
          },
        }),
    components: summary.components.map((component) => ({
      name: truncateForDisplay(component.name, MAX_COMPONENT_NAME_LENGTH),
      kind: component.kind,
      target: ticketWeight(component.targetMg, component.kind),
      actual: ticketWeight(component.actualMg, component.kind),
    })),
    fullNames: summary.components.map((component) => component.name),
  };
}

/**
 * The ticket of a batch, as the screen shows it.
 *
 * **The newest job wins.** A reprint is a second job under its own key, and it is the one the
 * operator is holding, so the latest job is the ticket that is on the container now.
 *
 * It returns null when the batch has no printed job at all — a batch whose ticket was never
 * printed has no ticket to preview, and the screen says "not printed yet" instead of drawing one.
 */
export function ticketOfBatch(
  jobs: readonly PrintJob[],
  text: TextReader,
): PrintResult["ticket"] | null {
  for (let index = jobs.length - 1; index >= 0; index -= 1) {
    const job = jobs[index];
    if (job === undefined) {
      continue;
    }
    const ticket = ticketFromJob(job, text);
    if (ticket !== null) {
      return ticket;
    }
  }
  return null;
}
