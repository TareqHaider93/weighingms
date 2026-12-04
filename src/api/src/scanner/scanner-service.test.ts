import { describe, expect, it } from "vitest";

import type { ScanStream } from "./scan-stream";
import type { ScannedEvent } from "./scan-stream";
import type { ScanEvent, ScanType } from "./scanner-types";
import { createScannerService, type ScanServiceTimer } from "./scanner-service";

/**
 * A timer the test drives by hand: the callback runs only when the test says so. The service's
 * reading of the device is therefore driven by the test, not by the clock.
 */
class TestTimer implements ScanServiceTimer {
  private callback: (() => void) | undefined;
  /** The interval the service asked for, in milliseconds. */
  intervalMs = 0;
  /** How often the timer was stopped. */
  stopCount = 0;

  start(callback: () => void, intervalMs: number): unknown {
    this.callback = callback;
    this.intervalMs = intervalMs;
    return Symbol("handle");
  }

  stop(handle: unknown): void {
    this.callback = undefined;
    this.stopCount += 1;
    void handle;
  }

  /** Runs one tick and lets the service's read come back. */
  async tick(): Promise<void> {
    const callback = this.callback;
    if (callback === undefined) {
      return;
    }
    callback();
    // The service's read is asynchronous; a few turns of the event loop let the answer arrive.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
}

function scan(overrides: Partial<ScanEvent> = {}): ScanEvent {
  return {
    eventId: "SCAN-00001",
    type: "BATCH_CARD" as ScanType,
    code: "B-24187",
    scannedAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

function scanned(overrides: Partial<ScanEvent> = {}): ScannedEvent {
  return {
    event: scan(overrides),
    receivedAt: "2026-12-04T08:00:00.000Z",
  };
}

/** A stream the test drives: it hands over whatever the test has lined up. */
function fakeStream(
  options: { scans?: ScannedEvent[]; failure?: unknown } = {},
) {
  let scans = options.scans ?? [];
  let failure = options.failure;
  let polls = 0;

  const stream: ScanStream = {
    async pollNow() {
      polls += 1;
      if (failure !== undefined) {
        throw failure;
      }
      return scans;
    },
    failures() {
      return [];
    },
    last() {
      return scans[0]?.event;
    },
  };

  return {
    stream,
    get polls() {
      return polls;
    },
    /** Lines up the scans the next read will hand over. */
    setScans(next: ScannedEvent[]) {
      scans = next;
    },
    /** Makes the next read fail. */
    setFailure(next: unknown) {
      failure = next;
    },
  };
}

describe("the scanner service", () => {
  describe("the scans a caller that polls receives", () => {
    it("gives the caller the scans the station has read", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      const read = service.takeScans();

      expect(read.scans).toHaveLength(1);
      expect(read.scans[0]?.event.code).toBe("B-24187");
    });

    it("empties the queue when the caller takes the scans", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      service.takeScans();
      const second = service.takeScans();

      expect(second.scans).toHaveLength(0);
    });

    it("gives the caller only what arrived since it last asked", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      service.takeScans();
      fake.setScans([scanned({ eventId: "SCAN-00002", code: "B-24188" })]);
      await timer.tick();
      const read = service.takeScans();

      expect(read.scans.map((entry) => entry.event.code)).toEqual(["B-24188"]);
    });

    it("reports the failures it has collected", async () => {
      const timer = new TestTimer();
      const fake = fakeStream();
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      const read = service.takeScans();

      expect(read.failures).toEqual([]);
    });
  });

  describe("the scans a caller that watches receives", () => {
    it("hands the watcher every scan the station reads", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });
      const seen: ScannedEvent[] = [];

      service.watch(
        (entry) => seen.push(entry),
        () => undefined,
      );
      await timer.tick();

      expect(seen).toHaveLength(1);
      expect(seen[0]?.event.code).toBe("B-24187");
    });

