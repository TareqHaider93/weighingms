import { describe, expect, it } from "vitest";

import type { ScannerPort } from "./scanner-port";
import {
  createScanStream,
  isNewScan,
  readScan,
  type ScanClock,
  type ScannedEvent,
} from "./scan-stream";
import type { ScanEvent, ScanType } from "./scanner-types";

/**
 * A clock the test drives by hand. The moment the station read a scan is asserted against this
 * clock, so the test proves what the station recorded rather than how fast the machine is.
 */
class TestClock implements ScanClock {
  private current: number;

  constructor(start: number) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  advance(milliseconds: number): void {
    this.current += milliseconds;
  }
}

function scan(eventId: string, overrides: Partial<ScanEvent> = {}): ScanEvent {
  return {
    eventId,
    type: "BATCH_CARD" as ScanType,
    code: "B-24187",
    scannedAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

/** A port the test drives: it answers with whatever the test has lined up. */
function fakePort(events: ScanEvent[]): ScannerPort {
  return {
    async listScans() {
      return events;
    },
    async isAvailable() {
      return true;
    },
  };
}

describe("the scan stream", () => {
  describe("which scan is new", () => {
    it("takes every scan when it has read none", () => {
      expect(isNewScan(scan("SCAN-00001"), new Set())).toBe(true);
    });

    it("takes a scan it has not read", () => {
      expect(isNewScan(scan("SCAN-00002"), new Set(["SCAN-00001"]))).toBe(true);
    });

    it("drops a scan it has already read", () => {
      expect(isNewScan(scan("SCAN-00001"), new Set(["SCAN-00001"]))).toBe(
        false,
      );
    });

    it("drops a scan it read before another one", () => {
      // The device hands back the whole list on every read, so a mark of "the last id" would let
      // every scan before it be delivered again.
      expect(
        isNewScan(scan("SCAN-00001"), new Set(["SCAN-00001", "SCAN-00002"])),
      ).toBe(false);
    });

    it("takes a scan whose id it has not read", () => {
      expect(isNewScan(scan("SCAN-00003"), new Set(["SCAN-00001"]))).toBe(true);
    });
  });

  describe("the scans the station can read", () => {
    it("reads a scan of each of the four kinds", () => {
      const kinds: ScanType[] = [
        "BATCH_CARD",
        "DYESTUFF_BARCODE",
        "OPERATOR_BADGE",
        "CONTAINER_TAG",
      ];

      for (const kind of kinds) {
        expect(readScan(scan("SCAN-00001", { type: kind })).type).toBe(kind);
      }
    });

    it("refuses a scan of a kind the station does not know", () => {
      expect(() =>
        readScan(scan("SCAN-00001", { type: "PALLET_LABEL" as ScanType })),
      ).toThrowError(
        expect.objectContaining({
          code: "SCAN_CODE_UNKNOWN",
          details: expect.objectContaining({
            reason: expect.stringContaining(
              "the scan kind PALLET_LABEL is not one the station knows",
            ),
          }),
        }),
      );
    });

    it("refuses a scan that carries no code", () => {
      expect(() => readScan(scan("SCAN-00001", { code: "" }))).toThrowError(
        expect.objectContaining({
          code: "SCAN_CODE_UNKNOWN",
          details: expect.objectContaining({
            reason: expect.stringContaining(
              "the scan carries no readable code",
            ),
          }),
        }),
      );
    });

    it("refuses a scan whose code is only blank space", () => {
      expect(() => readScan(scan("SCAN-00001", { code: "   " }))).toThrowError(
        expect.objectContaining({
          code: "SCAN_CODE_UNKNOWN",
          details: expect.objectContaining({
            reason: expect.stringContaining(
              "the scan carries no readable code",
            ),
          }),
        }),
      );
    });

    it("refuses a scan whose code is not text", () => {
      expect(() =>
        readScan(scan("SCAN-00001", { code: 42 as unknown as string })),
      ).toThrowError(
        expect.objectContaining({
          code: "SCAN_CODE_UNKNOWN",
          details: expect.objectContaining({
            reason: expect.stringContaining(
              "the scan carries no readable code",
            ),
          }),
        }),
      );
    });

    it("does not look the code up anywhere", () => {
      // The code is delivered as the device read it. What it refers to is the workflow's business,
      // and the station does not ask any other system about it here.
      const code = "NOT-A-BATCH-ANYWHERE";
      expect(readScan(scan("SCAN-00001", { code })).code).toBe(code);
    });
  });

  describe("the scans the stream delivers", () => {
    it("delivers the scans the device has, in the device's order", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { code: "B-24187" }),
          scan("SCAN-00002", { code: "DYE-0091" }),
          scan("SCAN-00003", { code: "B-24188" }),
        ]),
        clock,
      });

      const read = await stream.pollNow();

      expect(read.map((entry) => entry.event.code)).toEqual([
        "B-24187",
        "DYE-0091",
        "B-24188",
      ]);
    });

    it("delivers two scans in quick succession in the order the device delivered them", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", {
            code: "B-24187",
            scannedAt: "2026-12-04T08:00:00.000Z",
          }),
          scan("SCAN-00002", {
            code: "DYE-0091",
            scannedAt: "2026-12-04T08:00:00.150Z",
          }),
        ]),
        clock,
      });

      const read = await stream.pollNow();

      expect(read.map((entry) => entry.event.eventId)).toEqual([
        "SCAN-00001",
        "SCAN-00002",
      ]);
      expect(read[0]?.event.code).toBe("B-24187");
      expect(read[1]?.event.code).toBe("DYE-0091");
    });

    it("delivers a scan it has not read before and drops the ones it has", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const first = scan("SCAN-00001");
      const second = scan("SCAN-00002");
      const stream = createScanStream({
        scanner: fakePort([first, second]),
        clock,
      });

      await stream.pollNow();
      const secondRead = await stream.pollNow();

      expect(secondRead).toHaveLength(0);
    });

    it("delivers only what arrived since the last read", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      let listed: ScanEvent[] = [scan("SCAN-00001")];
      const stream = createScanStream({
        scanner: {
          async listScans() {
            return listed;
          },
          async isAvailable() {
            return true;
          },
        },
        clock,
      });

      await stream.pollNow();
      listed = [scan("SCAN-00001"), scan("SCAN-00002")];
      const secondRead = await stream.pollNow();

      expect(secondRead.map((entry) => entry.event.eventId)).toEqual([
        "SCAN-00002",
      ]);
    });

    it("records the moment it read the scan", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([scan("SCAN-00001")]),
        clock,
      });

      const read = await stream.pollNow();

      expect(read[0]?.receivedAt).toBe("2026-12-04T08:00:00.000Z");
    });

    it("keeps the last scan it read", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([scan("SCAN-00001", { code: "B-24187" })]),
        clock,
      });

      await stream.pollNow();

      expect(stream.last()?.code).toBe("B-24187");
    });

    it("has no last scan before it has read one", () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({ scanner: fakePort([]), clock });

      expect(stream.last()).toBeUndefined();
    });
  });

  describe("a scan the station cannot read", () => {
    it("reports the scan as a failure and delivers nothing for it", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { type: "PALLET_LABEL" as ScanType }),
        ]),
        clock,
      });

      const read = await stream.pollNow();
      const failures = stream.failures();

      expect(read).toHaveLength(0);
      expect(failures).toHaveLength(1);
      expect(failures[0]?.reason).toContain(
        "the scan kind PALLET_LABEL is not one the station knows",
      );
    });

    it("reports a scan with no readable code as a failure", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([scan("SCAN-00001", { code: "" })]),
        clock,
      });

      await stream.pollNow();
      const failures = stream.failures();

      expect(failures).toHaveLength(1);
      expect(failures[0]?.reason).toContain(
        "the scan carries no readable code",
      );
    });

    it("changes nothing else: the good scans around it are still delivered", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { code: "B-24187" }),
          scan("SCAN-00002", { type: "PALLET_LABEL" as ScanType }),
          scan("SCAN-00003", { code: "B-24188" }),
        ]),
        clock,
      });

      const read = await stream.pollNow();

      expect(read.map((entry) => entry.event.code)).toEqual([
        "B-24187",
        "B-24188",
      ]);
    });

    it("does not count the refused scan as read", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { type: "PALLET_LABEL" as ScanType }),
        ]),
        clock,
      });

      await stream.pollNow();
      // The refused scan was not understood, so it is not among the scans the station read.
      expect(stream.last()).toBeUndefined();
    });

    it("does not try to read the refused scan again", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { type: "PALLET_LABEL" as ScanType }),
        ]),
        clock,
      });

      await stream.pollNow();
      await stream.pollNow();
      const secondFailures = stream.failures();

      // The scan was reported once. It is not retried for ever, and the operator is not shown
      // the same failure on every read.
      expect(secondFailures).toHaveLength(0);
    });

    it("reports the failure once and not for ever", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { type: "PALLET_LABEL" as ScanType }),
        ]),
        clock,
      });

      await stream.pollNow();
      const first = stream.failures();
      const second = stream.failures();

      expect(first).toHaveLength(1);
      expect(second).toHaveLength(0);
    });

    it("carries the code of the refused scan", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", {
            type: "PALLET_LABEL" as ScanType,
            code: "P-001",
          }),
        ]),
        clock,
      });

      await stream.pollNow();

      expect(stream.failures()[0]?.code).toBe("P-001");
    });
  });

  describe("a device that cannot be reached", () => {
    it("raises the failure rather than reporting a scan", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: {
          async listScans() {
            throw new Error("the scanner is not there");
          },
          async isAvailable() {
            return false;
          },
        },
        clock,
      });

      await expect(stream.pollNow()).rejects.toThrowError(
        "the scanner is not there",
      );
    });

    it("reports no failures of its own when the device could not be reached", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: {
          async listScans() {
            throw new Error("the scanner is not there");
          },
          async isAvailable() {
            return false;
          },
        },
        clock,
      });

      await expect(stream.pollNow()).rejects.toThrowError();
      expect(stream.failures()).toHaveLength(0);
    });
  });

  describe("the scans the station hands on", () => {
    it("hands on a scan with its kind and its code", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createScanStream({
        scanner: fakePort([
          scan("SCAN-00001", { type: "DYESTUFF_BARCODE", code: "DYE-0091" }),
        ]),
        clock,
      });

      const read: ScannedEvent[] = await stream.pollNow();

      expect(read[0]?.event.type).toBe("DYESTUFF_BARCODE");
      expect(read[0]?.event.code).toBe("DYE-0091");
    });
  });
});
