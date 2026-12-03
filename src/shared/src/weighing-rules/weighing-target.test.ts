import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { quantityFromMilligrams } from "./quantity";
import { acceptableRange, createWeighingTarget } from "./weighing-target";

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

describe("createWeighingTarget", () => {
  it("derives an inclusive range around the target", () => {
    const target = createWeighingTarget({ targetMg: 94_000, toleranceMg: 500 });

    expect(target.targetMg).toBe(94_000);
    expect(target.toleranceMg).toBe(500);
    expect(target.minMg).toBe(93_500);
    expect(target.maxMg).toBe(94_500);
    expect(Object.isFrozen(target)).toBe(true);
  });

  it("derives the PDF's kilogram range", () => {
    const target = createWeighingTarget({
      targetMg: 1_000_000,
      toleranceMg: 10_000,
    });

    expect(target.minMg).toBe(990_000);
    expect(target.maxMg).toBe(1_010_000);
  });

  it("clamps the lower bound at zero when the tolerance exceeds the target", () => {
    const target = createWeighingTarget({
      targetMg: 1_000,
      toleranceMg: 2_000,
    });

    expect(target.minMg).toBe(0);
    expect(target.maxMg).toBe(3_000);
  });

  it("collapses the range onto the target when there is no tolerance", () => {
    const target = createWeighingTarget({ targetMg: 94_000, toleranceMg: 0 });

    expect(target.minMg).toBe(94_000);
    expect(target.maxMg).toBe(94_000);
  });

  it.each([
    ["a target of zero", 0],
    ["a negative target", -1],
    ["a fractional target", 94_000.5],
  ])("rejects %s", (_name, targetMg) => {
    const error = failureOf(() =>
      createWeighingTarget({ targetMg, toleranceMg: 500 }),
    );

    expect(error.code).toBe("INVALID_TARGET");
    expect(error.status).toBe(400);
  });

  it.each([
    ["a negative tolerance", -1],
    ["a fractional tolerance", 500.5],
  ])("rejects %s", (_name, toleranceMg) => {
    const error = failureOf(() =>
      createWeighingTarget({ targetMg: 94_000, toleranceMg }),
    );

    expect(error.code).toBe("INVALID_TOLERANCE");
    expect(error.status).toBe(400);
  });
});

describe("acceptableRange", () => {
  it("derives the inclusive band", () => {
    const range = acceptableRange(
      quantityFromMilligrams(94_000),
      quantityFromMilligrams(500),
    );

    expect(range.minMg).toBe(93_500);
    expect(range.maxMg).toBe(94_500);
  });

  it("clamps the lower bound at zero", () => {
    const range = acceptableRange(
      quantityFromMilligrams(1_000),
      quantityFromMilligrams(2_000),
    );

    expect(range.minMg).toBe(0);
  });
});
