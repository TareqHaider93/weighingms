import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { SupervisorException } from "../../api/supervision";
import { createFakeApiClient } from "../../test/fakes";
import { useSupervisorReport } from "./use-supervisor-report";

/** An exception, as the API sends it. */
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

/** The report of a period that holds one exception. */
const ONE_EXCEPTION = {
  from: "2026-12-01",
  to: "2026-12-03",
  toleranceFailureCount: 1,
  overrideCount: 1,
  exceptions: [EXCEPTION],
  unauditedOverrideCount: 0,
};

/** The report of a period that holds nothing. It is an answer, not a failure. */
const NOTHING = {
  from: "2026-12-01",
  to: "2026-12-03",
  toleranceFailureCount: 0,
  overrideCount: 0,
  exceptions: [],
  unauditedOverrideCount: 0,
};

/** A client that answers the report route for one range. */
function clientAnswering(
  body: unknown = ONE_EXCEPTION,
  options: {
    error?: {
      code: string;
      message: string;
      details?: Record<string, unknown>;
    };
    status?: number;
  } = {},
) {
  return createFakeApiClient([
    {
      path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
      method: "GET",
      ...(options.error === undefined
        ? { body }
        : { error: options.error, status: options.status ?? 400 }),
    },
  ]);
}

describe("the report flow", () => {
  it("asks for nothing until a range is given", async () => {
    // A report for a range nobody has named is not a question.
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorReport({ client }));

    await act(async () => {
      await Promise.resolve();
    });
    expect(client.calls).toEqual([]);
    expect(result.current.report).toBeNull();
  });

  it("sends the range as the API wants it", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(client.calls).toEqual([
      {
        method: "GET",
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
      },
    ]);
  });

  it("shows the report the API answered with", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(result.current.report?.exceptions).toHaveLength(1);
    expect(result.current.report?.toleranceFailureCount).toBe(1);
    expect(result.current.error).toBeNull();
  });

  it("shows an empty report as an answer, and not as a failure", async () => {
    // The story's edge case: "No data in the range → Empty state". A good range that holds
    // nothing is an answer, and the screen must not dress it as a refusal.
    const client = clientAnswering(NOTHING);

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(result.current.report).not.toBeNull();
    expect(result.current.report?.exceptions).toEqual([]);
    expect(result.current.error).toBeNull();
  });
});

describe("a range that cannot be answered", () => {
  it("refuses an inverted range without asking the server", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-03", "2026-12-01");
    });

    expect(result.current.error).toBe("invalidRange");
    // No report is shown, so a refusal can never be read as an empty period.
    expect(result.current.report).toBeNull();
    expect(client.calls).toEqual([]);
  });

  it("refuses a range that is not a pair of calendar days", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "");
    });

    expect(result.current.error).toBe("invalidRange");
    expect(result.current.report).toBeNull();
    expect(client.calls).toEqual([]);
  });

  it("surfaces the API's own refusal of the range", async () => {
    // The server refuses an impossible range with `SUPERVISOR_DATE_RANGE_INVALID`, and it says
    // why in the details. The screen shows that reason rather than re-deriving the rule.
    const client = clientAnswering(undefined, {
      error: {
        code: "SUPERVISOR_DATE_RANGE_INVALID",
        message: "The date range is not valid",
        details: { reason: "the range must not end before it starts" },
      },
      status: 400,
    });

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(result.current.error).toBe("invalidRange");
    expect(result.current.reason).toBe(
      "the range must not end before it starts",
    );
    // The refusal is not an empty period: there is no report at all.
    expect(result.current.report).toBeNull();
  });

  it("leaves no report behind when a later range is refused", async () => {
    // A report that stayed on the screen after a refusal would be read as the answer to the range
    // that was just asked for, and it was not.
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });
    expect(result.current.report).not.toBeNull();

    await act(async () => {
      await result.current.requestReport("2026-12-03", "2026-12-01");
    });

    expect(result.current.error).toBe("invalidRange");
    expect(result.current.report).toBeNull();
  });
});

describe("the other failures", () => {
  it("says the station is unreachable when the station cannot be reached", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        error: {
          code: "STATION_UNREACHABLE",
          message: "The station could not be reached",
          isUnreachable: true,
        },
        status: 0,
      },
    ]);

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(result.current.error).toBe("unavailable");
    expect(result.current.report).toBeNull();
  });

  it("treats a 403 as a refusal and not as a failure of the station", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
        method: "GET",
        error: {
          code: "FORBIDDEN",
          message: "This action needs a different role",
        },
        status: 403,
      },
    ]);

    const { result } = renderHook(() => useSupervisorReport({ client }));
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(result.current.error).toBe("forbidden");
    expect(result.current.report).toBeNull();
  });
});

describe("a screen that is not offered the report", () => {
  it("starts no call at all", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() =>
      useSupervisorReport({ client, isEnabled: false }),
    );
    await act(async () => {
      await result.current.requestReport("2026-12-01", "2026-12-03");
    });

    expect(client.calls).toEqual([]);
    expect(result.current.report).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
