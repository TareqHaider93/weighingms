import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import {
  readSupervisorProgress,
  readSupervisorReport,
  type SupervisorException,
  type SupervisorProgressBatch,
} from "./supervision";

/**
 * The two supervisor views, as the API sends them.
 *
 * They are the API's own shapes, put here so the calls can be driven against what the server
 * really answers.
 */
const PROGRESS_BATCH: SupervisorProgressBatch = {
  batchId: "B-24187",
  orderNumber: "SO-9931",
  machine: "JET-04",
  shade: "Teal 4C",
  status: "WEIGHING",
  weighed: 3,
  total: 5,
  operatorId: "OP-12",
  operatorName: "Reza Karim",
  startedAt: "2026-12-04T08:10:00.000Z",
  completedAt: null,
  writeback: {
    state: "PENDING",
    confirmedAt: null,
    failureReason: "OrgaTEX is not answering",
  },
};

const EXCEPTION: SupervisorException = {
  recordId: "REC-77",
  batchId: "B-24187",
  chemicalId: "DYE-1180",
  chemicalName: "Remazol Brill. Blue RSPL",
  operatorId: "OP-12",
  operatorName: "Reza Karim",
  result: "OVER",
  actualMg: 1_252_000,
  toleranceMinMg: 1_240_000,
  toleranceMaxMg: 1_246_000,
  supervisorId: "SV-3",
  supervisorName: "Nasima Haque",
  reason: "Machine reading drifted; re-weighed by hand",
  confirmedAt: "2026-12-04T09:30:00.000Z",
  audited: true,
};

describe("the supervisor progress", () => {
  it("is read from the progress route", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        body: { batches: [PROGRESS_BATCH] },
      },
    ]);

    const progress = await readSupervisorProgress(client);

    expect(client.calls).toEqual([
      { method: "GET", path: "/supervisor/progress" },
    ]);
    expect(progress.batches).toHaveLength(1);
    expect(progress.batches[0]?.batchId).toBe("B-24187");
  });

  it("carries the progress and the write-back's state as the API sent them", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        body: { batches: [PROGRESS_BATCH] },
      },
    ]);

    const progress = await readSupervisorProgress(client);

    // The "n of N" is the server's arithmetic and is not re-derived here.
    expect(progress.batches[0]?.weighed).toBe(3);
    expect(progress.batches[0]?.total).toBe(5);
    expect(progress.batches[0]?.writeback.state).toBe("PENDING");
    expect(progress.batches[0]?.writeback.failureReason).toBe(
      "OrgaTEX is not answering",
    );
  });

  it("is an empty list when the station knows no batch in progress", async () => {
    const client = createFakeApiClient([
      { path: "/supervisor/progress", method: "GET", body: { batches: [] } },
    ]);

    const progress = await readSupervisorProgress(client);

    expect(progress.batches).toEqual([]);
  });

  it("is an empty list when the answer carries no list at all", async () => {
    // The API always sends the list, but a screen that read an absent list as `undefined` would
    // crash on a station that is already busy.
    const client = createFakeApiClient([
      { path: "/supervisor/progress", method: "GET", body: {} },
    ]);

    const progress = await readSupervisorProgress(client);

    expect(progress.batches).toEqual([]);
  });
});

describe("the supervisor report", () => {
  it("is read from the report route with the two dates as query parameters", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        body: {
          from: "2026-12-01",
          to: "2026-12-03",
          toleranceFailureCount: 1,
          overrideCount: 1,
          exceptions: [EXCEPTION],
          unauditedOverrideCount: 0,
        },
      },
    ]);

    const report = await readSupervisorReport(client, {
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(client.calls).toEqual([
      {
        method: "GET",
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
      },
    ]);
    expect(report.exceptions).toHaveLength(1);
  });

  it("sends the two dates exactly as they were written", async () => {
    // The range is the server's rule: it is resolved in the station's local time by the server, and
    // a screen that re-interpreted it would be answering a different question.
    const client = createFakeApiClient([
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-01",
        method: "GET",
        body: {
          from: "2026-12-01",
          to: "2026-12-01",
          toleranceFailureCount: 0,
          overrideCount: 0,
          exceptions: [],
          unauditedOverrideCount: 0,
        },
      },
    ]);

    const report = await readSupervisorReport(client, {
      from: "2026-12-01",
      to: "2026-12-01",
    });

    expect(report.from).toBe("2026-12-01");
    expect(report.to).toBe("2026-12-01");
    expect(report.exceptions).toEqual([]);
  });

  it("carries the counts the API sent, and the exception's reason", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        body: {
          from: "2026-12-01",
          to: "2026-12-03",
          toleranceFailureCount: 1,
          overrideCount: 1,
          exceptions: [EXCEPTION],
          unauditedOverrideCount: 0,
        },
      },
    ]);

    const report = await readSupervisorReport(client, {
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.toleranceFailureCount).toBe(1);
    expect(report.overrideCount).toBe(1);
    expect(report.exceptions[0]?.reason).toBe(
      "Machine reading drifted; re-weighed by hand",
    );
  });

  it("carries the count of the overrides that left no audit event", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        body: {
          from: "2026-12-01",
          to: "2026-12-03",
          toleranceFailureCount: 1,
          overrideCount: 1,
          exceptions: [{ ...EXCEPTION, audited: false }],
          unauditedOverrideCount: 1,
        },
      },
    ]);

    const report = await readSupervisorReport(client, {
      from: "2026-12-01",
      to: "2026-12-03",
    });

    expect(report.unauditedOverrideCount).toBe(1);
    expect(report.exceptions[0]?.audited).toBe(false);
  });
});
