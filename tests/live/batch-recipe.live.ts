import { createBatchQueueService } from "../../src/api/src/batches/batch-queue-service";
import {
  createBatchSelectionService,
  RECIPE_LOAD_BUDGET_MS,
} from "../../src/api/src/batches/batch-selection";
import { createOrgatexClient } from "../../src/api/src/orgatex/orgatex-client";

/**
 * A manual check of the batch selection and the recipe against a running Dummy OrgaTEX.
 *
 * It is a script rather than a test, because it needs a live process on port 4100. Run it with the dummy
 * already up:
 *
 *     pnpm --filter @weighingms/api dummy:start
 *     npx tsx tests/live/batch-recipe.live.ts
 *
 * It is deliberately not part of `pnpm test`: the unit suite covers the selection against a fake adapter,
 * and this script is the check against the real wire format — in particular the three-second budget of
 * NFR-02, which can only be measured against a running outside system.
 */

const baseUrl = process.env["ORGTEX_BASE_URL"] ?? "http://localhost:4100";

const orgatex = createOrgatexClient({ baseUrl });
const queue = createBatchQueueService({ orgatex });
const selection = createBatchSelectionService({
  orgatex,
  queue,
  clock: { now: () => Date.now() },
});

/** Whether the recipe arrived inside NFR-02's three seconds. */
console.log(`budget: ${RECIPE_LOAD_BUDGET_MS.toString()} ms`);

// The selection by touch: the batch is found, its eligibility is checked and its recipe is read.
const touched = await selection.selectBatch("B-24187");
const insideTheBudget = touched.recipeLoadedInMs <= RECIPE_LOAD_BUDGET_MS;
console.log(
  `select by touch: ${touched.batch.batchId} ${touched.batch.orderNumber} ${touched.batch.machine} ${touched.batch.fabricDescription} shade=${touched.batch.shade} status=${touched.batch.status}`,
);
console.log(
  `  recipe ${touched.recipe.batchId} (${touched.recipe.shade}) with ${touched.recipe.components.length.toString()} components, loaded in ${touched.recipeLoadedInMs.toString()} ms`,
);
for (const component of touched.recipe.components) {
  console.log(
    `    ${component.sequence.toString()}. ${component.chemicalId} ${component.name} target=${component.targetMg.toString()} ${component.unit} tolerance=${component.toleranceMg.toString()} ${component.unit} lot=${component.proposedLot}`,
  );
}
console.log(
  `  inside the three-second budget: ${insideTheBudget ? "yes" : "NO"}`,
);

// The selection by scan: the same batch, because the code on the card is the batch id. The scan is
// refused here, because B-24187 is already open — which is the rule the story asks for.
const scanned = await selection.handleScan({
  eventId: "live-1",
  type: "BATCH_CARD",
  code: "B-24187",
  scannedAt: new Date().toISOString(),
});
console.log(
  `scan of the open batch: ${scanned.outcome}${scanned.reason === undefined ? "" : ` (${scanned.reason})`}`,
);

// The selection by scan of another batch: refused, and the open selection does not change.
const other = await selection.handleScan({
  eventId: "live-2",
  type: "BATCH_CARD",
  code: "B-24190",
  scannedAt: new Date().toISOString(),
});
console.log(
  `scan of another batch while one is open: ${other.outcome}${other.reason === undefined ? "" : ` (${other.reason})`}`,
);
console.log(
  `  the open selection is still: ${selection.getSelection()?.batch.batchId ?? "none"}`,
);

// The scan of a label that is not a batch card: ignored, because what it means is another unit's business.
const ignored = await selection.handleScan({
  eventId: "live-3",
  type: "DYESTUFF_BARCODE",
  code: "DYE-1180",
  scannedAt: new Date().toISOString(),
});
console.log(`scan of a dyestuff barcode: ${ignored.outcome}`);

// The recipe on its own, for a caller that wants to read it without selecting the batch.
const read = await selection.getRecipe("B-24190");
console.log(
  `recipe of B-24190 on its own: ${read.components.length.toString()} components, and nothing is selected: ${selection.getSelection() === null ? "yes" : "no"}`,
);

// A batch that may not be started: refused, with the reason the queue shows.
try {
  await selection.selectBatch("B-24188");
  console.log("ERROR: the ineligible batch was selected");
} catch (error) {
  console.log(
    `select of a queued batch: refused with ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
}

// A batch the outside system does not know: refused.
try {
  await selection.selectBatch("B-99999");
  console.log("ERROR: the unknown batch was selected");
} catch (error) {
  console.log(
    `select of an unknown batch: refused with ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
}

if (!insideTheBudget) {
  console.log(
    `ERROR: the recipe took longer than ${RECIPE_LOAD_BUDGET_MS.toString()} ms`,
  );
  process.exitCode = 1;
}
