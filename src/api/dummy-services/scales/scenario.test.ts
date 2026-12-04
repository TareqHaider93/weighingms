import { describe, expect, it } from "vitest";

import {
  createScenario,
  landingWeightMg,
  scenarioStepMg,
  SCENARIO_NAMES,
  type ScenarioName,
} from "./scenario";

const TARGET_MG = 1_240_000;
const TOLERANCE_MG = 6_000;

function run(name: ScenarioName, steps: number) {
  const scenario = createScenario({
    name,
    targetMg: TARGET_MG,
    toleranceMg: TOLERANCE_MG,
  });
  const weights: number[] = [];
  for (let index = 0; index < steps; index += 1) {
    weights.push(scenario.advance());
  }
  return { scenario, weights };
}

describe("SCENARIO_NAMES", () => {
  it("names the five scenarios of the unit brief", () => {
    expect(SCENARIO_NAMES).toEqual([
      "dispense",
      "enter-range",
      "stall",
      "overshoot",
      "reset",
    ]);
  });
});

describe("landingWeightMg", () => {
  it("lands a dispense just over the target, inside the band", () => {
    expect(landingWeightMg("dispense", TARGET_MG, TOLERANCE_MG)).toBe(
      TARGET_MG + 0.4 * TOLERANCE_MG,
    );
  });

  it("lands an enter-range exactly on the target", () => {
    expect(landingWeightMg("enter-range", TARGET_MG, TOLERANCE_MG)).toBe(
      TARGET_MG,
    );
  });

  it("lands a stall below the lower bound of the acceptable range", () => {
    const landing = landingWeightMg("stall", TARGET_MG, TOLERANCE_MG);

    expect(landing).toBe(TARGET_MG - 1.5 * TOLERANCE_MG);
    expect(landing).toBeLessThan(TARGET_MG - TOLERANCE_MG);
  });

  it("lands an overshoot well above the upper bound of the acceptable range", () => {
    const landing = landingWeightMg("overshoot", TARGET_MG, TOLERANCE_MG);

    expect(landing).toBe(TARGET_MG + 4.8 * TOLERANCE_MG);
    expect(landing).toBeGreaterThan(TARGET_MG + TOLERANCE_MG);
  });

  it("lands a reset at zero", () => {
    expect(landingWeightMg("reset", TARGET_MG, TOLERANCE_MG)).toBe(0);
  });
});

describe("scenarioStepMg", () => {
  const LANDING_MG = TARGET_MG + 0.4 * TOLERANCE_MG;

  it("moves quickly at first", () => {
    const step = scenarioStepMg({
      currentMg: 0,
      targetMg: TARGET_MG,
      landingMg: LANDING_MG,
    });

    expect(step).toBe(Math.max(TARGET_MG * 0.004, LANDING_MG * 0.055));
  });

  it("eases off as the target approaches", () => {
    const first = scenarioStepMg({
      currentMg: 0,
      targetMg: TARGET_MG,
      landingMg: LANDING_MG,
    });
    const later = scenarioStepMg({
      currentMg: TARGET_MG - 1_000,
      targetMg: TARGET_MG,
      landingMg: LANDING_MG,
    });

    expect(later).toBeLessThan(first);
  });

  it("takes at least the fast constant step, so it never crawls", () => {
    const step = scenarioStepMg({
      currentMg: LANDING_MG - 10,
      targetMg: TARGET_MG,
      landingMg: LANDING_MG,
    });

    expect(step).toBe(TARGET_MG * 0.004);
  });

  it("is zero once the landing point has been reached", () => {
    const step = scenarioStepMg({
      currentMg: LANDING_MG,
      targetMg: TARGET_MG,
      landingMg: LANDING_MG,
    });

    expect(step).toBe(0);
  });
});

