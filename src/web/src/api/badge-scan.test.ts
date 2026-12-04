import { describe, expect, it } from "vitest";

import { createBadgeScanReader } from "./badge-scan";
import type { ApiClient } from "./api-client";

/** A client that answers the scan route with the given body. */
function clientAnswering(body: unknown): ApiClient {
  return {
    baseUrl: "http://station.test",
    async get<T>(): Promise<T> {
      return body as T;
    },
    async post<T>(): Promise<T> {
      return {} as T;
    },
  };
}

/** A client whose calls fail, the way the station refuses an unauthenticated read. */
function refusingClient(): ApiClient {
  return {
    baseUrl: "http://station.test",
    async get<T>(): Promise<T> {
      throw new Error("Sign in required");
    },
    async post<T>(): Promise<T> {
      return {} as T;
    },
  };
}

describe("the badge scan reader", () => {
  it("reports the badge numbers the station delivered", async () => {
    const reader = createBadgeScanReader(
      clientAnswering({
        scans: [
          {
            eventId: "1",
            type: "OPERATOR_BADGE",
            code: "OP-9",
            scannedAt: "2026-12-04T09:00:00.000Z",
          },
        ],
        failures: [],
      }),
    );

    const reading = await reader.read();

    expect(reading.badgeIds).toEqual(["OP-9"]);
    expect(reading.isReachable).toBe(true);
  });

  it("reports nothing scanned when the station had nothing", async () => {
    const reader = createBadgeScanReader(
      clientAnswering({ scans: [], failures: [] }),
    );

    const reading = await reader.read();

    expect(reading.badgeIds).toEqual([]);
    expect(reading.isReachable).toBe(true);
  });

  it("leaves the scans that are not badges out", async () => {
    const reader = createBadgeScanReader(
      clientAnswering({
        scans: [
          {
            eventId: "1",
            type: "BATCH_CARD",
            code: "B-1",
            scannedAt: "2026-12-04T09:00:00.000Z",
          },
        ],
        failures: [],
      }),
    );

    const reading = await reader.read();

    expect(reading.badgeIds).toEqual([]);
  });

  it("says the station could not be read when the read is refused", async () => {
    // This is what the station does before the operator has a session: the scan routes are
    // operator-facing and refuse the call. The reader says so rather than throwing.
    const reader = createBadgeScanReader(refusingClient());

    const reading = await reader.read();

    expect(reading.badgeIds).toEqual([]);
    expect(reading.isReachable).toBe(false);
  });
});
