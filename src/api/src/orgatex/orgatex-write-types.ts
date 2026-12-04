import type { Quantity } from "@weighingms/shared";

import type { OrgatexComponentKind } from "./orgatex-types";

/**
 * The OrgaTEX adapter's business types for the write side.
 *
 * As on the read side, every quantity is a whole number of milligrams (ADR-1) and no type here
 * carries a unit: the station has exactly one unit, and the wire format stops at the adapter.
 */

/** The two states the station writes to OrgaTEX. The outside system owns every other state. */
export type OrgatexBatchState = "WEIGHING" | "WEIGHED";

/** One component of a consumption posting: its code and the quantity that was actually weighed. */
export interface OrgatexConsumptionComponent {
  code: string;
  /**
   * What kind of component this is.
   *
   * The outside system states the quantities of dyes in grams and of auxiliaries in kilograms, so
   * the kind decides the unit the actual quantity is written in. It is a fact about the component,
   * not a unit on the quantity: the quantity itself is always milligrams.
   */
  kind: OrgatexComponentKind;
  /** The quantity that was actually weighed. */
  actual: Quantity;
}

/** One consumption posting: the batch, every component of it and the key that makes it idempotent. */
export interface OrgatexConsumption {
  batchId: string;
  components: readonly OrgatexConsumptionComponent[];
  /** The key that makes a repeated posting create no second record. */
  idempotencyKey: string;
}

/** What the outside system answered about a consumption posting. */
export interface OrgatexConsumptionResult {
  /** The outside system's own id for the consumption record. */
  consumptionId: string;
  /** True when the outside system already had this posting and replayed its stored record. */
  isReplay: boolean;
}
