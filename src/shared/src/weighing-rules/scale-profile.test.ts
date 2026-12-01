import { describe, expect, it } from "vitest";

import { AppError } from "../errors/app-error";
import { createScaleProfile } from "./scale-profile";

const precisionInput = {
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
};
const heavyDutyInput = {
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
};

function rejects(overrides: Partial<typeof precisionInput>): void {
  try {
    createScaleProfile({ ...precisionInput, ...overrides });
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("INVALID_SCALE_PROFILE");
    expect((error as AppError).status).toBe(400);
    return;
  }
  throw new Error("expected the profile to be rejected");
}

describe("createScaleProfile", () => {
  it("creates the Precision Scale and the Heavy-Duty Scale", () => {
    expect(createScaleProfile(precisionInput)).toEqual(precisionInput);
    expect(createScaleProfile(heavyDutyInput)).toEqual(heavyDutyInput);
  });

  it("returns a profile that cannot be changed", () => {
    const profile = createScaleProfile(precisionInput);

    expect(Object.isFrozen(profile)).toBe(true);
  });

  it.each([
    ["a display step equal to the resolution", { displayDecimals: 4 }],
    ["a display step finer than the resolution", { displayDecimals: 5 }],
    [
      "a resolution that is a whole multiple of the display step",
      { resolutionMg: 1_000, displayDecimals: 4 },
    ],
    ["the finest display, one milligram", { displayDecimals: 6 }],
    [
      "no decimals, for a one kilogram resolution",
      { resolutionMg: 1_000_000, displayDecimals: 0 },
    ],
    [
      "a resolution equal to the capacity",
      { capacityMg: 100, resolutionMg: 100 },
    ],
  ])("accepts %s", (_name, overrides) => {
    expect(() =>
      createScaleProfile({ ...precisionInput, ...overrides }),
    ).not.toThrow();
  });

  it.each([
    ["a zero capacity", { capacityMg: 0 }],
    ["a zero resolution", { resolutionMg: 0 }],
    ["a resolution above the capacity", { resolutionMg: 3_000_001 }],
    ["a negative number of decimals", { displayDecimals: -1 }],
    ["more than 6 decimals", { displayDecimals: 7 }],
    ["a fractional number of decimals", { displayDecimals: 1.5 }],
    [
      "a display step coarser than the resolution",
      { resolutionMg: 50, displayDecimals: 4 },
    ],
    [
      "a resolution that is not a multiple of the display step",
      { resolutionMg: 150, displayDecimals: 4 },
    ],
    ["an empty id", { id: "" }],
    ["a blank name", { name: "   " }],
    ["a capacity that is not a whole number", { capacityMg: 1.5 }],
  ])("rejects %s", (_name, overrides) => {
    rejects(overrides);
  });
});
