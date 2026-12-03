import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { createToleranceRule } from "./tolerance-rule";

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

describe("createToleranceRule", () => {
  it("creates a rule and returns it unchangeable", () => {
    const rule = createToleranceRule({ percentage: 2, minimumMg: 500 });

    expect(rule.percentage).toBe(2);
    expect(rule.minimumMg).toBe(500);
    expect(Object.isFrozen(rule)).toBe(true);
  });

  it("accepts a rule with no percentage and no minimum", () => {
    const rule = createToleranceRule({ percentage: 0, minimumMg: 0 });

    expect(rule.percentage).toBe(0);
    expect(rule.minimumMg).toBe(0);
  });

  it.each([
    ["a negative percentage", -1],
    ["a fractional percentage", 2.5],
    ["a non-numeric percentage", Number.NaN],
  ])("rejects %s", (_name, percentage) => {
    const error = failureOf(() =>
      createToleranceRule({ percentage, minimumMg: 500 }),
    );

    expect(error.code).toBe("INVALID_TOLERANCE_RULE");
    expect(error.status).toBe(400);
  });

  it.each([
    ["a negative minimum", -1],
    ["a fractional minimum", 100.5],
  ])("rejects %s", (_name, minimumMg) => {
    const error = failureOf(() =>
      createToleranceRule({ percentage: 2, minimumMg }),
    );

    expect(error.code).toBe("INVALID_TOLERANCE_RULE");
    expect(error.status).toBe(400);
  });
});
