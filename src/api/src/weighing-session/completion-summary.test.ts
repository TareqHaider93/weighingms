import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  buildSummary,
  isSummaryComponentStatus,
  statusOf,
  summaryRecordMismatch,
  type CompletionSummary,
} from "./completion-summary";
import {
  createWeighingRecord,
  type RecordOverride,
  type WeighingRecord,
  type WeighingRecordDraft,
} from "./weighing-record";
import { startSession, type WeighingSession } from "./weighing-session";

const OWNER = { operatorId: "op-1", operatorName: "R. Karim" };

/** The authorisation a supervisor gives for an out-of-tolerance weighing. */
function override(): RecordOverride {
  return {
    supervisorId: "sup-1",
    supervisorName: "S. Rahman",
    reason: "Customer approved the short weight",
    authorizedAt: "2026-12-04T09:38:00.000Z",
    netMg: 92_000,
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
function record(overrides: Partial<WeighingRecordDraft> = {}): WeighingRecord {
  return createWeighingRecord("rec-1", draft(overrides));
}

/** A completed session of two components. */
function session(states: Record<string, string> = {}): WeighingSession {
  const started = startSession({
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
    ],
  });
  return {
    ...started,
    status: "COMPLETED",
    completedAt: "2026-12-04T09:41:00.000Z",
    components: started.components.map((component) => ({
      ...component,
      state: (states[component.chemicalId] ?? "WEIGHED") as never,
      recordId: `rec-${component.chemicalId}`,
    })),
  };
}

/** A record for each component of the session, so the two agree. */
function records(): WeighingRecord[] {
  return [
    createWeighingRecord("rec-DYE-1180", draft()),
    createWeighingRecord(
      "rec-AUX-0101",
      draft({
        chemicalId: "AUX-0101",
        chemicalName: "Sodium Sulphate",
        targetMg: 24_000_000,
        actualMg: 24_000_000,
        toleranceMinMg: 23_880_000,
        toleranceMaxMg: 24_120_000,
        scaleId: "heavy-duty",
      }),
    ),
  ];
}

/**
 * The records of a session whose second component was overridden.
 *
 * The record carries the authorisation, and its `result` is the measurement of where the weight
 * fell: `UNDER`, because the weighing was short.
 */
function overriddenRecords(): WeighingRecord[] {
  return [
    records()[0] as WeighingRecord,
    createWeighingRecord(
      "rec-AUX-0101",
      draft({
        chemicalId: "AUX-0101",
        chemicalName: "Sodium Sulphate",
        targetMg: 24_000_000,
        actualMg: 23_700_000,
        toleranceMinMg: 23_880_000,
        toleranceMaxMg: 24_120_000,
        scaleId: "heavy-duty",
        result: WeightClassification.UNDER,
        override: override(),
      }),
    ),
  ];
}

/** Builds the summary of a session with the given records. */
function summaryOf(
  theSession: WeighingSession,
  theRecords: readonly WeighingRecord[],
): CompletionSummary {
  return buildSummary(theSession, theRecords, { writeback: null, print: null });
}

describe("the completion summary", () => {
  it("shows the required weight of each component", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components[0]?.targetMg).toBe(1_240_000);
  });

  it("shows the actual weight of each component", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components[0]?.actualMg).toBe(1_240_000);
  });

  it("shows the tolerance band of each component", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components[0]?.toleranceMinMg).toBe(1_234_000);
    expect(summary.components[0]?.toleranceMaxMg).toBe(1_246_000);
  });

  it("shows the name and the kind of each component", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components[0]?.name).toBe("Blue RSPL");
    expect(summary.components[1]?.kind).toBe("AUXILIARY");
  });

  it("lists the components in recipe order", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components.map((entry) => entry.sequence)).toEqual([1, 2]);
  });

  it("shows the total that was dispensed", () => {
    const summary = summaryOf(session(), records());

    expect(summary.totalDispensedMg).toBe(25_240_000);
  });

  it("shows how long the weighing took", () => {
    const summary = summaryOf(session(), records());

    expect(summary.elapsedMs).toBe(26 * 60 * 1000);
  });

  it("shows the operator who weighed the batch", () => {
    const summary = summaryOf(session(), records());

    expect(summary.operatorId).toBe("op-1");
    expect(summary.operatorName).toBe("R. Karim");
  });

  it("shows the batch and the session it is about", () => {
    const summary = summaryOf(session(), records());

    expect(summary.batchId).toBe("B-24187");
    expect(summary.sessionId).toBe("session-1");
  });

  it("shows the recipe the components were weighed against", () => {
    const summary = summaryOf(session(), records());

    expect(summary.recipeId).toBe("B-24187");
    expect(summary.recipeName).toBe("Teal 4C");
  });

  it("shows the write-back's own state", () => {
    const summary = buildSummary(session(), records(), {
      writeback: {
        state: "CONFIRMED",
        confirmedAt: "2026-12-04T09:42:00.000Z",
        failureReason: null,
      },
      print: null,
    });

    expect(summary.writeback.state).toBe("CONFIRMED");
  });

  it("shows a pending write-back when there is none to show", () => {
    const summary = summaryOf(session(), records());

    expect(summary.writeback.state).toBe("PENDING");
  });

  it("shows the print's own state", () => {
    const summary = buildSummary(session(), records(), {
      writeback: null,
      print: {
        state: "PRINTED",
        printedAt: "2026-12-04T09:43:00.000Z",
        failureReason: null,
      },
    });

    expect(summary.print.state).toBe("PRINTED");
  });

  it("shows a failed print when there is none to show", () => {
    const summary = summaryOf(session(), records());

    expect(summary.print.state).toBe("FAILED");
  });

  it("never shows a negative elapsed time, whatever the clock did", () => {
    const theSession = {
      ...session(),
      startedAt: "2026-12-04T09:41:00.000Z",
    };

    const summary = summaryOf(theSession, records());

    expect(summary.elapsedMs).toBe(0);
  });
});

