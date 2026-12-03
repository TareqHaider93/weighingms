import type { OrgatexBatchSummary, OrgatexRecipe } from "./orgatex-types";

/**
 * The port the rest of the station codes against. It speaks business terms only: no wire format, no units,
 * no status codes. The adapter behind it may be replaced (the real OrgaTEX, the dummy, a fake) without any
 * caller changing.
 */
export interface OrgatexPort {
  /** Every batch the outside system knows, with its status. The station decides what it may work on. */
  getAllBatches(): Promise<OrgatexBatchSummary[]>;
  /** The batches the outside system says are released, and which the station may therefore work on. */
  getReleasedBatches(): Promise<OrgatexBatchSummary[]>;
  /** The full recipe of one batch. */
  getRecipe(batchId: string): Promise<OrgatexRecipe>;
}
