import type { OrgatexBatchStatus } from "../orgatex/orgatex-types";

/**
 * Whether a batch may be started, and why not when it may not.
 *
 * The rule is a pure function of the outside system's status, so it can be tested exhaustively and used by
 * both the queue listing and the start check. The adapter reports the status; the station decides what it may
 * work on.
 */

/** A batch that can be started has no reason; one that cannot carries the text the operator sees. */
export interface Eligibility {
  selectable: boolean;
  reason?: string;
}

const SELECTABLE: Eligibility = { selectable: true };

/**
 * D-6 and FR-02: only RELEASED and WEIGHING (resume) may be selected. QUEUED is not released yet; WEIGHED
 * opens read-only review, which unit 009 owns, so it is not selectable for weighing here; CANCELLED will
 * not run.
 *
 * A status the station does not know is treated as not selectable. The outside system's vocabulary is not
 * closed, and a new state must not make a batch startable by accident.
 */
export function eligibilityFor(status: OrgatexBatchStatus): Eligibility {
  switch (status) {
    case "RELEASED":
    case "WEIGHING":
      return SELECTABLE;
    case "QUEUED":
      return { selectable: false, reason: "Not released" };
    case "WEIGHED":
      return { selectable: false, reason: "Already weighed" };
    case "CANCELLED":
      return { selectable: false, reason: "Cancelled" };
    default:
      return { selectable: false, reason: "Not available for weighing" };
  }
}
