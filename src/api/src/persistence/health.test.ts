import { afterEach, describe, expect, it, vi } from "vitest";

import { checkDatabaseHealth } from "./health";

afterEach(() => {
  vi.useRealTimers();
});

describe("checkDatabaseHealth", () => {
  it("reports ok when the ping succeeds", async () => {
    const result = await checkDatabaseHealth(() => Promise.resolve({ ok: 1 }));

    expect(result).toEqual({ status: "ok" });
  });

  it("reports unavailable with a reason when the ping fails", async () => {
    const result = await checkDatabaseHealth(() =>
      Promise.reject(new Error("connection refused")),
    );

    expect(result).toEqual({
      status: "unavailable",
      reason: "connection refused",
    });
  });

  it("reports unavailable for a failure that is not an Error", async () => {
    const result = await checkDatabaseHealth(() => Promise.reject("nope"));

    expect(result).toEqual({ status: "unavailable", reason: "unknown error" });
  });

  it("reports unavailable when the ping takes longer than the timeout", async () => {
    vi.useFakeTimers();
    const pending = checkDatabaseHealth(() => new Promise(() => undefined), 50);

    await vi.advanceTimersByTimeAsync(60);

    expect(await pending).toEqual({
      status: "unavailable",
      reason: "timed out after 50 ms",
    });
  });
});
