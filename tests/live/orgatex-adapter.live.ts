import { createOrgatexClient } from "../../src/api/src/orgatex/orgatex-client";

/**
 * A manual check of the OrgaTEX adapter against a running Dummy OrgaTEX.
 *
 * It is a script rather than a test, because it needs a live process on port 4100. Run it with the dummy
 * already up:
 *
 *     pnpm --filter @weighingms/api dummy:start
 *     npx tsx tests/live/orgatex-adapter.live.ts
 *
 * It is deliberately not part of `pnpm test`: the unit suite covers the adapter against a fake server, and
 * this script is the check against the real wire format.
 */

const baseUrl = process.env["ORGTEX_BASE_URL"] ?? "http://localhost:4100";

const orgatex = createOrgatexClient({ baseUrl });

const batches = await orgatex.getReleasedBatches();
console.log(`released batches: ${batches.length.toString()}`);
for (const batch of batches) {
  console.log(
    `  ${batch.batchId} ${batch.orderNumber} ${batch.machine} ${batch.fabricDescription} ${batch.shade} components=${batch.componentCount.toString()}`,
  );
}

const recipe = await orgatex.getRecipe(batches[0]?.batchId ?? "B-24187");
console.log(`recipe ${recipe.batchId} (${recipe.shade}):`);
for (const component of recipe.components) {
  console.log(
    `  ${component.position.toString()}. ${component.code} ${component.name} target=${component.target.toString()}mg tolerance=${component.tolerance.toString()}mg kind=${component.kind} lot=${component.lotNumber}`,
  );
}

const unreachable = createOrgatexClient({ baseUrl: "http://127.0.0.1:1" });
try {
  await unreachable.getReleasedBatches();
  console.log("ERROR: the unreachable call did not throw");
} catch (error) {
  console.log(
    "unreachable:",
    error instanceof Error ? `${error.name}: ${error.message}` : String(error),
  );
}
