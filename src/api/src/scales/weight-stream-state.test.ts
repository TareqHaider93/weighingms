import { describe, expect, it } from "vitest";

import type { ScalePort } from "./scale-port";
import type { ScaleReading } from "./scale-types";
import {
  createWeightStream,
  type StreamClock,
  type StreamTimer,
  type StreamedReading,
} from "./weight-stream";

/** A clock the test drives by hand. */
class TestClock implements StreamClock {
  private current: number;

  constructor(start: number) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }
}

/** A timer the test drives by hand: the callback is run only when the test says so. */
class TestTimer implements StreamTimer {
  private callback: (() => void) | undefined;

  start(callback: () => void): unknown {
    this.callback = callback;
    return Symbol("handle");
  }

  stop(): void {
    this.callback = undefined;
  }

  async tick(): Promise<void> {
    const callback = this.callback;
    if (callback === undefined) {
      return;
    }
    callback();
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

describe("the live weight stream's widened read", () => {
  it("prefers the adapter's tolerant read when it offers one", async () => {
    const calls: string[] = [];
    const port: ScalePort = {
      async listScales() {
        return [];
      },
      async getWeight() {
        calls.push("getWeight");
        return reading();
      },
      async tare() {
        throw new Error("not used here");
      },
      async getWeightState() {
        calls.push("getWeightState");
        return reading();
      },
    };
    const timer = new TestTimer();
    const stream = createWeightStream({
      scale: port,
      clock: new TestClock(Date.parse("2026-12-04T08:00:00.000Z")),
      timer,
    });
    const seen: StreamedReading[] = [];

    stream.subscribe(
      "precision",
      (streamed) => seen.push(streamed),
      () => undefined,
    );
    await timer.tick();

    expect(calls).toEqual(["getWeightState"]);
    expect(seen).toHaveLength(1);
  });

  it("falls back to the strict read when the adapter has not been widened", async () => {
    const calls: string[] = [];
    const port: ScalePort = {
      async listScales() {
        return [];
      },
      async getWeight() {
        calls.push("getWeight");
        return reading();
      },
      async tare() {
        throw new Error("not used here");
      },
    };
    const timer = new TestTimer();
    const stream = createWeightStream({
      scale: port,
      clock: new TestClock(Date.parse("2026-12-04T08:00:00.000Z")),
      timer,
    });
    const seen: StreamedReading[] = [];

    stream.subscribe(
      "precision",
      (streamed) => seen.push(streamed),
      () => undefined,
    );
    await timer.tick();

    expect(calls).toEqual(["getWeight"]);
    expect(seen).toHaveLength(1);
  });

  it("streams a device that sends no stable flag, instead of failing the poll", async () => {
    // A device without the stable flag is there and answering; it simply cannot say the weight has
    // settled. The stream must keep going and report the reading as not stable.
    const port: ScalePort = {
      async listScales() {
        return [];
      },
      async getWeight() {
        throw new Error("the strict read refuses a reading with no flag");
      },
      async tare() {
        throw new Error("not used here");
      },
      async getWeightState() {
        return reading({ isStable: false });
      },
    };
    const timer = new TestTimer();
    const stream = createWeightStream({
      scale: port,
      clock: new TestClock(Date.parse("2026-12-04T08:00:00.000Z")),
      timer,
    });
    const seen: StreamedReading[] = [];
    const errors: unknown[] = [];

    stream.subscribe(
      "precision",
      (streamed) => seen.push(streamed),
      (error) => errors.push(error),
    );
    await timer.tick();

    expect(errors).toHaveLength(0);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.reading.isStable).toBe(false);
  });
});
