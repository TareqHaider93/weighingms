import { describe, expect, it } from "vitest";

import {
  dateText,
  dateTimeText,
  defaultRangeText,
  isCalendarDayShape,
  isInvertedRange,
  kilogramsText,
  localDayText,
  toleranceRangeText,
} from "./supervisor-format";

describe("the weight in kilograms", () => {
  it("is the milligrams turned into the station-wide unit", () => {
    // The report's exception carries whole milligrams and does not carry the chemical's kind, so
    // the screen shows the station-wide unit (D-1) and names it in the column.
    expect(kilogramsText(1_252_000)).toBe("1.252");
    expect(kilogramsText(1_240_000)).toBe("1.240");
    expect(kilogramsText(0)).toBe("0.000");
  });

  it("is the band the weight had to fall in, as its two ends", () => {
    expect(toleranceRangeText(1_240_000, 1_246_000)).toBe("1.240 – 1.246");
  });
});

describe("the date of a moment", () => {
  it("is the day it fell on", () => {
    expect(dateText("2026-12-04T09:30:00.000Z")).toBe("2026-12-04");
  });

  it("is nothing at all when there is no moment", () => {
    expect(dateText(null)).toBeNull();
  });

  it("is nothing at all when the moment cannot be read", () => {
    // A wrong date is worse than no date.
    expect(dateText("not a timestamp")).toBeNull();
  });

  it("is the date and the time together, for the exception list", () => {
    expect(dateTimeText("2026-12-04T09:30:00.000Z")).toBe(
      "2026-12-04 09:30:00",
    );
  });

  it("is nothing at all when the moment cannot be read", () => {
    expect(dateTimeText("not a timestamp")).toBeNull();
  });
});

describe("the default range", () => {
  it("is the local day of the instant, written as a calendar day", () => {
    expect(localDayText(new Date(2026, 11, 4, 10, 0, 0))).toBe("2026-12-04");
    expect(localDayText(new Date(2026, 0, 9, 23, 59, 0))).toBe("2026-01-09");
  });

  it("is one day: today, and today again", () => {
    // One day is a perfectly good question — the API says so itself — and a form that opened on
    // an empty range would ask for nothing at all.
    expect(defaultRangeText(new Date(2026, 11, 4, 10, 0, 0))).toEqual({
      from: "2026-12-04",
      to: "2026-12-04",
    });
  });
});

describe("the shape of a calendar day", () => {
  it("is a day written as YYYY-MM-DD", () => {
    expect(isCalendarDayShape("2026-12-01")).toBe(true);
    expect(isCalendarDayShape("2026-12-31")).toBe(true);
  });

  it("is not an empty field, a short field or another shape", () => {
    expect(isCalendarDayShape("")).toBe(false);
    expect(isCalendarDayShape("2026-12")).toBe(false);
    expect(isCalendarDayShape("01-12-2026")).toBe(false);
    expect(isCalendarDayShape("2026/12/01")).toBe(false);
    expect(isCalendarDayShape("2026-12-01T00:00:00Z")).toBe(false);
  });
});

describe("an inverted range", () => {
  it("is a range that ends before it starts", () => {
    expect(isInvertedRange("2026-12-03", "2026-12-01")).toBe(true);
  });

  it("is not a range whose two days are the same", () => {
    // One day is a perfectly good question.
    expect(isInvertedRange("2026-12-01", "2026-12-01")).toBe(false);
  });

  it("is not a range that runs forwards", () => {
    expect(isInvertedRange("2026-12-01", "2026-12-03")).toBe(false);
  });
});
