import { AppError } from "@weighingms/shared";

/**
 * The typed failures of the batch selection, so a caller can tell the refusals apart.
 *
 * The eligibility reason is carried in the details, because the operator is shown the same text the queue shows
 * on a disabled row. The other refusals carry nothing the caller has to interpret: the message says it all.
 */

/** Another batch is already open. The open one is not changed. */
export function batchAlreadySelected(batchId: string): AppError {
  return new AppError(
    "BATCH_ALREADY_SELECTED",
    "Another batch is already selected",
    { status: 409, details: { batchId } },
  );
}

/** The recipe did not arrive within the budget. */
export function recipeNotLoaded(batchId: string, reason: string): AppError {
  return new AppError("RECIPE_NOT_LOADED", "The recipe could not be loaded", {
    status: 504,
    details: { batchId, reason },
  });
}
