import { describe, expect, it } from "vitest";

import { isCalibrationDue, parseCalibrationRequest } from "./calibration";

const NOW = new Date("2026-12-04T10:00:00.000Z");

describe("isCalibrationDue", () => {
  it("says a scale is out of calibration once its due date has passed", () => {
    expect(isCalibrationDue("2026-12-03T00:00:00.000Z", NOW)).toBe(true);
  });

  it("says a scale due today is still in calibration until the day ends", () => {
    expect(isCalibrationDue("2026-12-04T00:00:00.000Z", NOW)).toBe(false);
    expect(isCalibrationDue("2026-12-04T23:59:59.000Z", NOW)).toBe(false);
  });

  it("says a scale due tomorrow is in calibration", () => {
    expect(isCalibrationDue("2026-12-05T00:00:00.000Z", NOW)).toBe(false);
  });

  it("says a scale with no due date is in calibration", () => {
    expect(isCalibrationDue(null, NOW)).toBe(false);
  });

  it("says a scale with an unreadable due date is in calibration", () => {
    expect(isCalibrationDue("not-a-date", NOW)).toBe(false);
  });

  it("reads a due date given as a full timestamp, the way the seed scales carry it", () => {
    expect(isCalibrationDue("2026-12-03T00:00:00.000Z", NOW)).toBe(true);
    expect(isCalibrationDue("2026-12-04T00:00:00.000Z", NOW)).toBe(false);
    expect(isCalibrationDue("2027-03-31T00:00:00.000Z", NOW)).toBe(false);
  });
});

describe("parseCalibrationRequest", () => {
  it("reads a due date", () => {
    expect(
      parseCalibrationRequest({ calibrationDueDate: "2026-01-01" }),
    ).toEqual({
      calibrationDueDate: "2026-01-01",
    });
  });

  it("refuses a body that is not an object", () => {
    expect(() => parseCalibrationRequest("2026-01-01")).toThrow();
  });

  it("refuses a request without a due date", () => {
    expect(() => parseCalibrationRequest({})).toThrow();
  });

  it("refuses a due date that is not a date", () => {
    expect(() =>
      parseCalibrationRequest({ calibrationDueDate: "sometime next year" }),
    ).toThrow();
  });

  it("refuses a due date that is not a plain date", () => {
    expect(() =>
      parseCalibrationRequest({
        calibrationDueDate: "2026-01-01T10:00:00.000Z",
      }),
    ).toThrow();
  });

  it("refuses a due date that looks like a date but is not one", () => {
    expect(() =>
      parseCalibrationRequest({ calibrationDueDate: "2026-02-31" }),
    ).toThrow();
  });
});
