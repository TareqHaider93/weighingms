import { describe, expect, it } from "vitest";

import {
  createScaleAvailabilityTracker,
  SCALE_UNAVAILABLE_AFTER_MS,
  type AvailabilityClock,
} from "./scale-availability";
import type { ScaleReading } from "./scale-types";

/** A clock the test drives by hand, so the two-second boundary is asserted and never waited for. */
class TestClock implements AvailabilityClock {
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

describe("the availability rule", () => {
  it("keeps a scale available while it is answering", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(1_999);

    expect(tracker.isUnavailable("precision")).toBe(false);
  });

  it("calls the scale unavailable two seconds after the last good reading", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS);

    expect(tracker.isUnavailable("precision")).toBe(true);
  });

  it("does not call the scale unavailable one millisecond early", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS - 1);

    expect(tracker.isUnavailable("precision")).toBe(false);
  });

  it("does not let a failed call refresh the silence clock", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(1_500);
    // The device stops answering. The clock keeps running from the last good reading.
    tracker.observeFailure("precision");
    clock.advance(500);

    expect(tracker.isUnavailable("precision")).toBe(true);
  });

  it("calls the scale unavailable after two seconds of failures from the start", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeFailure("precision");
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS);

    expect(tracker.isUnavailable("precision")).toBe(true);
  });

  it("brings the live value back when a stable reading arrives after the outage", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS);
    expect(tracker.isUnavailable("precision")).toBe(true);

    tracker.observeReading("precision", reading({ isStable: true }));

    expect(tracker.isUnavailable("precision")).toBe(false);
  });

  it("keeps the scale unavailable while the readings are still moving", () => {
    // The flapping edge case: the connection came back, but the weight has not settled yet. The
    // operator must not be handed a moving number after a dropout.
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS);
    tracker.observeReading("precision", reading({ isStable: false }));

    expect(tracker.isUnavailable("precision")).toBe(true);
  });

  it("brings the scale back once the readings have settled", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS);
    tracker.observeReading("precision", reading({ isStable: false }));
    expect(tracker.isUnavailable("precision")).toBe(true);

    tracker.observeReading("precision", reading({ isStable: true }));

    expect(tracker.isUnavailable("precision")).toBe(false);
  });

  it("judges each scale on its own", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(SCALE_UNAVAILABLE_AFTER_MS);

    expect(tracker.isUnavailable("precision")).toBe(true);
    expect(tracker.isUnavailable("heavy-duty")).toBe(false);
  });

  it("says nothing about a scale it has never heard from", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    expect(tracker.isUnavailable("precision")).toBe(false);
    expect(tracker.availabilityOf("precision").silentForMs).toBe(0);
  });

  it("reports how long the scale has been silent", () => {
    const clock = new TestClock(1_000);
    const tracker = createScaleAvailabilityTracker({ clock });

    tracker.observeReading("precision", reading());
    clock.advance(750);

    expect(tracker.availabilityOf("precision").silentForMs).toBe(750);
  });
});
