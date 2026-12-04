import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { SupervisorProgressBatch } from "../../api/supervision";
import { createFakeApiClient } from "../../test/fakes";
import { useSupervisorProgress } from "./use-supervisor-progress";

/** A batch, as the API sends it. */
const BATCH: SupervisorProgressBatch = {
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

/** A client that answers the progress route. */
function clientAnswering(
  options: {
    batches?: readonly SupervisorProgressBatch[];
    fails?: boolean;
    forbidden?: boolean;
  } = {},
) {
  if (options.forbidden === true) {
    return createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        error: {
          code: "FORBIDDEN",
          message: "This action needs a different role",
        },
        status: 403,
      },
    ]);
  }
  if (options.fails === true) {
    return createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        error: {
          code: "STATION_UNREACHABLE",
          message: "The station could not be reached",
          isUnreachable: true,
        },
        status: 0,
      },
    ]);
  }
  return createFakeApiClient([
    {
      path: "/supervisor/progress",
      method: "GET",
      body: { batches: options.batches ?? [BATCH] },
    },
  ]);
}

describe("the progress flow", () => {
  it("reads the progress when the screen opens", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.batches).toHaveLength(1);
    });
    expect(client.countOf("/supervisor/progress")).toBe(1);
  });

  it("shows the batches as the API answered them", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.batches).toHaveLength(1);
    });
    // The "n of N" is the server's arithmetic and is not re-derived here.
    expect(result.current.batches[0]?.weighed).toBe(3);
    expect(result.current.batches[0]?.total).toBe(5);
    expect(result.current.batches[0]?.writeback.state).toBe("PENDING");
  });

  it("knows it has read the progress once the answer has arrived", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
  });

  it("shows an empty list when no batch is in progress", async () => {
    const client = clientAnswering({ batches: [] });

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.batches).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("reads the progress again when the supervisor asks for a refresh", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.batches).toHaveLength(1);
    });
    await act(async () => {
      await result.current.refresh();
    });

    expect(client.countOf("/supervisor/progress")).toBe(2);
  });

  it("does not poll the progress", async () => {
    // The API's progress route reads through the outside system on every call, so the list cannot
    // go stale on the server side, and a terminal left on all shift should not carry a second
    // always-on timer.
    const client = clientAnswering();

    renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(client.countOf("/supervisor/progress")).toBe(1);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(client.countOf("/supervisor/progress")).toBe(1);
  });
});

describe("a failed read", () => {
  it("says the station is unreachable when the station cannot be reached", async () => {
    const client = clientAnswering({ fails: true });

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.error).toBe("unavailable");
    expect(result.current.batches).toEqual([]);
  });

  it("leaves no stale rows when a later read fails", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.batches).toHaveLength(1);
    });

    client.answer({
      path: "/supervisor/progress",
      method: "GET",
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
      status: 500,
    });
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.batches).toEqual([]);
    expect(result.current.error).toBe("failed");
  });

  it("treats a 403 as a refusal, and not as a failure of the station", async () => {
    // The API's own comment says it: the person is signed in, and a refused view must not be
    // confused with being signed out.
    const client = clientAnswering({ forbidden: true });

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.error).toBe("forbidden");
  });

  it("shows the reason the API gave", async () => {
    const client = createFakeApiClient([
      {
        path: "/supervisor/progress",
        method: "GET",
        error: {
          code: "ORGTEX_UNAVAILABLE",
          message: "OrgaTEX is not available",
          details: { reason: "The outside system is down" },
        },
        status: 503,
      },
    ]);

    const { result } = renderHook(() => useSupervisorProgress({ client }));

    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.reason).toBe("The outside system is down");
  });
});

describe("a screen that is not offered the progress", () => {
  it("starts no call at all", async () => {
    // The requirement is stronger than "no call resolves": an operator's session must cause no
    // request to be started.
    const client = clientAnswering();

    const { result } = renderHook(() =>
      useSupervisorProgress({ client, isEnabled: false }),
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(client.calls).toEqual([]);
    expect(result.current.batches).toEqual([]);
  });

  it("starts no call when the supervisor asks for a refresh either", async () => {
    const client = clientAnswering();

    const { result } = renderHook(() =>
      useSupervisorProgress({ client, isEnabled: false }),
    );
    await act(async () => {
      await result.current.refresh();
    });

    expect(client.calls).toEqual([]);
  });
});
