import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { quantityFromDecimal, quantityFromMilligrams } from "./quantity";
import { createScaleProfile } from "./scale-profile";
import { createScaleSelectionRule, selectScale } from "./scale-selection";

const precision = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});
const heavyDuty = createScaleProfile({
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
});
const rule = createScaleRuleFor(3_000_000);

function createScaleRuleFor(thresholdMg: number) {
  return createScaleSelectionRule({
    thresholdMg,
    atOrBelow: precision,
    above: heavyDuty,
  });
}

function failureOf(action: () => unknown): AppError {
  try {
    action();
  } catch (error) {
    if (error instanceof AppError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("createScaleSelectionRule", () => {
  it("creates a rule and returns it unchangeable", () => {
    expect(rule.thresholdMg).toBe(3_000_000);
    expect(rule.atOrBelow).toBe(precision);
    expect(rule.above).toBe(heavyDuty);
    expect(Object.isFrozen(rule)).toBe(true);
  });

  it("accepts a threshold equal to the first profile's capacity", () => {
    expect(() => createScaleRuleFor(3_000_000)).not.toThrow();
  });

  it.each([
    ["a zero threshold", 0],
    ["a negative threshold", -1],
    ["a fractional threshold", 1.5],
    ["a threshold above the first profile's capacity", 3_000_001],
  ])("rejects %s", (_name, thresholdMg) => {
    const error = failureOf(() => createScaleRuleFor(thresholdMg));

    expect(error.code).toBe("INVALID_SCALE_RULE");
    expect(error.status).toBe(400);
  });

  it("rejects a second profile that is not larger than the first", () => {
    const error = failureOf(() =>
      createScaleSelectionRule({
        thresholdMg: 3_000_000,
        atOrBelow: precision,
        above: precision,
      }),
    );

    expect(error.code).toBe("INVALID_SCALE_RULE");
  });
});

describe("selectScale", () => {
  it.each([
    ["1.500 kg", "1.500", precision],
    ["5.000 kg", "5.000", heavyDuty],
    ["exactly 3.000 kg", "3.000", precision],
    ["3.001 kg", "3.001", heavyDuty],
    ["the smallest possible target, 1 mg", "0.000001", precision],
    ["exactly the Heavy-Duty capacity, 32.000 kg", "32.000", heavyDuty],
  ])("chooses the right scale for %s", (_name, kilograms, expected) => {
    expect(selectScale(quantityFromDecimal(kilograms, "kg"), rule)).toBe(
      expected,
    );
  });

  it("follows a changed threshold: with 4 kg, 3.500 kg is a Precision weighing", () => {
    const raisedPrecision = createScaleProfile({
      id: "precision",
      name: "Precision Scale",
      capacityMg: 5_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
    });
    const fourKilogramRule = createScaleSelectionRule({
      thresholdMg: 4_000_000,
      atOrBelow: raisedPrecision,
      above: heavyDuty,
    });

    expect(
      selectScale(quantityFromDecimal("3.500", "kg"), fourKilogramRule),
    ).toBe(raisedPrecision);
    expect(
      selectScale(quantityFromDecimal("4.001", "kg"), fourKilogramRule),
    ).toBe(heavyDuty);
  });

  it("rejects a target of zero", () => {
    const error = failureOf(() => selectScale(quantityFromMilligrams(0), rule));

    expect(error.code).toBe("INVALID_TARGET");
    expect(error.status).toBe(400);
    expect(error.details).toEqual({ targetMg: 0 });
  });

  it("rejects a target that no scale can hold", () => {
    const error = failureOf(() =>
      selectScale(quantityFromDecimal("32.001", "kg"), rule),
    );

    expect(error.code).toBe("TARGET_EXCEEDS_CAPACITY");
    expect(error.details).toEqual({
      targetMg: 32_001_000,
      capacityMg: 32_000_000,
    });
  });
});
