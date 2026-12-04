import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { AuditEvent } from "../audit/audit-event";
import {
  createWeighingRecord,
  type WeighingRecord,
  type WeighingRecordDraft,
} from "../weighing-session/weighing-record";

import { buildReport, isToleranceFailure } from "./supervisor-report";

const RANGE = { from: "2026-12-01", to: "2026-12-03" };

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
    confirmedAt: "2026-12-02T09:20:00.000Z",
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

/** An audit event of the given type. */
function event(
  type: AuditEvent["type"],
  sessionId?: string,
  eventId = "event-1",
): AuditEvent {
  return {
    eventId,
    type,
    actorId: "sup-1",
    ...(sessionId === undefined ? {} : { sessionId }),
    detail: {},
    occurredAt: new Date("2026-12-02T09:38:00.000Z"),
  };
}

describe("isToleranceFailure", () => {
  it("is a failure when the weight fell short", () => {
    expect(
      isToleranceFailure(record({ result: WeightClassification.UNDER })),
    ).toBe(true);
  });

  it("is a failure when the weight was long", () => {
    expect(
      isToleranceFailure(record({ result: WeightClassification.OVER })),
    ).toBe(true);
  });

  it("is not a failure when the weight was within tolerance", () => {
    expect(
      isToleranceFailure(record({ result: WeightClassification.ACCEPTABLE })),
    ).toBe(false);
  });
});