describe("a component that was overridden", () => {
  it("is shown as OVERRIDDEN", () => {
    const summary = summaryOf(
      session({ "AUX-0101": "OVERRIDDEN" }),
      overriddenRecords(),
    );

    expect(summary.components[1]?.status).toBe("OVERRIDDEN");
  });

  it("carries the supervisor's authorisation", () => {
    const theRecords = overriddenRecords();

    const summary = summaryOf(
      session({ "AUX-0101": "OVERRIDDEN" }),
      theRecords,
    );

    expect(summary.components[1]?.override?.supervisorName).toBe("S. Rahman");
    expect(summary.components[1]?.override?.reason).toBe(
      "Customer approved the short weight",
    );
  });

  it("makes the batch not within tolerance", () => {
    const summary = summaryOf(
      session({ "AUX-0101": "OVERRIDDEN" }),
      overriddenRecords(),
    );

    expect(summary.allWithinTolerance).toBe(false);
  });

  it("lists the override in the batch's own overrides", () => {
    const summary = summaryOf(
      session({ "AUX-0101": "OVERRIDDEN" }),
      overriddenRecords(),
    );

    expect(summary.overrides).toHaveLength(1);
    expect(summary.overrides[0]?.supervisorId).toBe("sup-1");
  });

  it("keeps the measurement of the record, which is where the weight fell", () => {
    const summary = summaryOf(
      session({ "AUX-0101": "OVERRIDDEN" }),
      overriddenRecords(),
    );

    expect(summary.components[1]?.actualMg).toBe(23_700_000);
  });
});

describe("a component that was weighed on its weight", () => {
  it("is shown as WEIGHED", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components[0]?.status).toBe("WEIGHED");
  });

  it("carries no authorisation", () => {
    const summary = summaryOf(session(), records());

    expect(summary.components[0]?.override).toBeNull();
  });

  it("makes the batch within tolerance", () => {
    const summary = summaryOf(session(), records());

    expect(summary.allWithinTolerance).toBe(true);
  });
});

describe("the status a record states", () => {
  it("is OVERRIDDEN when the record carries an authorisation", () => {
    const theRecord = createWeighingRecord(
      "rec-1",
      draft({ result: WeightClassification.OVER, override: override() }),
    );

    expect(statusOf(theRecord)).toBe("OVERRIDDEN");
  });

  it("is WEIGHED when the record carries none", () => {
    expect(statusOf(record())).toBe("WEIGHED");
  });

  it("knows the two statuses the summary shows", () => {
    expect(isSummaryComponentStatus("WEIGHED")).toBe(true);
    expect(isSummaryComponentStatus("OVERRIDDEN")).toBe(true);
    expect(isSummaryComponentStatus("PENDING")).toBe(false);
  });
});

describe("a summary that cannot be built", () => {
  it("refuses a session that has not been completed", () => {
    const started = startSession({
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
      ],
    });

    expect(() =>
      buildSummary(started, [], { writeback: null, print: null }),
    ).toThrow(expect.objectContaining({ code: "SESSION_NOT_COMPLETED" }));
  });

  it("refuses a component that has no weighing record", () => {
    expect(() =>
      buildSummary(session(), [], { writeback: null, print: null }),
    ).toThrow(expect.objectContaining({ code: "WEIGHING_RECORD_INVALID" }));
  });

  it("refuses a component that was overridden without an authorisation", () => {
    expect(() =>
      summaryOf(session({ "AUX-0101": "OVERRIDDEN" }), records()),
    ).toThrow(expect.objectContaining({ code: "WEIGHING_RECORD_INVALID" }));
  });

  it("refuses a record that carries an authorisation the component does not", () => {
    const theRecords = [
      records()[0] as WeighingRecord,
      createWeighingRecord(
        "rec-AUX-0101",
        draft({
          chemicalId: "AUX-0101",
          chemicalName: "Sodium Sulphate",
          targetMg: 24_000_000,
          actualMg: 23_700_000,
          toleranceMinMg: 23_880_000,
          toleranceMaxMg: 24_120_000,
          scaleId: "heavy-duty",
          result: WeightClassification.UNDER,
          override: override(),
        }),
      ),
    ];

    // The session says the component was weighed, but the record says it was overridden.
    expect(() => summaryOf(session(), theRecords)).toThrow(
      expect.objectContaining({ code: "WEIGHING_RECORD_INVALID" }),
    );
  });

  it("says which session and which component the mismatch is about", () => {
    const error = summaryRecordMismatch("session-1", "AUX-0101", "the reason");

    expect(error.code).toBe("WEIGHING_RECORD_INVALID");
    expect(error.details["sessionId"]).toBe("session-1");
    expect(error.details["chemicalId"]).toBe("AUX-0101");
  });
});
