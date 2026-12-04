import { describe, expect, it } from "vitest";

import type { ScalePort } from "./scale-port";
import type { ScaleReading } from "./scale-types";
import {
  createRealStreamTimer,
  createWeightStream,
  isNewerReading,
  MAX_DISPLAY_LAG_MS,
  type StreamClock,
  type StreamTimer,
  type StreamedReading,
} from "./weight-stream";

/** Waits until the condition holds. Used only where a real timer is running. */
async function waitUntil(
  condition: () => boolean,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error("the condition was not met in time");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * A clock the test drives by hand. The 200 ms bound is asserted against this clock, so the test
 * proves the budget of the chain rather than the speed of one machine.
 */
class TestClock implements StreamClock {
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

  set(milliseconds: number): void {
    this.current = milliseconds;
  }
}

/** A timer the test drives by hand: the callback is run only when the test says so. */
class TestTimer implements StreamTimer {
  private callback: (() => void) | undefined;
  /** The interval the stream asked for, in milliseconds. */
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

  /** Runs one tick. */
  async tick(): Promise<void> {
    const callback = this.callback;
    if (callback === undefined) {
      return;
    }
    callback();
    // The stream's poll is asynchronous; a microtask flush lets the awaited answer arrive.
    await Promise.resolve();
    await Promise.resolve();
  }
}

function reading(overrides: Partial<ScaleReading> = {}): ScaleReading {
  return {
    scaleId: "precision",
    grossMg: 94_000,
    netMg: 94_000,
    tareMg: 0,
    isStable: true,
    readAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

/** A port the test drives: it answers with whatever the test has lined up. */
function fakePort(readings: ScaleReading[]): ScalePort {
  let index = 0;
  return {
    async listScales() {
      return [];
    },
    async getWeight() {
      const next = readings[Math.min(index, readings.length - 1)];
      index += 1;
      if (next === undefined) {
        throw new Error("no reading was lined up");
      }
      return next;
    },
    async tare() {
      throw new Error("not used here");
    },
    async getStatus(scaleId: string) {
      return {
        scaleId,
        isConnected: true,
        calibrationDueAt: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      };
    },
  };
}

describe("the live weight stream", () => {
  describe("which reading is current", () => {
    it("takes the first reading it is given", () => {
      expect(isNewerReading(reading(), undefined)).toBe(true);
    });

    it("takes a reading that is newer than the one it holds", () => {
      const held = reading({ readAt: "2026-12-04T08:00:00.000Z" });

      expect(
        isNewerReading(reading({ readAt: "2026-12-04T08:00:01.000Z" }), held),
      ).toBe(true);
    });

    it("drops a reading that is older than the one it holds", () => {
      const held = reading({ readAt: "2026-12-04T08:00:01.000Z" });

      expect(
        isNewerReading(reading({ readAt: "2026-12-04T08:00:00.000Z" }), held),
      ).toBe(false);
    });

    it("drops a reading that carries the same time but a different value", () => {
      const held = reading({
        netMg: 94_000,
        readAt: "2026-12-04T08:00:00.000Z",
      });

      expect(
        isNewerReading(
          reading({ netMg: 95_000, readAt: "2026-12-04T08:00:00.000Z" }),
          held,
        ),
      ).toBe(false);
    });

    it("accepts a reading that carries the same time and the same value", () => {
      const held = reading({ readAt: "2026-12-04T08:00:00.000Z" });

      expect(
        isNewerReading(reading({ readAt: "2026-12-04T08:00:00.000Z" }), held),
      ).toBe(true);
    });

    it("drops a reading whose timestamp cannot be read", () => {
      const held = reading({ readAt: "2026-12-04T08:00:00.000Z" });

      expect(isNewerReading(reading({ readAt: "not a time" }), held)).toBe(
        false,
      );
    });
  });

  describe("the readings the subscriber sees", () => {
    it("hands the subscriber the reading the device reported", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading({ netMg: 94_000 })]),
        clock,
        timer,
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );
      await timer.tick();

      expect(seen).toHaveLength(1);
      expect(seen[0]?.reading.netMg).toBe(94_000);
    });

    it("drops an out-of-order reading and keeps the latest by time", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:02.000Z"));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([
          reading({ netMg: 94_000, readAt: "2026-12-04T08:00:01.000Z" }),
          reading({ netMg: 50_000, readAt: "2026-12-04T08:00:00.500Z" }),
        ]),
        clock,
        timer,
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );
      await timer.tick();
      await timer.tick();

      expect(seen).toHaveLength(1);
      expect(seen[0]?.reading.netMg).toBe(94_000);
      expect(stream.latest("precision")?.netMg).toBe(94_000);
    });

    it("never hands a subscriber a reading from another scale", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading({ scaleId: "heavy-duty", netMg: 5_000 })]),
        clock,
        timer,
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );
      await timer.tick();

      expect(seen).toHaveLength(0);
      expect(stream.latest("precision")).toBeUndefined();
    });

    it("reports the device's failure to the subscriber", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const port: ScalePort = {
        async listScales() {
          return [];
        },
        async getWeight() {
          throw new Error("the scale is not answering");
        },
        async tare() {
          throw new Error("not used here");
        },
        async getStatus(scaleId: string) {
          return {
            scaleId,
            isConnected: true,
            calibrationDueAt: "2027-03-31T00:00:00.000Z",
            isCalibrationDue: false,
          };
        },
      };
      const stream = createWeightStream({ scale: port, clock, timer });
      const errors: unknown[] = [];

      stream.subscribe(
        "precision",
        () => undefined,
        (error) => errors.push(error),
      );
      await timer.tick();

      expect(errors).toHaveLength(1);
      expect((errors[0] as Error).message).toContain("not answering");
    });

    it("stops polling when the last subscriber goes away", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading()]),
        clock,
        timer,
      });

      const unsubscribe = stream.subscribe(
        "precision",
        () => undefined,
        () => undefined,
      );
      unsubscribe();

      expect(timer.stopCount).toBe(1);
    });

    it("shares one poll between two subscribers on the same scale", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const port = fakePort([reading()]);
      let calls = 0;
      const countingPort: ScalePort = {
        ...port,
        async getWeight(scaleId: string) {
          calls += 1;
          return port.getWeight(scaleId);
        },
      };
      const stream = createWeightStream({
        scale: countingPort,
        clock,
        timer,
      });

      stream.subscribe(
        "precision",
        () => undefined,
        () => undefined,
      );
      stream.subscribe(
        "precision",
        () => undefined,
        () => undefined,
      );
      await timer.tick();

      expect(calls).toBe(1);
    });

    it("keeps polling while another subscriber is still listening", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const port = fakePort([reading()]);
      let calls = 0;
      const countingPort: ScalePort = {
        ...port,
        async getWeight(scaleId: string) {
          calls += 1;
          return port.getWeight(scaleId);
        },
      };
      const stream = createWeightStream({
        scale: countingPort,
        clock,
        timer,
      });

      const first = stream.subscribe(
        "precision",
        () => undefined,
        () => undefined,
      );
      stream.subscribe(
        "precision",
        () => undefined,
        () => undefined,
      );
      first();

      expect(timer.stopCount).toBe(0);
      await timer.tick();
      expect(calls).toBe(1);
    });

    it("does not stop a poll that was never started", () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading()]),
        clock,
        timer,
      });

      // A stream that never had a subscriber has nothing to stop; stopping it is a no-op rather
      // than an error.
      stream.stopAll();
      stream.stopAll();

      expect(timer.stopCount).toBe(0);
    });
  });

  describe("the 200 ms bound", () => {
    it("hands a reading on within the bound of the reading's own timestamp", async () => {
      const readAt = "2026-12-04T08:00:00.000Z";
      const clock = new TestClock(Date.parse(readAt));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading({ readAt })]),
        clock,
        timer,
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );
      await timer.tick();

      expect(seen).toHaveLength(1);
      expect(seen[0]?.lagMs).toBe(0);
      expect(seen[0]?.lagMs).toBeLessThanOrEqual(MAX_DISPLAY_LAG_MS);
    });

    it("still holds the bound when the device answers a whole poll interval late", async () => {
      const readAt = "2026-12-04T08:00:00.000Z";
      const clock = new TestClock(Date.parse(readAt));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading({ readAt })]),
        clock,
        timer,
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );

      // The device takes one poll interval to answer.
      clock.advance(timer.intervalMs);
      await timer.tick();

      expect(seen[0]?.lagMs).toBe(timer.intervalMs);
      expect(seen[0]?.lagMs).toBeLessThanOrEqual(MAX_DISPLAY_LAG_MS);
    });

    it("polls often enough that the bound holds even with the device's own answer time", async () => {
      const readAt = "2026-12-04T08:00:00.000Z";
      const clock = new TestClock(Date.parse(readAt));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading({ readAt })]),
        clock,
        timer,
      });

      stream.subscribe(
        "precision",
        () => undefined,
        () => undefined,
      );

      // The budget is the polling interval plus the device's answer time. The device answers within
      // the bound of its own cadence, so the sum must still be inside the bound.
      expect(timer.intervalMs).toBeLessThanOrEqual(MAX_DISPLAY_LAG_MS / 2);
    });

    it("reports the lag of a reading that arrived after a slow answer", async () => {
      const readAt = "2026-12-04T08:00:00.000Z";
      const clock = new TestClock(Date.parse(readAt));
      const timer = new TestTimer();
      const stream = createWeightStream({
        scale: fakePort([reading({ readAt })]),
        clock,
        timer,
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );
      clock.advance(120);
      await timer.tick();

      expect(seen[0]?.lagMs).toBe(120);
      expect(seen[0]?.lagMs).toBeLessThanOrEqual(MAX_DISPLAY_LAG_MS);
    });
  });

  describe("the real timer", () => {
    it("runs the callback on an interval and stops it again", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createWeightStream({
        scale: fakePort([reading()]),
        clock,
        timer: createRealStreamTimer(),
      });
      const seen: StreamedReading[] = [];

      const unsubscribe = stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );

      // The timer really runs, so the test waits for the reading rather than driving it. The wait is
      // bounded by the polling interval, so it cannot hang.
      await waitUntil(() => seen.length > 0, 1_000);
      unsubscribe();

      expect(seen).toHaveLength(1);
      expect(stream.latest("precision")?.netMg).toBe(94_000);
    });

    it("stops every poll when the stream is shut down", async () => {
      const clock = new TestClock(Date.parse("2026-12-04T08:00:00.000Z"));
      const stream = createWeightStream({
        scale: fakePort([reading()]),
        clock,
        timer: createRealStreamTimer(),
      });
      const seen: StreamedReading[] = [];

      stream.subscribe(
        "precision",
        (streamed) => seen.push(streamed),
        () => undefined,
      );
      await waitUntil(() => seen.length > 0, 1_000);
      stream.stopAll();

      const countAtShutdown = seen.length;
      await new Promise((resolve) => setTimeout(resolve, 120));

      expect(seen).toHaveLength(countAtShutdown);
      expect(stream.latest("precision")).toBeUndefined();
    });
  });
});