describe("buildReport", () => {
  it("lists exactly the one override of the range, with everything the story asks for", () => {
    const report = buildReport(
      {
        records: [
          record(
            {
              result: WeightClassification.UNDER,
              actualMg: 1_230_000,
              override: {
                supervisorId: "sup-1",
                supervisorName: "S. Rahman",
                reason: "Customer approved the short weight",
                authorizedAt: "2026-12-02T09:38:00.000Z",
              },
            },
            "rec-1",
          ),
        ],
        auditEvents: [event("OVERRIDE", "session-1")],
      },
      RANGE,
    );

    expect(report.exceptions).toHaveLength(1);
    const exception = report.exceptions[0];
    expect(exception?.batchId).toBe("B-24187");
    expect(exception?.chemicalId).toBe("DYE-1180");
    expect(exception?.chemicalName).toBe("Blue RSPL");
    expect(exception?.operatorId).toBe("op-1");
    expect(exception?.operatorName).toBe("R. Karim");
    expect(exception?.supervisorId).toBe("sup-1");
    expect(exception?.supervisorName).toBe("S. Rahman");
    expect(exception?.reason).toBe("Customer approved the short weight");
    expect(report.toleranceFailureCount).toBe(1);
    expect(report.overrideCount).toBe(1);
  });

  it("returns an empty report for a range with nothing in it", () => {
    const report = buildReport({ records: [], auditEvents: [] }, RANGE);

    expect(report.exceptions).toEqual([]);
    expect(report.toleranceFailureCount).toBe(0);
    expect(report.overrideCount).toBe(0);
    expect(report.unauditedOverrideCount).toBe(0);
  });

  it("echoes the range it answered for", () => {
    const report = buildReport({ records: [], auditEvents: [] }, RANGE);

    expect(report.from).toBe("2026-12-01");
    expect(report.to).toBe("2026-12-03");
  });

  it("leaves out a weighing that was within tolerance", () => {
    const report = buildReport(
      {
        records: [record({ result: WeightClassification.ACCEPTABLE })],
        auditEvents: [],
      },
      RANGE,
    );

    expect(report.exceptions).toEqual([]);
    expect(report.toleranceFailureCount).toBe(0);
  });

  it("counts the failures and the overrides separately, and says they overlap", () => {
    // Two failures: one a supervisor authorised, one that carries no authorisation.
    const report = buildReport(
      {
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
                authorizedAt: "2026-12-02T09:38:00.000Z",
              },
            },
            "rec-1",
          ),
          record(
            {
              chemicalId: "AUX-0101",
              result: WeightClassification.OVER,
              actualMg: 24_200_000,
            },
            "rec-2",
          ),
        ],
        auditEvents: [event("OVERRIDE", "session-1")],
      },
      RANGE,
    );

    expect(report.toleranceFailureCount).toBe(2);
    expect(report.overrideCount).toBe(1);
    expect(report.exceptions).toHaveLength(2);
  });

  it("lists the failures oldest first", () => {
    const report = buildReport(
      {
        records: [
          record(
            {
              chemicalId: "AUX-0101",
              confirmedAt: "2026-12-03T09:00:00.000Z",
              result: WeightClassification.OVER,
            },
            "rec-2",
          ),
          record(
            {
              chemicalId: "DYE-1180",
              confirmedAt: "2026-12-01T09:00:00.000Z",
              result: WeightClassification.UNDER,
            },
            "rec-1",
          ),
        ],
        auditEvents: [],
      },
      RANGE,
    );

    expect(report.exceptions.map((exception) => exception.chemicalId)).toEqual([
      "DYE-1180",
      "AUX-0101",
    ]);
  });

  it("carries the weight and the band the weighing fell outside of", () => {
    const report = buildReport(
      {
        records: [
          record(
            {
              result: WeightClassification.UNDER,
              actualMg: 1_230_000,
            },
            "rec-1",
          ),
        ],
        auditEvents: [],
      },
      RANGE,
    );

    const exception = report.exceptions[0];
    expect(exception?.result).toBe("UNDER");
    expect(exception?.actualMg).toBe(1_230_000);
    expect(exception?.toleranceMinMg).toBe(1_234_000);
    expect(exception?.toleranceMaxMg).toBe(1_246_000);
  });

  it("says an authorisation is audited when the trail holds an override for the session", () => {
    const report = buildReport(
      {
        records: [
          record(
            {
              result: WeightClassification.UNDER,
              override: {
                supervisorId: "sup-1",
                supervisorName: "S. Rahman",
                reason: "Customer approved the short weight",
                authorizedAt: "2026-12-02T09:38:00.000Z",
              },
            },
            "rec-1",
          ),
        ],
        auditEvents: [event("OVERRIDE", "session-1")],
      },
      RANGE,
    );

    expect(report.exceptions[0]?.audited).toBe(true);
    expect(report.unauditedOverrideCount).toBe(0);
  });

  it("reports an authorisation the audit trail never saw", () => {
    // The record says a supervisor authorised the weighing; the trail has no event for it.
    // That is a gap in the trail, and the report says so rather than hiding it.
    const report = buildReport(
      {
        records: [
          record(
            {
              result: WeightClassification.UNDER,
              override: {
                supervisorId: "sup-1",
                supervisorName: "S. Rahman",
                reason: "Customer approved the short weight",
                authorizedAt: "2026-12-02T09:38:00.000Z",
              },
            },
            "rec-1",
          ),
        ],
        auditEvents: [],
      },
      RANGE,
    );

    expect(report.exceptions[0]?.audited).toBe(false);
    expect(report.overrideCount).toBe(1);
    expect(report.unauditedOverrideCount).toBe(1);
  });

  it("ignores an audit event of another kind", () => {
    // A reprint is not an override, so it does not corroborate one.
    const report = buildReport(
      {
        records: [
          record(
            {
              result: WeightClassification.UNDER,
              override: {
                supervisorId: "sup-1",
                supervisorName: "S. Rahman",
                reason: "Customer approved the short weight",
                authorizedAt: "2026-12-02T09:38:00.000Z",
              },
            },
            "rec-1",
          ),
        ],
        auditEvents: [event("REPRINT", "session-1")],
      },
      RANGE,
    );

    expect(report.exceptions[0]?.audited).toBe(false);
    expect(report.unauditedOverrideCount).toBe(1);
  });

  it("shows no supervisor when a failure carries no authorisation", () => {
    const report = buildReport(
      {
        records: [
          record({ result: WeightClassification.OVER, actualMg: 1_260_000 }),
        ],
        auditEvents: [],
      },
      RANGE,
    );

    const exception = report.exceptions[0];
    expect(exception?.supervisorId).toBeNull();
    expect(exception?.supervisorName).toBeNull();
    expect(exception?.reason).toBeNull();
  });
});
