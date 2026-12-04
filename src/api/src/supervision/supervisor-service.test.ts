import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { AuditEvent } from "../audit/audit-event";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import { InMemoryWeighingRecordRepository } from "../weighing-session/testing/in-memory-weighing-record-repository";
import { InMemoryWeighingSessionRepository } from "../weighing-session/testing/in-memory-weighing-session-repository";
import {
  createWeighingRecord,
  type WeighingRecordDraft,
} from "../weighing-session/weighing-record";
import { startSession } from "../weighing-session/weighing-session";
import type { WritebackResult } from "../writeback/writeback-types";

import { createSupervisorService } from "./supervisor-service";

const DHAKA = "Asia/Dhaka";

/** The batches the outside system knows. */
function batch(
  batchId: string,
  status: OrgatexBatchSummary["status"],
  componentCount = 5,
): OrgatexBatchSummary {
  return {
    batchId,
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "Cotton jersey",
    shade: "Teal 4C",
    componentCount,
    status,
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
    confirmedAt: "2026-12-02T09:20:00.000Z",
    override: null,
    ...overrides,
  };
}

/** An audit event of the given type. */
function event(type: AuditEvent["type"], sessionId?: string): AuditEvent {
  return {
    eventId: "event-1",
    type,
    actorId: "sup-1",
    ...(sessionId === undefined ? {} : { sessionId }),
    detail: {},
    occurredAt: new Date("2026-12-02T09:38:00.000Z"),
  };
}

/** Everything the service is built from, with the stores it reads. */
function build(
  options: {
    batches?: OrgatexBatchSummary[];
    writeback?: WritebackResult | null;
    writebackFails?: boolean;
    auditEvents?: AuditEvent[];
  } = {},
) {
  const records = new InMemoryWeighingRecordRepository();
  const sessions = new InMemoryWeighingSessionRepository();
  const batches = options.batches ?? [batch("B-24187", "WEIGHING")];

  const service = createSupervisorService({
    orgatex: {
      async getAllBatches() {
        return batches;
      },
    },
    sessions,
    records,
    writeback: {
      async getWritebackState(batchId) {
        if (options.writebackFails === true) {
          throw new Error("the database is unavailable");
        }
        const state = options.writeback;
        if (state === undefined || state === null) {
          return null;
        }
        return { ...state, batchId };
      },
    },
    audit: {
      async query() {
        return options.auditEvents ?? [];
      },
    },
    timeZone: DHAKA,
  });

  return { service, records, sessions };
}

