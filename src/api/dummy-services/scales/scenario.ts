/** The scenarios of the dummy simulator, as named by the unit brief. */
export const SCENARIO_NAMES = [
  "dispense",
  "enter-range",
  "stall",
  "overshoot",
  "reset",
] as const;

export type ScenarioName = (typeof SCENARIO_NAMES)[number];

/** True when the name is one of the simulator's scenarios. */
export function isScenarioName(value: string): value is ScenarioName {
  return (SCENARIO_NAMES as readonly string[]).includes(value);
}

/**
 * The prototype's own arithmetic: a fast first step of 0.4% of the target, and 5.5% of whatever is
 * left, whichever is larger. The larger one wins, so the weight moves quickly while there is a lot left
 * and eases off as it nears the landing point.
 */
export const FAST_STEP_RATIO = 0.004;
export const REMAINING_STEP_RATIO = 0.055;

/** Where each scenario lands, as a multiple of the tolerance around the target. */
const DISPENSE_TOLERANCE_OFFSET = 0.4;
const STALL_TOLERANCE_OFFSET = -1.5;
const OVERSHOOT_TOLERANCE_OFFSET = 4.8;

/**
 * The weight a scenario ends at. The caller gives the target and the tolerance; the dummy derives the
 * landing point and does not judge whether it is a good one. The dummy knows nothing about recipes or
 * about what counts as acceptable (DUM-6).
 */
export function landingWeightMg(
  name: ScenarioName,
  targetMg: number,
  toleranceMg: number,
): number {
  switch (name) {
    case "dispense":
      return targetMg + DISPENSE_TOLERANCE_OFFSET * toleranceMg;
    case "enter-range":
      return targetMg;
    case "stall":
      return targetMg + STALL_TOLERANCE_OFFSET * toleranceMg;
    case "overshoot":
      return targetMg + OVERSHOOT_TOLERANCE_OFFSET * toleranceMg;
    case "reset":
      return 0;
  }
}

export interface ScenarioStepInput {
  currentMg: number;
  targetMg: number;
  /** The weight the scenario is heading for. */
  landingMg: number;
}

/**
 * The size of the next step of the easing curve. Fast while there is a lot left, easing as the target
 * approaches, and never slower than the fast constant step.
 */
export function scenarioStepMg({
  currentMg,
  targetMg,
  landingMg,
}: ScenarioStepInput): number {
  const remaining = landingMg - currentMg;
  if (remaining <= 0) {
    return 0;
  }
  return Math.max(targetMg * FAST_STEP_RATIO, remaining * REMAINING_STEP_RATIO);
}

export interface ScenarioInput {
  name: ScenarioName;
  targetMg: number;
  toleranceMg: number;
}

/** A running scenario: the weight so far and whether it has landed. */
export interface Scenario {
  readonly name: ScenarioName;
  readonly targetMg: number;
  readonly toleranceMg: number;
  /** The weight in whole milligrams. */
  readonly currentMg: number;
  /** True once the scenario has landed and stopped moving. */
  readonly isSettled: boolean;
  /** Moves the scenario on one step and returns the new weight. */
  advance(): number;
}

/**
 * The scenario engine. The curve is the prototype's: it rises quickly and eases as it nears the landing
 * point. The clock is not the engine's business — the caller decides when a step happens, so the whole
 * curve can be driven deterministically in a test without waiting for real time.
 */
export function createScenario({
  name,
  targetMg,
  toleranceMg,
}: ScenarioInput): Scenario {
  const landing = Math.max(
    0,
    Math.round(landingWeightMg(name, targetMg, toleranceMg)),
  );
  let currentMg = 0;
  // A reset lands at zero, so it is already settled: there is nothing to move.
  let isSettled = landing === 0;

  return {
    name,
    targetMg,
    toleranceMg,
    get currentMg() {
      return currentMg;
    },
    get isSettled() {
      return isSettled;
    },
    advance() {
      if (isSettled) {
        return currentMg;
      }

      const step = scenarioStepMg({
        currentMg,
        targetMg,
        landingMg: landing,
      });
      currentMg = Math.min(landing, Math.round(currentMg + step));
      if (currentMg >= landing) {
        currentMg = landing;
        isSettled = true;
      }
      return currentMg;
    },
  };
}
