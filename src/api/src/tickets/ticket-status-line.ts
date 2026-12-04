import type { TicketOverride } from "./ticket-types";

/**
 * The status line of a ticket: one line that says how the batch was accepted.
 *
 * It is a rule of its own, kept apart from the builder, because it is the line that must never lie:
 * "ALL WITHIN TOLERANCE" is only true when every component was within tolerance. A batch that was
 * accepted on a supervisor's override is not within tolerance, and a ticket that said it was would
 * be wrong on the container that travels to the machine.
 */

/** The line of a batch whose components were all weighed within their tolerance. */
export const ALL_WITHIN_TOLERANCE = "ALL WITHIN TOLERANCE";

/** The prefix of a line that names an override. */
export const OVERRIDE_PREFIX = "OVERRIDE";

/**
 * Builds the status line.
 *
 * With an override the line names the override's reason and nothing else: the label is short, and the
 * full authorisation detail travels in the ticket's data for the panel to show.
 */
export function statusLineFor(override: TicketOverride | undefined): string {
  if (override === undefined) {
    return ALL_WITHIN_TOLERANCE;
  }
  const reason = override.reason.trim();
  return reason === "" ? OVERRIDE_PREFIX : `${OVERRIDE_PREFIX}: ${reason}`;
}
