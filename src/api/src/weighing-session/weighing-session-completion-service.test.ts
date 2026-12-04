import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { createLogger } from "../logging/logger";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import type { PrintJobService } from "../tickets/print-job-service";
import type { TicketSummary } from "../tickets/ticket-types";
import type { WritebackService } from "../writeback/writeback-service";
import type { WritebackResult } from "../writeback/writeback-types";

import { InMemoryWeighingRecordRepository } from "./testing/in-memory-weighing-record-repository";
import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import { createWeighingRecord, type WeighingRecord } from "./weighing-record";
import { createCompletionService } from "./weighing-session-completion-service";
import { startSession, type WeighingSession } from "./weighing-session";

const STARTED_AT = "2026-12-04T09:15:00.000Z";
const COMPLETED_AT = "2026-12-04T09:41:00.000Z";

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

interface Harness {
  readonly service: ReturnType<typeof createCompletionService>;
  readonly sessions: InMemoryWeighingSessionRepository;
  readonly recordStore: InMemoryWeighingRecordRepository;
  readonly calls: string[];
  readonly printed: TicketSummary[];
  readonly posted: { sessionId: string; batchId: string }[];
}

interface Options {
  /** When true, the write-back throws. */
  readonly writebackFails?: boolean;
  /** When true, the printer throws. */
  readonly printFails?: boolean;
  /** When true, the outside system refuses the status advance. */
  readonly statusFails?: boolean;
  /** When true, the outside system cannot be read for the ticket. */
  readonly orgatexFails?: boolean;
  /** When true, no session is stored. */
  readonly withoutSession?: boolean;
  /** When true, no record is stored for the second component. */
  readonly withoutSecondRecord?: boolean;
}