/** A session of three components. */
function openSession() {
  return startSession({
    sessionId: "session-1",
    batchId: "B-24187",
    owner: { operatorId: "op-1", operatorName: "R. Karim" },
    startedAt: "2026-12-02T09:15:00.000Z",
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

describe("readProgress", () => {
  it("lists the batches that are being weighed and the batches that are done", async () => {
    const { service } = build({
      batches: [
        batch("B-24187", "WEIGHING"),
        batch("B-24188", "WEIGHED"),
        batch("B-24190", "QUEUED"),
        batch("B-24191", "RELEASED"),
      ],
    });

    const progress = await service.readProgress();

    expect(progress.batches.map((row) => row.batchId)).toEqual([
      "B-24187",
      "B-24188",
    ]);
  });

  it("shows the n of N of a batch that is being weighed", async () => {
    const { service, records, sessions } = build();
    await sessions.save(openSession());
    await records.append(
      createWeighingRecord("rec-1", draft({ chemicalId: "DYE-1180" })),
    );
    await records.append(
      createWeighingRecord("rec-2", draft({ chemicalId: "AUX-0101" })),
    );

    const progress = await service.readProgress();

    expect(progress.batches[0]?.weighed).toBe(2);
    expect(progress.batches[0]?.total).toBe(3);
  });

  it("shows the operator and the moment of a batch that is being weighed", async () => {
    const { service, sessions } = build();
    await sessions.save(openSession());

    const progress = await service.readProgress();

    expect(progress.batches[0]?.operatorName).toBe("R. Karim");
    expect(progress.batches[0]?.startedAt).toBe("2026-12-02T09:15:00.000Z");
  });

  it("shows a confirmed write-back", async () => {
    const { service } = build({
      writeback: {
        batchId: "B-24187",
        state: "CONFIRMED",
        confirmedAt: new Date("2026-12-02T10:00:00.000Z"),
        idempotencyKey: "key-1",
      },
    });

    const progress = await service.readProgress();

    expect(progress.batches[0]?.writeback.state).toBe("CONFIRMED");
    expect(progress.batches[0]?.writeback.confirmedAt).toBe(
      "2026-12-02T10:00:00.000Z",
    );
  });

  it("shows a pending write-back with its reason", async () => {
    const { service } = build({
      writeback: {
        batchId: "B-24187",
        state: "PENDING",
        confirmedAt: null,
        idempotencyKey: "key-1",
        failureReason: "ORGTEX_UNREACHABLE",
      },
    });

    const progress = await service.readProgress();

    expect(progress.batches[0]?.writeback.state).toBe("PENDING");
    expect(progress.batches[0]?.writeback.failureReason).toBe(
      "ORGTEX_UNREACHABLE",
    );
  });

  it("shows a pending write-back when the write-back cannot be read at all", async () => {
    const { service } = build({ writebackFails: true });

    const progress = await service.readProgress();

    // The supervisor must be able to see the batch even when the store is down.
    expect(progress.batches).toHaveLength(1);
    expect(progress.batches[0]?.writeback.state).toBe("PENDING");
  });

  it("answers with an empty list when no batch is in progress", async () => {
    const { service } = build({ batches: [] });

    const progress = await service.readProgress();

    expect(progress.batches).toEqual([]);
  });

  it("shows a batch the station holds no session for as zero of the recipe's size", async () => {
    const { service } = build({ batches: [batch("B-24187", "WEIGHING", 5)] });

    const progress = await service.readProgress();

    expect(progress.batches[0]?.weighed).toBe(0);
    expect(progress.batches[0]?.total).toBe(5);
    expect(progress.batches[0]?.operatorName).toBeNull();
  });
});

describe("readReport", () => {
  it("lists exactly the one override of the range, with everything the story asks for", async () => {
    const { service, records } = build();
    await records.append(
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
          override: {
            supervisorId: "sup-1",
            supervisorName: "S. Rahman",
            reason: "Customer approved the short weight",
            authorizedAt: "2026-12-02T09:38:00.000Z",
          },
        }),
      ),
    );

    const report = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.exceptions).toHaveLength(1);
    const exception = report.exceptions[0];
    expect(exception?.batchId).toBe("B-24187");
    expect(exception?.chemicalId).toBe("DYE-1180");
    expect(exception?.operatorId).toBe("op-1");
    expect(exception?.supervisorId).toBe("sup-1");
    expect(exception?.reason).toBe("Customer approved the short weight");
    expect(report.toleranceFailureCount).toBe(1);
    expect(report.overrideCount).toBe(1);
  });

  it("answers with an empty report for a range with nothing in it", async () => {
    const { service } = build();

    const report = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.exceptions).toEqual([]);
    expect(report.toleranceFailureCount).toBe(0);
    expect(report.overrideCount).toBe(0);
  });

  it("leaves out a weighing outside the range", async () => {
    const { service, records } = build();
    await records.append(
      createWeighingRecord(
        "rec-1",
        draft({
          confirmedAt: "2026-11-30T09:20:00.000Z",
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
        }),
      ),
    );

    const report = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.exceptions).toEqual([]);
  });

  it("keeps a weighing that falls on the last day of the range", async () => {
    const { service, records } = build();
    // The last moment of the 3rd in Dhaka is 17:59:59.999 UTC on the 3rd.
    await records.append(
      createWeighingRecord(
        "rec-1",
        draft({
          confirmedAt: "2026-12-03T17:59:59.999Z",
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
        }),
      ),
    );

    const report = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.exceptions).toHaveLength(1);
  });

  it("reads the range in the station's local time, not the server's", async () => {
    const { service, records } = build();
    // 18:00 UTC on the 1st is exactly the local midnight in Dhaka, so it is the first moment of
    // the 2nd and the last moment of the 1st.
    await records.append(
      createWeighingRecord(
        "rec-1",
        draft({
          confirmedAt: "2026-12-01T18:00:00.000Z",
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
        }),
      ),
    );

    const first = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-01",
    });
    const second = await service.readReport({
      from: "2026-12-02",
      to: "2026-12-02",
    });

    expect(first.exceptions).toHaveLength(0);
    expect(second.exceptions).toHaveLength(1);
  });

  it("says an authorisation is audited when the trail holds an override for the session", async () => {
    const { service, records } = build({
      auditEvents: [event("OVERRIDE", "session-1")],
    });
    await records.append(
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
          override: {
            supervisorId: "sup-1",
            supervisorName: "S. Rahman",
            reason: "Customer approved the short weight",
            authorizedAt: "2026-12-02T09:38:00.000Z",
          },
        }),
      ),
    );

    const report = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.exceptions[0]?.audited).toBe(true);
    expect(report.unauditedOverrideCount).toBe(0);
  });

  it("reports an authorisation the audit trail never saw", async () => {
    const { service, records } = build();
    await records.append(
      createWeighingRecord(
        "rec-1",
        draft({
          result: WeightClassification.UNDER,
          actualMg: 1_230_000,
          override: {
            supervisorId: "sup-1",
            supervisorName: "S. Rahman",
            reason: "Customer approved the short weight",
            authorizedAt: "2026-12-02T09:38:00.000Z",
          },
        }),
      ),
    );

    const report = await service.readReport({
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.exceptions[0]?.audited).toBe(false);
    expect(report.unauditedOverrideCount).toBe(1);
  });

  it("refuses a range that ends before it starts", async () => {
    const { service } = build();

    await expect(
      service.readReport({ from: "2026-12-03", to: "2026-12-01" }),
    ).rejects.toThrow("The date range is not valid");
  });

  it("refuses a date that is not a calendar day", async () => {
    const { service } = build();

    await expect(
      service.readReport({ from: "2026-12-01", to: "yesterday" }),
    ).rejects.toThrow("The date range is not valid");
  });
});
