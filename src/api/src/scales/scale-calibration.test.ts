import { describe, expect, it } from "vitest";

import { isCalibrationDue, startOfUtcDay } from "./scale-calibration";

describe("the calibration rule", () => {
  it("calls a scale in calibration when its due date is in the future", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue("2027-03-31T00:00:00.000Z", now)).toBe(false);
  });

  it("calls a scale out of calibration when its due date has passed", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue("2026-12-03T00:00:00.000Z", now)).toBe(true);
  });

  it("calls a scale out of calibration the day after its due date", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue("2026-12-03T00:00:00.000Z", now)).toBe(true);
  });

  it("keeps a scale due today in calibration until the day ends", () => {
    // The edge case the story names. The due date is a day, so a scale due today is still good
    // for the whole of today.
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue("2026-12-04T00:00:00.000Z", now)).toBe(false);
  });

  it("keeps a scale due today in calibration at the last moment of the day", () => {
    const now = new Date("2026-12-04T23:59:59.999Z");

    expect(isCalibrationDue("2026-12-04T00:00:00.000Z", now)).toBe(false);
  });

  it("calls a scale out of calibration the moment the day after its due date begins", () => {
    const now = new Date("2026-12-05T00:00:00.000Z");

    expect(isCalibrationDue("2026-12-04T00:00:00.000Z", now)).toBe(true);
  });

  it("reads a plain date as a day", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue("2026-12-04", now)).toBe(false);
    expect(isCalibrationDue("2026-12-03", now)).toBe(true);
  });

  it("keeps a scale with no due date in calibration", () => {
    // The station must not block a scale on a fact it does not have.
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue(null, now)).toBe(false);
  });

  it("keeps a scale with an unreadable due date in calibration", () => {
    const now = new Date("2026-12-04T08:00:00.000Z");

    expect(isCalibrationDue("not a date", now)).toBe(false);
  });

  it("reads the start of a day in UTC", () => {
    expect(startOfUtcDay(new Date("2026-12-04T23:59:59.999Z"))).toBe(
      Date.parse("2026-12-04T00:00:00.000Z"),
    );
  });
});
