import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { quantityFromDecimal, quantityFromMilligrams } from "./quantity";

function codeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof AppError) {
      expect(error.status).toBe(400);
      return error.code;
    }
    throw error;
  }
  throw new Error("expected the call to fail");
}

describe("quantityFromMilligrams", () => {
  it.each([0, 1, 94_000, 24_000_000, Number.MAX_SAFE_INTEGER])(
    "accepts %d mg and keeps the number as it is",
    (value) => {
      expect(quantityFromMilligrams(value)).toBe(value);
    },
  );

  it.each([
    ["a negative value", -1],
    ["a fraction", 0.5],
    ["NaN", Number.NaN],
    ["positive infinity", Number.POSITIVE_INFINITY],
    ["negative infinity", Number.NEGATIVE_INFINITY],
    ["a value beyond the safe integer range", Number.MAX_SAFE_INTEGER + 1],
    ["text instead of a number", "5" as unknown as number],
    ["nothing", undefined as unknown as number],
  ])("rejects %s", (_name, value) => {
    expect(codeOf(() => quantityFromMilligrams(value))).toBe(
      "INVALID_QUANTITY",
    );
  });
});

describe("quantityFromDecimal", () => {
  it.each([
    ["94.0", "g", 94_000],
    [94, "g", 94_000],
    ["0.0940", "kg", 94_000],
    [0.094, "kg", 94_000],
    ["24.000", "kg", 24_000_000],
    ["1.005", "g", 1_005],
    [1.005, "g", 1_005],
    ["0.1", "g", 100],
    ["0", "g", 0],
    ["0.000", "kg", 0],
    ["94.0000", "g", 94_000],
    ["0.094000", "kg", 94_000],
    ["3", "kg", 3_000_000],
    ["9007199254740.991", "g", Number.MAX_SAFE_INTEGER],
  ] as const)("converts %j %s to %d mg exactly", (input, unit, expected) => {
    expect(quantityFromDecimal(input, unit)).toBe(expected);
  });

  it.each([
    ["more than a milligram of detail in grams", "0.0004", "g"],
    ["more than a milligram of detail in kilograms", "0.0000001", "kg"],
    ["a number written with an exponent", "1e-7", "kg"],
    ["a small number that prints with an exponent", 1e-7, "kg"],
    ["a negative value", "-1", "g"],
    ["text that is not a number", "abc", "g"],
    ["an empty string", "", "g"],
    ["surrounding spaces", " 94", "g"],
    ["a missing whole part", ".5", "g"],
    ["a missing fraction", "5.", "g"],
    ["a value beyond the safe integer range", "9007199254740.992", "g"],
    ["NaN", Number.NaN, "g"],
    ["infinity", Number.POSITIVE_INFINITY, "kg"],
  ] as const)("rejects %s", (_name, input, unit) => {
    expect(codeOf(() => quantityFromDecimal(input, unit))).toBe(
      "INVALID_QUANTITY",
    );
  });

  it("rejects a unit that is not grams or kilograms", () => {
    expect(codeOf(() => quantityFromDecimal("5", "mg" as unknown as "g"))).toBe(
      "INVALID_QUANTITY",
    );
  });
});