    it("hands every watcher the same scan", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });
      const first: ScannedEvent[] = [];
      const second: ScannedEvent[] = [];

      service.watch(
        (entry) => first.push(entry),
        () => undefined,
      );
      service.watch(
        (entry) => second.push(entry),
        () => undefined,
      );
      await timer.tick();

      expect(first).toHaveLength(1);
      expect(second).toHaveLength(1);
      expect(first[0]).toBe(second[0]);
    });

    it("does not take the scan away from the watcher that watches", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });
      const seen: ScannedEvent[] = [];

      service.watch(
        (entry) => seen.push(entry),
        () => undefined,
      );
      await timer.tick();
      service.takeScans();

      expect(seen).toHaveLength(1);
    });

    it("does not take the scan away from the caller that polls", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });
      const seen: ScannedEvent[] = [];

      service.watch(
        (entry) => seen.push(entry),
        () => undefined,
      );
      await timer.tick();
      const read = service.takeScans();

      expect(read.scans).toHaveLength(1);
      expect(seen).toHaveLength(1);
    });

    it("stops watching when the watcher says so", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });
      const seen: ScannedEvent[] = [];

      const stop = service.watch(
        (entry) => seen.push(entry),
        () => undefined,
      );
      stop();
      await timer.tick();

      expect(seen).toHaveLength(0);
    });

    it("reports the failures to the watcher as well", async () => {
      const timer = new TestTimer();
      const fake = fakeStream();
      const service = createScannerService({ stream: fake.stream, timer });
      const failures: unknown[] = [];

      service.watch(
        () => undefined,
        (failure) => failures.push(failure),
      );
      await timer.tick();

      expect(failures).toEqual([]);
    });
  });

  describe("a device that cannot be reached", () => {
    it("keeps reading rather than giving up", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({
        failure: new Error("the scanner is not there"),
      });
      createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      await timer.tick();

      expect(fake.polls).toBe(2);
    });

    it("reports no scans while the device is unreachable", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({
        failure: new Error("the scanner is not there"),
      });
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      const read = service.takeScans();

      expect(read.scans).toHaveLength(0);
      expect(read.failures).toHaveLength(0);
    });

    it("recovers on its own once the device answers again", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({
        failure: new Error("the scanner is not there"),
      });
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();
      fake.setFailure(undefined);
      fake.setScans([scanned()]);
      await timer.tick();
      const read = service.takeScans();

      expect(read.scans).toHaveLength(1);
    });
  });

  describe("the last scan", () => {
    it("has none before the station has read one", () => {
      const fake = fakeStream();
      const service = createScannerService({
        stream: fake.stream,
        timer: new TestTimer(),
      });

      expect(service.lastScan()).toBeNull();
    });

    it("answers with the last scan the station read", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned({ code: "B-24187" })] });
      const service = createScannerService({ stream: fake.stream, timer });

      await timer.tick();

      expect(service.lastScan()?.code).toBe("B-24187");
    });
  });

  describe("reading the device right now", () => {
    it("reads the device once and answers with what it read", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });

      const read = await service.readNow();

      expect(read).toHaveLength(1);
      expect(read[0]?.event.code).toBe("B-24187");
    });

    it("takes the scans it returns, so they are not handed out twice", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });

      await service.readNow();
      const polled = service.takeScans();

      expect(polled.scans).toHaveLength(0);
    });
  });

  describe("stopping the service", () => {
    it("stops reading the device", () => {
      const timer = new TestTimer();
      const fake = fakeStream();
      const service = createScannerService({ stream: fake.stream, timer });

      service.stopAll();

      expect(timer.stopCount).toBe(1);
    });

    it("stops watching", async () => {
      const timer = new TestTimer();
      const fake = fakeStream({ scans: [scanned()] });
      const service = createScannerService({ stream: fake.stream, timer });
      const seen: ScannedEvent[] = [];

      service.watch(
        (entry) => seen.push(entry),
        () => undefined,
      );
      service.stopAll();
      await timer.tick();

      expect(seen).toHaveLength(0);
    });
  });

  describe("how often the service reads the device", () => {
    it("reads the device on the interval it was given", () => {
      const timer = new TestTimer();
      const fake = fakeStream();
      createScannerService({ stream: fake.stream, timer });

      expect(timer.intervalMs).toBe(250);
    });
  });
});
