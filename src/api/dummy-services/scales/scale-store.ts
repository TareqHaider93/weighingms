import { DummyError } from "../dummy-error";
import { isCalibrationDue } from "../simulator/calibration";

import {
  createSeedScaleStates,
  type SeedScaleState,
} from "./scale-definitions";
import { createScenario, type Scenario, type ScenarioName } from "./scenario";
import {
  createWeightReading,
  roundToResolution,
  type WeightReading,
} from "./weight-reading";

/**
 * The timer a scenario runs on. It is injected so a test can drive the curve by hand instead of waiting
 * for real time.
 */
export interface ScenarioTimer {
  start(callback: () => void): void;
  stop(): void;
}

/** How often the simulator moves the weight, in milliseconds. The prototype's own cadence. */
export const SCENARIO_INTERVAL_MS = 34;

/**
 * The real timer: a step every 34 ms, which is about 29 steps per second. The handle is kept here so
 * `stop` can clear the interval it started.
 */
export function createRealScenarioTimer(): ScenarioTimer {
  let handle: ReturnType<typeof setInterval> | undefined;

  return {
    start(callback) {
      handle = setInterval(callback, SCENARIO_INTERVAL_MS);
      handle.unref?.();
    },
    stop() {
      if (handle !== undefined) {
        clearInterval(handle);
        handle = undefined;
      }
    },
  };
}

/** The state of one scale: what is on it, the tare in force, and the scenario in progress. */
export type ScaleState = SeedScaleState;

/** What the status endpoint reports about a scale. */
export interface ScaleStatus {
  scaleId: string;
  isConnected: boolean;
  calibrationDueDate: string | null;
  /** True once the scale is past its calibration date. The date above stays, beside it. */
  isCalibrationDue: boolean;
}

/** The summary the scale list reports. */
export interface ScaleSummary {
  scaleId: string;
  name: string;
  capacityMg: number;
  resolutionMg: number;
  displayDecimals: number;
  isConnected: boolean;
}

export interface ScaleStoreOptions {
  /** The clock for the readings' timestamps. Tests pass a fixed one. */
  now?: () => Date;
  /** The timer the scenarios run on. Tests pass one they drive by hand. */
  timer?: ScenarioTimer;
}

export interface ScaleStore {
  list(): ScaleSummary[];
  find(scaleId: string): ScaleState | undefined;
  read(scaleId: string): WeightReading;
  tare(scaleId: string): WeightReading;
  status(scaleId: string): ScaleStatus;
  startScenario(
    scaleId: string,
    name: ScenarioName,
    targetMg: number,
    toleranceMg: number,
  ): void;
  setConnected(scaleId: string, isConnected: boolean): void;
  /** Sets the calibration due date of a scale, so the presenter can put a scale past its date. */
  setCalibrationDueDate(scaleId: string, calibrationDueDate: string): void;
  reset(scaleId: string): void;
  resetAll(): void;
  /** Stops any running scenario. The store calls this when the process shuts down. */
  stopAll(): void;
}

/** The in-memory state of the dummy scales. A reset returns them to a known state. */
export function createScaleStore({
  now = () => new Date(),
  timer = createRealScenarioTimer(),
}: ScaleStoreOptions = {}): ScaleStore {
  let scales = createSeedScaleStates();
  const scenarios = new Map<string, Scenario>();

  function requireScale(scaleId: string): ScaleState {
    const scale = scales.find((entry) => entry.scaleId === scaleId);
    if (scale === undefined) {
      throw new DummyError(
        404,
        "SCALE_NOT_FOUND",
        `Scale ${scaleId} does not exist`,
      );
    }
    return scale;
  }

  function stopTimer(): void {
    timer.stop();
  }

  function readScale(scaleId: string): WeightReading {
    const scale = requireScale(scaleId);
    const scenario = scenarios.get(scaleId);
    return createWeightReading({
      grossMg: scale.grossMg,
      tareMg: scale.tareMg,
      profile: scale.profile,
      isStable: scenario === undefined || scenario.isSettled,
      readAt: now(),
    });
  }

  function startTimer(scaleId: string): void {
    stopTimer();
    timer.start(() => {
      const scenario = scenarios.get(scaleId);
      if (scenario === undefined) {
        stopTimer();
        return;
      }
      const scale = requireScale(scaleId);
      scale.grossMg = scenario.advance();
      if (scenario.isSettled) {
        stopTimer();
      }
    });
  }

  return {
    list() {
      return scales.map((scale) => ({
        scaleId: scale.scaleId,
        name: scale.profile.name,
        capacityMg: scale.profile.capacityMg,
        resolutionMg: scale.profile.resolutionMg,
        displayDecimals: scale.profile.displayDecimals,
        isConnected: scale.isConnected,
      }));
    },

    find: (scaleId) => scales.find((scale) => scale.scaleId === scaleId),

    read: (scaleId) => readScale(scaleId),

    tare(scaleId) {
      const scale = requireScale(scaleId);
      // The tare is the weight the scale is showing, so it is rounded to the resolution like every
      // other reading. A tare taken from the unrounded weight would leave a residue of one step.
      scale.tareMg = roundToResolution(scale.grossMg, scale.profile);
      return readScale(scaleId);
    },

    status(scaleId) {
      const scale = requireScale(scaleId);
      return {
        scaleId: scale.scaleId,
        isConnected: scale.isConnected,
        calibrationDueDate: scale.calibrationDueDate,
        isCalibrationDue: isCalibrationDue(scale.calibrationDueDate, now()),
      };
    },

    startScenario(scaleId, name, targetMg, toleranceMg) {
      const scale = requireScale(scaleId);
      if (!scale.isConnected) {
        throw new DummyError(
          409,
          "SCALE_NOT_CONNECTED",
          `Scale ${scaleId} is not connected`,
        );
      }

      scenarios.delete(scaleId);
      stopTimer();

      const scenario = createScenario({ name, targetMg, toleranceMg });
      scale.grossMg = scenario.currentMg;

      if (scenario.isSettled) {
        return;
      }

      scenarios.set(scaleId, scenario);
      startTimer(scaleId);
    },

    setConnected(scaleId, isConnected) {
      const scale = requireScale(scaleId);
      scale.isConnected = isConnected;
    },

    setCalibrationDueDate(scaleId, calibrationDueDate) {
      const scale = requireScale(scaleId);
      scale.calibrationDueDate = calibrationDueDate;
    },

    reset(scaleId) {
      requireScale(scaleId);
      scenarios.delete(scaleId);
      stopTimer();
      const scale = requireScale(scaleId);
      scale.grossMg = 0;
      scale.tareMg = 0;
    },

    resetAll() {
      scenarios.clear();
      stopTimer();
      scales = createSeedScaleStates();
    },

    stopAll() {
      scenarios.clear();
      stopTimer();
    },
  };
}
