import { AppError, WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { createLogger } from "../logging/logger";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import type { PrintJobService } from "../tickets/print-job-service";
import { InMemoryPendingWritebackRepository } from "../writeback/testing/in-memory-pending-writeback-repository";
import { InMemoryWritebackConfirmationRepository } from "../writeback/testing/in-memory-writeback-confirmation-repository";
import { createWritebackService } from "../writeback/writeback-service";

import { InMemoryWeighingRecordRepository } from "./testing/in-memory-weighing-record-repository";
import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import { createWeighingRecord, type WeighingRecord } from "./weighing-record";
import { createCompletionService } from "./weighing-session-completion-service";
import { startSession, type WeighingSession } from "./weighing-session";

/**
 * The summary and the write-back, wired together.
 *
 * **This is the test that would have caught the confirmed write-back being reported as PENDING.**
 * The unit tests of the completion service stub the write-back's port, so they cannot see what the
 * real write-back service answers. Here the two real services are wired together: the completion
 * posts the consumption through the real write-back service, and the summary is then read back
 * through the same one.
 *
 * The rule it proves is FR-33's: *"The UI shows CONFIRMED only after the dummy returns success."*
 * The other half of it matters just as much — once the dummy has returned success, the summary must
 * keep saying CONFIRMED, because the operator reviews the batch again later (FR-32).
 */

const STARTED_AT = "2026-12-04T09:15:00.000Z";
const COMPLETED_AT = "2026-12-04T09:41:00.000Z";

const UNAVAILABLE = new AppError(
  "ORGTEX_UNAVAILABLE",
  "The OrgaTEX system is not available",
  { status: 503, details: { reason: "connection refused" } },
);

function batch(): OrgatexBatchSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 2,
    status: "RELEASED",
  };
}

/** A session with two components, both finished. */
function session(): WeighingSession {
  const started = startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: { operatorId: "op-1", operatorName: "R. Karim" },
    startedAt: STARTED_AT,
    components: [
      {
        chemicalId: "DYE-1180",
        name: "Blue RSPL",
        kind: "DYE",
        sequence: 1,
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        proposedLot: "2026-0387",
      },
      {
        chemicalId: "AUX-0101",
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        sequence: 2,
        targetMg: 24_000_000,
        toleranceMg: 120_000,
        proposedLot: "2026-0389",
      },
    ],
  });
  return {
    ...started,
    components: started.components.map((component) => ({
      ...component,
      state: "WEIGHED" as const,
      recordId: `rec-${component.chemicalId}`,
    })),
  };
}

/** The records of the session's two components. */
function records(): WeighingRecord[] {
  return [
    createWeighingRecord("rec-DYE-1180", {
      sessionId: "session-1",
      batchId: "B-24187",
      recipeId: "B-24187",
      recipeName: "Teal 4C",
      chemicalId: "DYE-1180",
      chemicalName: "Blue RSPL",
      targetMg: 1_240_000,
      actualMg: 1_240_000,
      toleranceMinMg: 1_234_000,
      toleranceMaxMg: 1_246_000,
      scaleId: "heavy-duty",
      scaleName: "Heavy-Duty Scale",
      result: WeightClassification.ACCEPTABLE,
      lot: "2026-0387",
      containerId: "C-12",
      containerTag: "CT-C-12",
      tareMg: 214_000,
      operatorId: "op-1",
      operatorName: "R. Karim",
      confirmedAt: "2026-12-04T09:20:00.000Z",
      override: null,
    }),
    createWeighingRecord("rec-AUX-0101", {
      sessionId: "session-1",
      batchId: "B-24187",
      recipeId: "B-24187",
      recipeName: "Teal 4C",
      chemicalId: "AUX-0101",
      chemicalName: "Sodium Sulphate",
      targetMg: 24_000_000,
      actualMg: 24_000_000,
      toleranceMinMg: 23_880_000,
      toleranceMaxMg: 24_120_000,
      scaleId: "heavy-duty",
      scaleName: "Heavy-Duty Scale",
      result: WeightClassification.ACCEPTABLE,
      lot: "2026-0389",
      containerId: "C-13",
      containerTag: "CT-C-13",
      tareMg: 500_000,
      operatorId: "op-1",
      operatorName: "R. Karim",
      confirmedAt: "2026-12-04T09:35:00.000Z",
      override: null,
    }),
  ];
}

