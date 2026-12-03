import type { Quantity } from "@weighingms/shared";

/**
 * The OrgaTEX adapter's own business types.
 *
 * Every quantity is a whole number of milligrams (ADR-1) and no type here carries a unit, because the station
 * has exactly one unit. A caller cannot tell whether a component arrived in grams or kilograms, and that is
 * the point of the adapter: the outside system's wire format stops here.
 */

export type OrgatexComponentKind = "DYE" | "AUXILIARY";

/**
 * The outside system's own vocabulary for a batch's state.
 *
 * The vocabulary is not closed: the outside system may add states. The station treats any state it does not
 * know as not selectable, rather than failing.
 */
export type OrgatexBatchStatus =
  "QUEUED" | "RELEASED" | "WEIGHING" | "WEIGHED" | (string & {});

/** One weighed component of a recipe. */
export interface OrgatexComponent {
  position: number;
  code: string;
  name: string;
  kind: OrgatexComponentKind;
  /** The quantity to weigh. */
  target: Quantity;
  /** The permitted deviation around the target. */
  tolerance: Quantity;
  lotNumber: string;
}

/** What the station knows about a batch without fetching its recipe. */
export interface OrgatexBatchSummary {
  batchId: string;
  orderNumber: string;
  machine: string;
  fabricDescription: string;
  shade: string;
  componentCount: number;
  /** The outside system's state for this batch. The station decides what it may work on; see unit 008. */
  status: OrgatexBatchStatus;
}

/** A full recipe: the batch it belongs to and its components in order. */
export interface OrgatexRecipe {
  batchId: string;
  shade: string;
  components: OrgatexComponent[];
}