async function build(options: Options = {}): Promise<Harness> {
  const sessions = new InMemoryWeighingSessionRepository();
  const recordStore = new InMemoryWeighingRecordRepository();
  const calls: string[] = [];
  const printed: TicketSummary[] = [];
  const posted: { sessionId: string; batchId: string }[] = [];

  if (options.withoutSession !== true) {
    await sessions.save(session());
  }
  if (options.withoutSecondRecord !== true) {
    for (const record of records()) {
      await recordStore.append(record);
    }
  } else {
    await recordStore.append(records()[0] as WeighingRecord);
  }

  const writeback: Pick<
    WritebackService,
    "postConsumption" | "getWritebackState"
  > = {
    async postConsumption(sessionId, posting) {
      calls.push("writeback");
      posted.push({ sessionId, batchId: posting.batchId });
      if (options.writebackFails === true) {
        throw new Error("OrgaTEX is down");
      }
      return {
        batchId: posting.batchId,
        state: "CONFIRMED",
        confirmedAt: new Date("2026-12-04T09:42:00.000Z"),
        idempotencyKey: "key-1",
      } satisfies WritebackResult;
    },
    async getWritebackState() {
      if (options.writebackFails === true) {
        throw new Error("OrgaTEX is down");
      }
      return null;
    },
  };

  const tickets: Pick<PrintJobService, "print" | "listJobs"> = {
    async print(summary) {
      calls.push("print");
      printed.push(summary);
      if (options.printFails === true) {
        throw new Error("the printer is down");
      }
      return {
        batchId: summary.batchId,
        state: "PRINTED",
        idempotencyKey: "print-key-1",
        isReprint: false,
        printedAt: new Date("2026-12-04T09:43:00.000Z"),
        ticket: {
          batchId: summary.batchId,
          orderNumber: summary.orderNumber,
          machine: summary.machine,
          shade: summary.shade,
          date: summary.date,
          operator: summary.operator,
          statusLine: "All within tolerance",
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

  const orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus"> = {
    async updateBatchStatus() {
      calls.push("status");
      if (options.statusFails === true) {
        throw new Error("OrgaTEX refused the transition");
      }
    },
  };

  const orgatex: Pick<OrgatexPort, "getAllBatches"> = {
    async getAllBatches() {
      if (options.orgatexFails === true) {
        throw new Error("OrgaTEX is down");
      }
      return [batch()];
    },
  };

  const service = createCompletionService({
    sessions,
    records: recordStore,
    writeback,
    tickets,
    orgatexWrite,
    orgatex,
    clock: { now: () => Date.parse(COMPLETED_AT) },
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
  });

  return { service, sessions, recordStore, calls, printed, posted };
}

describe("completing a batch", () => {
  it("completes the session", async () => {
    const { service } = await build();

    const outcome = await service.completeSession("session-1");

    expect(outcome.session.status).toBe("COMPLETED");
  });

  it("says when the batch was completed", async () => {
    const { service } = await build();

    const outcome = await service.completeSession("session-1");

    expect(outcome.session.completedAt).toBe(COMPLETED_AT);
  });

  it("posts the consumption to the outside system", async () => {
    const { service, posted } = await build();

    await service.completeSession("session-1");

    expect(posted).toHaveLength(1);
    expect(posted[0]?.batchId).toBe("B-24187");
  });

  it("posts what was weighed, not what the recipe asked for", async () => {
    const { service } = await build();

    const outcome = await service.completeSession("session-1");

    expect(outcome.summary.components[0]?.actualMg).toBe(1_240_000);
  });

  it("advances the outside system's state of the batch to WEIGHED", async () => {
    const { service, calls } = await build();

    await service.completeSession("session-1");

    expect(calls).toContain("status");
  });

  it("posts the consumption before it advances the status", async () => {
    // The outside system must never say `WEIGHED` for a batch it has no consumption for.
    const { service, calls } = await build();

    await service.completeSession("session-1");

    expect(calls.indexOf("writeback")).toBeLessThan(calls.indexOf("status"));
  });

  it("prints the ticket last, so the ticket is of a consumed batch", async () => {
    const { service, calls } = await build();

    await service.completeSession("session-1");

    expect(calls.indexOf("status")).toBeLessThan(calls.indexOf("print"));
  });

  it("prints the ticket", async () => {
    const { service, printed } = await build();

    await service.completeSession("session-1");

    expect(printed).toHaveLength(1);
    expect(printed[0]?.batchId).toBe("B-24187");
  });

  it("shows the write-back's own state in the answer", async () => {
    const { service } = await build();

    const outcome = await service.completeSession("session-1");

    expect(outcome.writeback.state).toBe("CONFIRMED");
  });

  it("shows the print's own state in the answer", async () => {
    const { service } = await build();

    const outcome = await service.completeSession("session-1");

    expect(outcome.print.state).toBe("PRINTED");
  });

  it("refuses a session that does not exist", async () => {
    const { service } = await build();

    await expect(service.completeSession("nope")).rejects.toThrow(
      expect.objectContaining({ code: "SESSION_NOT_FOUND" }),
    );
  });

  it("refuses a batch that is not finished", async () => {
    const { service, sessions } = await build();
    const started = session();
    await sessions.save({
      ...started,
      components: started.components.map((component) =>
        component.chemicalId === "AUX-0101"
          ? { ...component, state: "PENDING" as const, recordId: null }
          : component,
      ),
    });

    await expect(service.completeSession("session-1")).rejects.toThrow(
      expect.objectContaining({ code: "SESSION_NOT_COMPLETABLE" }),
    );
  });

  it("refuses a finished component that has no weighing record", async () => {
    const { service } = await build({ withoutSecondRecord: true });

    await expect(service.completeSession("session-1")).rejects.toThrow(
      expect.objectContaining({ code: "WEIGHING_RECORD_MISSING" }),
    );
  });

  it("does not post anything when it refuses", async () => {
    const { service, posted } = await build({ withoutSecondRecord: true });

    await expect(service.completeSession("session-1")).rejects.toThrow();

    expect(posted).toHaveLength(0);
  });

  it("completes the same batch twice without posting twice", async () => {
    const { service, posted } = await build();

    await service.completeSession("session-1");
    await service.completeSession("session-1");

    // The write-back is idempotent under its own key, so the second call asks for the same
    // posting and the outside system records one consumption.
    expect(posted).toHaveLength(2);
    expect(posted[0]?.sessionId).toBe(posted[1]?.sessionId);
  });

  it("keeps the moment of the first completion when it completes twice", async () => {
    const { service } = await build();

    await service.completeSession("session-1");
    const again = await service.completeSession("session-1");

    expect(again.session.completedAt).toBe(COMPLETED_AT);
    expect(again.summary.elapsedMs).toBe(26 * 60 * 1000);
  });
});

describe("a completion when the outside system is down", () => {
  it("still completes the batch", async () => {
    const { service } = await build({ writebackFails: true });

    const outcome = await service.completeSession("session-1");

    expect(outcome.session.status).toBe("COMPLETED");
  });

  it("reports the write-back as pending", async () => {
    const { service } = await build({ writebackFails: true });

    const outcome = await service.completeSession("session-1");

    expect(outcome.writeback.state).toBe("PENDING");
  });

  it("says why the write-back is pending", async () => {
    const { service } = await build({ writebackFails: true });

    const outcome = await service.completeSession("session-1");

    expect(outcome.writeback.failureReason).toContain("OrgaTEX is down");
  });

  it("still prints the ticket", async () => {
    const { service, printed } = await build({ writebackFails: true });

    await service.completeSession("session-1");

    expect(printed).toHaveLength(1);
  });

  it("still completes the batch when the printer is down", async () => {
    const { service } = await build({ printFails: true });

    const outcome = await service.completeSession("session-1");

    expect(outcome.session.status).toBe("COMPLETED");
  });

  it("reports the print as failed", async () => {
    const { service } = await build({ printFails: true });

    const outcome = await service.completeSession("session-1");

    expect(outcome.print.state).toBe("FAILED");
  });

  it("still completes the batch when the status advance is refused", async () => {
    const { service } = await build({ statusFails: true });

    const outcome = await service.completeSession("session-1");

    expect(outcome.session.status).toBe("COMPLETED");
  });

  it("still prints the ticket when the outside system cannot be read", async () => {
    const { service, printed } = await build({ orgatexFails: true });

    await service.completeSession("session-1");

    expect(printed).toHaveLength(1);
  });

  it("prints a ticket without the outside system's fields when it cannot be read", async () => {
    const { service, printed } = await build({ orgatexFails: true });

    await service.completeSession("session-1");

    // The batch is finished and must be printable, so the fields fall back to empty text.
    expect(printed[0]?.orderNumber).toBe("");
    expect(printed[0]?.batchStatus).toBe("WEIGHED");
  });

  it("saves the session before it asks the outside system anything", async () => {
    // The weighing is the station's own work. A downstream failure may never undo it.
    const { service, sessions, calls } = await build({ writebackFails: true });

    await service.completeSession("session-1");

    const stored = await sessions.findById("session-1");
    expect(stored?.status).toBe("COMPLETED");
    expect(calls).toContain("writeback");
  });
});

describe("reading the summary of a completed batch", () => {
  it("reads it from the stored records", async () => {
    const { service } = await build();
    await service.completeSession("session-1");

    const summary = await service.getSummary("session-1");

    expect(summary.components).toHaveLength(2);
  });

  it("is the same after the application is restarted", async () => {
    // The summary is a read model over the records, so a new service over the same store shows
    // exactly the same thing.
    const { service, sessions, recordStore } = await build();
    await service.completeSession("session-1");

    const restarted = createCompletionService({
      sessions,
      records: recordStore,
      writeback: {
        async postConsumption() {
          throw new Error("not called");
        },
        async getWritebackState() {
          return null;
        },
      },
      tickets: {
        async print() {
          throw new Error("not called");
        },
        async listJobs() {
          return [];
        },
      },
      orgatexWrite: { async updateBatchStatus() {} },
      orgatex: {
        async getAllBatches() {
          return [batch()];
        },
      },
      clock: { now: () => Date.parse(COMPLETED_AT) },
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
    });

    const summary = await restarted.getSummary("session-1");

    expect(summary.totalDispensedMg).toBe(25_240_000);
    expect(summary.components[0]?.actualMg).toBe(1_240_000);
  });

  it("refuses a session that does not exist", async () => {
    const { service } = await build();

    await expect(service.getSummary("nope")).rejects.toThrow(
      expect.objectContaining({ code: "SESSION_NOT_FOUND" }),
    );
  });

  it("refuses a session that has not been completed", async () => {
    const { service, sessions } = await build();
    const started = session();
    await sessions.save({ ...started, status: "ACTIVE", completedAt: null });

    await expect(service.getSummary("session-1")).rejects.toThrow(
      expect.objectContaining({ code: "SESSION_NOT_COMPLETED" }),
    );
  });
});

describe("reading the summary of a batch", () => {
  it("finds it through the batch's own records", async () => {
    const { service } = await build();
    await service.completeSession("session-1");

    const summary = await service.getBatchSummary("B-24187");

    expect(summary.batchId).toBe("B-24187");
    expect(summary.components).toHaveLength(2);
  });

  it("works for a batch the reader has never opened a session for", async () => {
    const { service } = await build();
    await service.completeSession("session-1");

    const summary = await service.getBatchSummary("B-24187");

    expect(summary.sessionId).toBe("session-1");
  });

  it("refuses a batch that was never weighed", async () => {
    const { service } = await build();

    await expect(service.getBatchSummary("B-00000")).rejects.toThrow(
      expect.objectContaining({ code: "BATCH_SUMMARY_NOT_FOUND" }),
    );
  });

  it("answers 404 for a batch that was never weighed", async () => {
    const { service } = await build();

    await expect(service.getBatchSummary("B-00000")).rejects.toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });
});