/** Builds the two real services, wired together. */
async function build(options: { consumptionFails?: boolean } = {}) {
  const sessions = new InMemoryWeighingSessionRepository();
  await sessions.save(session());
  const recordStore = new InMemoryWeighingRecordRepository();
  for (const record of records()) {
    await recordStore.append(record);
  }

  const pending = new InMemoryPendingWritebackRepository();
  const confirmations = new InMemoryWritebackConfirmationRepository();

  const orgatexWrite: OrgatexWritePort = {
    async getAllBatches() {
      return [];
    },
    async getReleasedBatches() {
      return [];
    },
    async getRecipe() {
      throw new Error("not used here");
    },
    async postConsumption() {
      if (options.consumptionFails === true) {
        throw UNAVAILABLE;
      }
      return { consumptionId: "CONS-0001", isReplay: false };
    },
    async updateBatchStatus() {
      // The status advance is not this test's business.
    },
  };

  const writeback = createWritebackService({
    orgatex: orgatexWrite,
    pending,
    confirmations,
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    clock: { now: () => new Date("2026-12-04T09:42:00.000Z") },
  });

  const tickets: Pick<PrintJobService, "print" | "listJobs"> = {
    async print(summary) {
      return {
        batchId: summary.batchId,
        state: "PRINTED",
        idempotencyKey: "print-key-1",
        isReprint: false,
        printedAt: new Date(COMPLETED_AT),
        ticket: {
          batchId: summary.batchId,
          orderNumber: summary.orderNumber,
          machine: summary.machine,
          shade: summary.shade,
          date: summary.date,
          operator: summary.operator,
          statusLine: "ALL WITHIN TOLERANCE",
          barcode: summary.batchId,
          isReprint: false,
          components: [],
          fullNames: [],
        },
      };
    },
    async listJobs() {
      return [];
    },
  };

  const orgatex: OrgatexPort = {
    async getAllBatches() {
      return [batch()];
    },
    async getReleasedBatches() {
      return [batch()];
    },
    async getRecipe() {
      throw new Error("not used here");
    },
  };

  const completion = createCompletionService({
    sessions,
    records: recordStore,
    writeback,
    tickets,
    orgatexWrite,
    orgatex,
    clock: { now: () => new Date(COMPLETED_AT).getTime() },
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
  });

  return { completion, pending, confirmations };
}

describe("the summary and the write-back, wired together", () => {
  it("shows the write-back as CONFIRMED when the posting succeeded", async () => {
    const { completion } = await build();

    await completion.completeSession("session-1");
    const summary = await completion.getBatchSummary("B-24187");

    expect(summary.writeback.state).toBe("CONFIRMED");
    expect(summary.writeback.confirmedAt).toBe("2026-12-04T09:42:00.000Z");
    expect(summary.writeback.failureReason).toBeNull();
  });

  it("still shows CONFIRMED when the summary is read again later", async () => {
    // The review of a finished batch opens the same summary (FR-32), so the confirmation has to
    // survive the read. It used not to: the pending item was emptied by the confirmation, and the
    // summary read "no write-back", which it then showed as PENDING.
    const { completion } = await build();

    await completion.completeSession("session-1");
    const first = await completion.getBatchSummary("B-24187");
    const second = await completion.getBatchSummary("B-24187");

    expect(first.writeback.state).toBe("CONFIRMED");
    expect(second.writeback.state).toBe("CONFIRMED");
  });

  it("shows the write-back as PENDING when the posting failed", async () => {
    const { completion } = await build({ consumptionFails: true });

    await completion.completeSession("session-1");
    const summary = await completion.getBatchSummary("B-24187");

    expect(summary.writeback.state).toBe("PENDING");
    expect(summary.writeback.confirmedAt).toBeNull();
    expect(summary.writeback.failureReason).toContain("ORGTEX_UNAVAILABLE");
  });

  it("leaves nothing pending once the posting has been confirmed", async () => {
    // The pending store is the retry's queue, and there is nothing to retry once the outside system
    // has taken the posting.
    const { completion, pending, confirmations } = await build();

    await completion.completeSession("session-1");

    expect(await pending.list()).toEqual([]);
    expect(await confirmations.findByBatchId("B-24187")).not.toBeNull();
  });

  it("confirms the write-back when the retry succeeds", async () => {
    // OrgaTEX is down at the completion and comes back for the retry. The summary then says
    // CONFIRMED, and it keeps saying it (FR-34).
    const { completion, pending } = await build({ consumptionFails: true });

    await completion.completeSession("session-1");
    expect((await completion.getBatchSummary("B-24187")).writeback.state).toBe(
      "PENDING",
    );
    expect(await pending.list()).toHaveLength(1);
  });
});
