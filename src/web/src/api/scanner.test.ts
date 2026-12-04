import { describe, expect, it } from "vitest";

import type { ApiClient } from "./api-client";
import { badgeScans, isScanType, readScans } from "./scanner";

/** A client that answers a read of the scans. */
function clientAnswering(body: unknown): {
  readonly client: ApiClient;
  readonly paths: string[];
} {
  const paths: string[] = [];
  const client: ApiClient = {
    baseUrl: "http://station.test",
    async get<T>(path: string): Promise<T> {
      paths.push(path);
      return body as T;
    },
    async post<T>(): Promise<T> {
      return {} as T;
    },
  };
  return { client, paths };
}

describe("the scan types", () => {
  it("knows the four kinds of label the station recognises", () => {
    expect(isScanType("BATCH_CARD")).toBe(true);
    expect(isScanType("DYESTUFF_BARCODE")).toBe(true);
    expect(isScanType("OPERATOR_BADGE")).toBe(true);
    expect(isScanType("CONTAINER_TAG")).toBe(true);
  });

  it("does not know a kind that is not one of the four", () => {
    expect(isScanType("PALLET")).toBe(false);
  });
});

describe("reading the scans", () => {
  it("reads them on the API's route", async () => {
    const { client, paths } = clientAnswering({ scans: [], failures: [] });

    await readScans(client);

    expect(paths[0]).toBe("/scanner/scans");
  });

  it("answers an empty read when the API leaves the lists out", async () => {
    const { client } = clientAnswering({});

    const read = await readScans(client);

    expect(read.scans).toEqual([]);
    expect(read.failures).toEqual([]);
  });
});

describe("the badge scans in a read", () => {
  it("takes the badge scans and leaves the others alone", () => {
    const read = {
      scans: [
        {
          eventId: "1",
          type: "BATCH_CARD" as const,
          code: "B-1",
          scannedAt: "2026-12-04T09:00:00.000Z",
        },
        {
          eventId: "2",
          type: "OPERATOR_BADGE" as const,
          code: "OP-9",
          scannedAt: "2026-12-04T09:00:01.000Z",
        },
      ],
      failures: [],
    };

    expect(badgeScans(read)).toEqual(["OP-9"]);
  });

  it("trims the code, because a reader may have read the badge with a space", () => {
    const read = {
      scans: [
        {
          eventId: "1",
          type: "OPERATOR_BADGE" as const,
          code: " OP-9 ",
          scannedAt: "2026-12-04T09:00:00.000Z",
        },
      ],
      failures: [],
    };

    expect(badgeScans(read)).toEqual(["OP-9"]);
  });

  it("drops a badge code that is empty", () => {
    const read = {
      scans: [
        {
          eventId: "1",
          type: "OPERATOR_BADGE" as const,
          code: "   ",
          scannedAt: "2026-12-04T09:00:00.000Z",
        },
      ],
      failures: [],
    };

    expect(badgeScans(read)).toEqual([]);
  });

  it("answers an empty list when there were no scans at all", () => {
    expect(badgeScans({ scans: [], failures: [] })).toEqual([]);
  });
});