describe("createScenario", () => {
  it("starts at zero and is not settled", () => {
    const scenario = createScenario({
      name: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    expect(scenario.currentMg).toBe(0);
    expect(scenario.isSettled).toBe(false);
  });

  it("rises quickly and then eases as it nears the target", () => {
    const { weights } = run("dispense", 60);

    // The step sizes shrink as the target approaches: that is the easing.
    const steps = weights.map((weight, index) => {
      const previous = weights[index - 1] ?? 0;
      return index === 0 ? weight : weight - previous;
    });
    const earlyAverage =
      steps.slice(0, 10).reduce((sum, value) => sum + value, 0) / 10;
    const lateAverage =
      steps.slice(50).reduce((sum, value) => sum + value, 0) / 10;

    expect(earlyAverage).toBeGreaterThan(lateAverage);
  });

  it("never decreases the weight", () => {
    const { weights } = run("overshoot", 200);

    for (let index = 1; index < weights.length; index += 1) {
      expect(weights[index]).toBeGreaterThanOrEqual(weights[index - 1] ?? 0);
    }
  });

  it("settles exactly on the landing weight", () => {
    const scenario = createScenario({
      name: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    for (let index = 0; index < 500; index += 1) {
      scenario.advance();
    }

    expect(scenario.currentMg).toBe(
      landingWeightMg("dispense", TARGET_MG, TOLERANCE_MG),
    );
    expect(scenario.isSettled).toBe(true);
  });

  it("keeps a stall below the acceptable range all the way", () => {
    const scenario = createScenario({
      name: "stall",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    for (let index = 0; index < 500; index += 1) {
      scenario.advance();
      expect(scenario.currentMg).toBeLessThan(TARGET_MG - TOLERANCE_MG);
    }
  });

  it("passes through the acceptable range before it exceeds it", () => {
    const { weights } = run("overshoot", 500);

    const isInsideRange = weights.some(
      (weight) =>
        weight >= TARGET_MG - TOLERANCE_MG &&
        weight <= TARGET_MG + TOLERANCE_MG,
    );
    const isAboveRange = weights.some(
      (weight) => weight > TARGET_MG + TOLERANCE_MG,
    );

    expect(isInsideRange).toBe(true);
    expect(isAboveRange).toBe(true);
    const firstAbove = weights.findIndex(
      (weight) => weight > TARGET_MG + TOLERANCE_MG,
    );
    const lastInside = weights.findLastIndex(
      (weight) => weight <= TARGET_MG + TOLERANCE_MG,
    );
    expect(lastInside).toBeLessThan(firstAbove);
  });

  it("lands a dispense inside the acceptable range", () => {
    const landing = landingWeightMg("dispense", TARGET_MG, TOLERANCE_MG);

    expect(landing).toBeGreaterThanOrEqual(TARGET_MG - TOLERANCE_MG);
    expect(landing).toBeLessThanOrEqual(TARGET_MG + TOLERANCE_MG);
  });

  it("lands an enter-range inside the acceptable range", () => {
    const landing = landingWeightMg("enter-range", TARGET_MG, TOLERANCE_MG);

    expect(landing).toBeGreaterThanOrEqual(TARGET_MG - TOLERANCE_MG);
    expect(landing).toBeLessThanOrEqual(TARGET_MG + TOLERANCE_MG);
  });

  it("resets to zero without moving at all", () => {
    const scenario = createScenario({
      name: "reset",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    expect(scenario.advance()).toBe(0);
    expect(scenario.currentMg).toBe(0);
    expect(scenario.isSettled).toBe(true);
  });

  it("does nothing once it has settled", () => {
    const scenario = createScenario({
      name: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });
    for (let index = 0; index < 500; index += 1) {
      scenario.advance();
    }
    const settledAt = scenario.currentMg;

    expect(scenario.advance()).toBe(settledAt);
  });

  it("keeps every weight a whole number of milligrams", () => {
    const { weights } = run("dispense", 100);

    for (const weight of weights) {
      expect(Number.isSafeInteger(weight)).toBe(true);
    }
  });
});
