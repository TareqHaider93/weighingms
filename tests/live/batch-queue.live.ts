import { createBatchQueueService } from "../../src/api/src/batches/batch-queue-service";
import { createOrgatexClient } from "../../src/api/src/orgatex/orgatex-client";

/**
 * A manual check of the batch queue against a running Dummy OrgaTEX.
 *
 * It is a script rather than a test, because it needs a live process on port 4100. Run it with the dummy
 * already up:
 *
 *     pnpm --filter @weighingms/api dummy:start
 *     npx tsx tests/live/batch-queue.live.ts
 *
 * It is deliberately not part of `pnpm test`: the unit suite covers the queue against a fake adapter, and
 * this script is the check against the real wire format.
 */

const baseUrl = process.env["ORGTEX_BASE_URL"] ?? "http://localhost:4100";

const orgatex = createOrgatexClient({ baseUrl });
const queue = createBatchQueueService({ orgatex });

const listing = await queue.listBatches();
console.log(`batches: ${listing.batches.length.toString()}`);
for (const batch of listing.batches) {
  console.log(
    `  ${batch.batchId} ${batch.orderNumber} ${batch.machine} ${batch.fabricDescription} ${batch.shade} components=${batch.componentCount.toString()} status=${batch.status} selectable=${batch.selectable.toString()}${batch.reason === undefined ? "" : ` reason="${batch.reason}"`}`,
  );
}

for (const batch of listing.batches) {
  try {
    await queue.assertStartable(batch.batchId);
    console.log(`start ${batch.batchId}: allowed`);
  } catch (error) {
    console.log(
      `start ${batch.batchId}: refused with ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

const unreachable = createBatchQueueService({
  orgatex: createOrgatexClient({ baseUrl: "http://127.0.0.1:1" }),
});
try {
  await unreachable.listBatches();
  console.log("ERROR: the unreachable call did not throw");
} catch (error) {
  console.log(
    "unreachable:",
    error instanceof Error ? `${error.name}: ${error.message}` : String(error),
  );
}
