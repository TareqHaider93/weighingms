import { readFileSync, writeFileSync } from "node:fs";

import { quantityFromDecimal } from "../../src/shared/src/weighing-rules/quantity";
import { createOrgatexClient } from "../../src/api/src/orgatex/orgatex-client";
import { createLogger } from "../../src/api/src/logging/logger";
import { createWritebackService } from "../../src/api/src/writeback/writeback-service";
import { InMemoryPendingWritebackRepository } from "../../src/api/src/writeback/testing/in-memory-pending-writeback-repository";
import { InMemoryWritebackConfirmationRepository } from "../../src/api/src/writeback/testing/in-memory-writeback-confirmation-repository";

/**
 * A manual check of the write-back against a running Dummy OrgaTEX.
 *
 * It is a script rather than a test, because it needs a live process. Run it with the dummy already up:
 *
 *     pnpm --filter @weighingms/api dummy:start
 *     npx tsx tests/live/writeback.live.ts
 *
 * The first half proves the happy path: the status moves to WEIGHING, the consumption is posted
 * once, and posting the same completion again creates no second record. The second half proves the
 * outage path: the pending item is written to a file, so the process can be stopped while the
 * outside system is down and started again when it is back.
 *
 *     npx tsx tests/live/writeback.live.ts down
 *     npx tsx tests/live/writeback.live.ts up
 *
 * It is deliberately not part of `pnpm test`: the unit suite covers the write-back against a fake
 * server, and this script is the check against the real wire format.
 */

const baseUrl = process.env["ORGTEX_BASE_URL"] ?? "http://localhost:4100";
const phase = process.argv[2] ?? "happy";
const stateFile = process.env["WRITEBACK_STATE_FILE"] ?? "writeback-state.json";
const BATCH_ID = "B-24187";

const orgatex = createOrgatexClient({ baseUrl, timeoutMs: 1_000 });
const pending = new InMemoryPendingWritebackRepository();
const service = createWritebackService({
  orgatex,
  pending,
  confirmations: new InMemoryWritebackConfirmationRepository(),
  logger: createLogger({ level: "error", nodeEnv: "test" }),
  clock: { now: () => new Date() },
});

/** The five components of B-24187, with the actual weights of a finished weighing. */
const COMPONENTS = [
  {
    code: "DYE-1180",
    kind: "DYE" as const,
    actualMg: quantityFromDecimal("1240.0", "g"),
  },
  {
    code: "DYE-2204",
    kind: "DYE" as const,
    actualMg: quantityFromDecimal("386.0", "g"),
  },
  {
    code: "DYE-4471",
    kind: "DYE" as const,
    actualMg: quantityFromDecimal("94.0", "g"),
  },
  {
    code: "AUX-0101",
    kind: "AUXILIARY" as const,
    actualMg: quantityFromDecimal("24.000", "kg"),
  },
  {
    code: "AUX-0107",
    kind: "AUXILIARY" as const,
    actualMg: quantityFromDecimal("9.600", "kg"),
  },
];

async function readConsumption(batchId: string): Promise<{
  components: unknown[];
  idempotencyKey: string;
}> {
  const response = await fetch(`${baseUrl}/api/batches/${batchId}/consumption`);
  return (await response.json()) as {
    components: unknown[];
    idempotencyKey: string;
  };
}

async function readBatch(batchId: string): Promise<{ status: string }> {
  const response = await fetch(`${baseUrl}/api/batches/${batchId}`);
  return (await response.json()) as { status: string };
}

async function happyPath(): Promise<void> {
  console.log("--- the status moves to WEIGHING");
  await service.updateBatchStatus(BATCH_ID, "WEIGHING");
  console.log("the outside system says:", (await readBatch(BATCH_ID)).status);

  console.log("--- the consumption is posted");
  const first = await service.postConsumption("session-live", {
    batchId: BATCH_ID,
    components: COMPONENTS,
  });
  console.log(JSON.stringify(first));
  const record = await readConsumption(BATCH_ID);
  console.log(
    "the outside system holds",
    record.components.length,
    "components",
  );

  console.log("--- the same completion is posted again");
  const second = await service.postConsumption("session-live", {
    batchId: BATCH_ID,
    components: COMPONENTS,
  });
  console.log(JSON.stringify(second));
  const after = await readConsumption(BATCH_ID);
  console.log(
    "the outside system still holds",
    after.components.length,
    "components",
  );
  console.log(
    "the key is the same:",
    after.idempotencyKey === first.idempotencyKey,
  );

  console.log("--- the status moves to WEIGHED");
  await service.updateBatchStatus(BATCH_ID, "WEIGHED");
  console.log("the outside system says:", (await readBatch(BATCH_ID)).status);
}

async function outagePath(): Promise<void> {
  console.log("--- the outside system is unreachable");
  const result = await service.postConsumption("session-outage", {
    batchId: BATCH_ID,
    components: COMPONENTS,
  });
  console.log(JSON.stringify(result));
  const items = await pending.list();
  console.log("the pending store holds", items.length, "item");
  writeFileSync(stateFile, JSON.stringify(items), "utf8");
}

async function recoveryPath(): Promise<void> {
  console.log("--- the outside system is back");
  const items = JSON.parse(readFileSync(stateFile, "utf8")) as {
    batchId: string;
    sessionId: string;
    components: typeof COMPONENTS;
    idempotencyKey: string;
    failureReason: string;
    failedAt: string;
    attempts: number;
  }[];
  for (const item of items) {
    await pending.save({ ...item, failedAt: new Date(item.failedAt) });
  }
  console.log("the pending store holds", (await pending.list()).length, "item");

  console.log("--- Retry is pressed");
  const retried = await service.retryPending(BATCH_ID);
  console.log(JSON.stringify(retried));
  console.log("the pending store holds", (await pending.list()).length, "item");
  const record = await readConsumption(BATCH_ID);
  console.log(
    "the outside system holds",
    record.components.length,
    "components",
  );

  console.log("--- Retry is pressed a second time");
  try {
    await service.retryPending(BATCH_ID);
    console.log("ERROR: the retry of a confirmed write-back did not fail");
  } catch (error) {
    console.log(
      "the retry was refused:",
      error instanceof Error ? error.message : "unknown reason",
    );
  }
}

const phases: Record<string, () => Promise<void>> = {
  happy: happyPath,
  down: outagePath,
  up: recoveryPath,
};

const run = phases[phase];
if (!run) {
  console.error(`unknown phase "${phase}": use happy, down or up`);
  process.exitCode = 1;
} else {
  await run();
}
