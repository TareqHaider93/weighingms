import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  createWeighingRecord,
  type WeighingRecord,
  type WeighingRecordDraft,
} from "../weighing-session/weighing-record";
import {
  startSession,
  type WeighingSession,
} from "../weighing-session/weighing-session";

import {
  isProgressBatchStatus,
  NO_PROGRESS_WRITEBACK,
  progressOfBatch,
  type ProgressBatchDescription,
} from "./supervisor-progress";

const OWNER = { operatorId: "op-1", operatorName: "R. Karim" };

/** The batch's own description, as the outside system gives it. */
function batch(
  overrides: Partial<ProgressBatchDescription> = {},
): ProgressBatchDescription {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    shade: "Teal 4C",
    status: "WEIGHING",
    componentCount: 5,
    ...overrides,
  };
}

/** The facts of a weighing of Blue RSPL, before they become a record. */
function draft(
  overrides: Partial<WeighingRecordDraft> = {},
): WeighingRecordDraft {
  return {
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
    ...overrides,
  };
}

/** A record of a weighing of Blue RSPL. */
function record(
  overrides: Partial<WeighingRecordDraft> = {},
  recordId = "rec-1",
): WeighingRecord {
  return createWeighingRecord(recordId, draft(overrides));
}

/** A session of three components, none of them weighed yet. */
function session(): WeighingSession {
  return startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: OWNER,
    startedAt: "2026-12-04T09:15:00.000Z",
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
      {
        chemicalId: "AUX-0102",
        name: "Soda Ash",
        kind: "AUXILIARY",
        sequence: 3,
        targetMg: 9_600_000,
        toleranceMg: 48_000,
        proposedLot: "2026-0390",
      },
    ],
  });
}

describe("isProgressBatchStatus", () => {
  it("knows the two statuses the progress view shows", () => {
    expect(isProgressBatchStatus("WEIGHING")).toBe(true);
    expect(isProgressBatchStatus("WEIGHED")).toBe(true);
  });

  it("does not know a status the view does not show", () => {
    expect(isProgressBatchStatus("QUEUED")).toBe(false);
    expect(isProgressBatchStatus("RELEASED")).toBe(false);
    expect(isProgressBatchStatus("CANCELLED")).toBe(false);
  });
});

describe("progressOfBatch", () => {
  it("counts nothing when nothing has been weighed", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [],
      writeback: null,
    });

    expect(progress.weighed).toBe(0);
    expect(progress.total).toBe(3);
  });

  it("counts the components the store holds a record for", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [
        record({ chemicalId: "DYE-1180" }, "rec-1"),
        record({ chemicalId: "AUX-0101" }, "rec-2"),
      ],
      writeback: null,
    });

    expect(progress.weighed).toBe(2);
    expect(progress.total).toBe(3);
  });

  it("counts an overridden weighing as weighed", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [
        record(
          {
            chemicalId: "DYE-1180",
            result: WeightClassification.UNDER,
            actualMg: 1_230_000,
            override: {
              supervisorId: "sup-1",
              supervisorName: "S. Rahman",
              reason: "Customer approved the short weight",
              authorizedAt: "2026-12-04T09:38:00.000Z",
            },
          },
          "rec-1",
        ),
      ],
      writeback: null,
    });

    expect(progress.weighed).toBe(1);
    expect(progress.total).toBe(3);
  });

  it("counts a record of a component the session does not have", () => {
    // A record the session has no component for is a broken store. It is not counted, because
    // the recipe's total would then not match what the store holds.
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [record({ chemicalId: "DYE-9999" }, "rec-1")],
      writeback: null,
    });

    expect(progress.weighed).toBe(0);
    expect(progress.total).toBe(3);
  });

  it("shows the outside system's own description of the batch", () => {
    const progress = progressOfBatch({
      batch: batch({ orderNumber: "SO-9931", machine: "JET-04" }),
      session: session(),
      records: [],
      writeback: null,
    });

    expect(progress.batchId).toBe("B-24187");
    expect(progress.orderNumber).toBe("SO-9931");
    expect(progress.machine).toBe("JET-04");
    expect(progress.shade).toBe("Teal 4C");
    expect(progress.status).toBe("WEIGHING");
  });

  it("shows the operator and the moment the weighing started", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [],
      writeback: null,
    });

    expect(progress.operatorId).toBe("op-1");
    expect(progress.operatorName).toBe("R. Karim");
    expect(progress.startedAt).toBe("2026-12-04T09:15:00.000Z");
    expect(progress.completedAt).toBeNull();
  });

  it("shows a pending write-back when the batch has none", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [],
      writeback: null,
    });

    expect(progress.writeback).toEqual(NO_PROGRESS_WRITEBACK);
    expect(progress.writeback.state).toBe("PENDING");
  });

  it("shows a confirmed write-back", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [],
      writeback: {
        state: "CONFIRMED",
        confirmedAt: "2026-12-04T10:00:00.000Z",
        failureReason: null,
      },
    });

    expect(progress.writeback.state).toBe("CONFIRMED");
    expect(progress.writeback.confirmedAt).toBe("2026-12-04T10:00:00.000Z");
  });

  it("shows why a write-back is pending", () => {
    const progress = progressOfBatch({
      batch: batch(),
      session: session(),
      records: [],
      writeback: {
        state: "PENDING",
        confirmedAt: null,
        failureReason: "ORGTEX_UNREACHABLE",
      },
    });

    expect(progress.writeback.failureReason).toBe("ORGTEX_UNREACHABLE");
  });

  it("shows a batch the station holds no session for as zero of the recipe's size", () => {
    const progress = progressOfBatch({
      batch: batch({ componentCount: 5 }),
      session: null,
      records: [],
      writeback: null,
    });

    expect(progress.weighed).toBe(0);
    expect(progress.total).toBe(5);
    expect(progress.operatorId).toBeNull();
    expect(progress.operatorName).toBeNull();
    expect(progress.startedAt).toBeNull();
  });

  it("shows a batch with no session but with records as the records it holds", () => {
    const progress = progressOfBatch({
      batch: batch({ componentCount: 5 }),
      session: null,
      records: [record({}, "rec-1"), record({}, "rec-2")],
      writeback: null,
    });

    expect(progress.weighed).toBe(2);
    expect(progress.total).toBe(5);
  });
});
