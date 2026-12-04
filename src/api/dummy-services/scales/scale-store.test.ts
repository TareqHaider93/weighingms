import { describe, expect, it } from "vitest";

import { createScaleStore } from "./scale-store";
import { SCENARIO_NAMES } from "./scenario";

const NOW = new Date("2026-12-01T08:00:00.000Z");

const TARGET_MG = 1_240_000;
const TOLERANCE_MG = 6_000;

/** A timer the test drives by hand, so the curve never depends on real time. */
function createManualTimer() {
  let tick: (() => void) | undefined;
  let isRunning = false;
  return {
    start(callback: () => void) {
      tick = callback;
      isRunning = true;
    },
    stop() {
      tick = undefined;
      isRunning = false;
    },
    get isRunning() {
      return isRunning;
    },
    tick(times = 1) {
      for (let index = 0; index < times; index += 1) {
        tick?.();
      }
    },
  };
}

function build() {
  const timer = createManualTimer();
  const store = createScaleStore({
    now: () => NOW,
    timer,
  });
  return { store, timer };
}

describe("createScaleStore", () => {
  it("lists the two training scales", () => {
    const { store } = build();

    const scales = store.list();

    expect(scales.map((scale) => scale.scaleId)).toEqual([
      "precision",
      "heavy-duty",
    ]);
  });

  it("starts every scale at zero, connected and with no tare", () => {
    const { store } = build();

    const scale = store.find("precision");
    if (scale === undefined) {
      throw new Error("expected the precision scale");
    }

    expect(scale.grossMg).toBe(0);
    expect(scale.tareMg).toBe(0);
    expect(scale.isConnected).toBe(true);
  });

  it("finds a scale by its id and does not find an unknown one", () => {
    const { store } = build();

    expect(store.find("heavy-duty")).toBeDefined();
    expect(store.find("no-such-scale")).toBeUndefined();
  });

  it("reports a stable reading when nothing is moving", () => {
    const { store } = build();

    const reading = store.read("precision");

    expect(reading.grossMg).toBe(0);
    expect(reading.netMg).toBe(0);
    expect(reading.isStable).toBe(true);
    expect(reading.readAt).toBe("2026-12-01T08:00:00.000Z");
  });

  it("takes the current gross weight as the tare and zeroes the net reading", () => {
    const { store } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    const tare = store.tare("precision");

    expect(tare.tareMg).toBe(store.read("precision").grossMg);
    expect(store.read("precision").netMg).toBe(0);
  });

  it("keeps the gross weight when a tare is taken", () => {
    const { store } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    const before = store.read("precision").grossMg;
    store.tare("precision");

    expect(store.read("precision").grossMg).toBe(before);
  });

  it("keeps the tare until it is taken again", () => {
    const { store } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    store.tare("precision");
    const tare = store.read("precision").tareMg;

    store.read("precision");

    expect(store.read("precision").tareMg).toBe(tare);
  });

  it("rounds the gross weight down to the scale's resolution", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    timer.tick(3);

    const reading = store.read("precision");
    expect(reading.grossMg % 100).toBe(0);
  });

  it("rounds the heavy-duty scale's gross weight to its own resolution", () => {
    const { store, timer } = build();
    store.startScenario("heavy-duty", "dispense", TARGET_MG, TOLERANCE_MG);

    timer.tick(3);

    const reading = store.read("heavy-duty");
    expect(reading.grossMg % 1_000).toBe(0);
  });

  it("reports the weight as unstable while a scenario is moving", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    timer.tick(1);

    expect(store.read("precision").isStable).toBe(false);
  });

  it("reports the weight as stable once the scenario has landed", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    timer.tick(500);

    expect(store.read("precision").isStable).toBe(true);
  });

  it("stops the timer once the scenario has landed", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    expect(timer.isRunning).toBe(true);

    timer.tick(500);

    expect(timer.isRunning).toBe(false);
  });

  it("stops a running scenario when a new one starts", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    timer.tick(5);
    const before = store.read("precision").grossMg;

    store.startScenario("precision", "enter-range", TARGET_MG, TOLERANCE_MG);

    expect(store.read("precision").grossMg).toBe(0);
    expect(before).toBeGreaterThan(0);
  });

  it("does not move the other scale while one scenario runs", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    timer.tick(10);

    expect(store.read("heavy-duty").grossMg).toBe(0);
    expect(store.read("heavy-duty").isStable).toBe(true);
  });

  it("resets the weight to zero", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    timer.tick(5);

    store.reset("precision");

    expect(store.read("precision").grossMg).toBe(0);
    expect(store.read("precision").tareMg).toBe(0);
    expect(store.read("precision").isStable).toBe(true);
  });

  it("refuses a scenario on a disconnected scale", () => {
    const { store } = build();
    store.setConnected("precision", false);

    expect(() =>
      store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG),
    ).toThrow(/not connected/i);
  });

  it("runs a scenario again once the scale is connected", () => {
    const { store } = build();
    store.setConnected("precision", false);
    store.setConnected("precision", true);

    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    expect(store.read("precision").isStable).toBe(false);
  });

  it("gives the connected state and the calibration due date in the status", () => {
    const { store } = build();

    const status = store.status("precision");

    expect(status.scaleId).toBe("precision");
    expect(status.isConnected).toBe(true);
    expect(status.calibrationDueDate).not.toBeNull();
    expect(Number.isNaN(Date.parse(status.calibrationDueDate ?? ""))).toBe(
      false,
    );
  });

  it("says a disconnected scale is disconnected", () => {
    const { store } = build();
    store.setConnected("heavy-duty", false);

    expect(store.status("heavy-duty").isConnected).toBe(false);
  });

  it("says a scale with a due date in the future is in calibration", () => {
    const { store } = build();

    const status = store.status("precision");

    expect(status.isCalibrationDue).toBe(false);
    expect(status.calibrationDueDate).not.toBeNull();
  });

  it("says a scale past its due date is out of calibration", () => {
    const { store } = build();
    store.setCalibrationDueDate("precision", "2020-01-01");

    const status = store.status("precision");

    expect(status.isCalibrationDue).toBe(true);
    expect(status.calibrationDueDate).toBe("2020-01-01");
  });

  it("keeps the due date beside the calibration state", () => {
    const { store } = build();

    const status = store.status("precision");

    expect(Object.keys(status)).toContain("calibrationDueDate");
    expect(Object.keys(status)).toContain("isCalibrationDue");
  });

  it("returns every scale to its starting state on reset", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    timer.tick(5);
    store.tare("precision");
    store.setConnected("heavy-duty", false);

    store.resetAll();

    expect(store.read("precision").grossMg).toBe(0);
    expect(store.read("precision").tareMg).toBe(0);
    expect(store.status("heavy-duty").isConnected).toBe(true);
  });

  it("runs a scenario for every scenario name", () => {
    const { store } = build();

    for (const name of SCENARIO_NAMES) {
      store.startScenario("precision", name, TARGET_MG, TOLERANCE_MG);
      // A reset lands at once, so it is the only scenario that is already stable.
      const isExpectedStable = name === "reset";
      expect(store.read("precision").isStable).toBe(isExpectedStable);
    }
  });

  it("leaves the weight at zero for a reset scenario", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    timer.tick(5);

    store.startScenario("precision", "reset", TARGET_MG, TOLERANCE_MG);

    expect(store.read("precision").grossMg).toBe(0);
    expect(store.read("precision").isStable).toBe(true);
  });

  it("stops every running scenario when the dummy shuts down", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    store.stopAll();

    expect(timer.isRunning).toBe(false);
  });

  it("does not move the weight after the dummy has shut down", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);
    timer.tick(5);
    const before = store.read("precision").grossMg;

    store.stopAll();
    timer.tick(5);

    expect(store.read("precision").grossMg).toBe(before);
  });

  it("stops the timer when the scale it was running for is reset", () => {
    const { store, timer } = build();
    store.startScenario("precision", "dispense", TARGET_MG, TOLERANCE_MG);

    store.reset("precision");

    expect(timer.isRunning).toBe(false);
  });

  it("refuses an unknown scale", () => {
    const { store } = build();

    expect(() => store.read("no-such-scale")).toThrow(/does not exist/);
    expect(() => store.status("no-such-scale")).toThrow(/does not exist/);
    expect(() => store.tare("no-such-scale")).toThrow(/does not exist/);
    expect(() => store.reset("no-such-scale")).toThrow(/does not exist/);
    expect(() => store.setConnected("no-such-scale", false)).toThrow(
      /does not exist/,
    );
    expect(() =>
      store.startScenario("no-such-scale", "dispense", TARGET_MG, TOLERANCE_MG),
    ).toThrow(/does not exist/);
  });

  it("uses the real clock and the real timer when none are given", () => {
    const store = createScaleStore();

    const reading = store.read("precision");

    expect(Number.isNaN(Date.parse(reading.readAt))).toBe(false);
  });
});
