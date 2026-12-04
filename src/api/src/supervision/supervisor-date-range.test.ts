import { describe, expect, it } from "vitest";

import {
  addDays,
  invalidDateRange,
  invalidTimeZone,
  isKnownTimeZone,
  isWithinRange,
  localDateOf,
  localDateRange,
  startOfLocalDay,
} from "./supervisor-date-range";

/** The station's own zone: Bangladesh is UTC+6 all the year. */
const DHAKA = "Asia/Dhaka";

/** A zone with a daylight-saving change, so the offset is not always the same. */
const LONDON = "Europe/London";

describe("isKnownTimeZone", () => {
  it("knows the station's zone", () => {
    expect(isKnownTimeZone(DHAKA)).toBe(true);
  });

  it("does not know a zone that is not one", () => {
    expect(isKnownTimeZone("Mars/Olympus_Mons")).toBe(false);
  });

  it("does not know an empty zone", () => {
    expect(isKnownTimeZone("")).toBe(false);
  });
});

describe("localDateOf", () => {
  it("reads the station's calendar day, not the server's", () => {
    // 23:50 UTC is already the next day in Dhaka.
    const instant = new Date("2026-12-01T23:50:00.000Z");

    expect(localDateOf(instant, DHAKA)).toBe("2026-12-02");
    expect(localDateOf(instant, "UTC")).toBe("2026-12-01");
  });

  it("reads the same day in the server's own zone", () => {
    const instant = new Date("2026-12-01T10:00:00.000Z");

    expect(localDateOf(instant, DHAKA)).toBe("2026-12-01");
  });

  it("reads midnight as the start of its day", () => {
    const instant = new Date("2026-12-01T18:00:00.000Z");

    expect(localDateOf(instant, DHAKA)).toBe("2026-12-02");
  });
});

describe("startOfLocalDay", () => {
  it("is the first moment of the local day", () => {
    const start = startOfLocalDay("2026-12-02", DHAKA);

    // Dhaka is UTC+6, so the local midnight of the 2nd is 18:00 UTC on the 1st.
    expect(start.toISOString()).toBe("2026-12-01T18:00:00.000Z");
    expect(localDateOf(start, DHAKA)).toBe("2026-12-02");
  });

  it("is the moment before which the day has not begun", () => {
    const start = startOfLocalDay("2026-12-02", DHAKA);

    expect(localDateOf(new Date(start.getTime() - 1), DHAKA)).toBe(
      "2026-12-01",
    );
    expect(localDateOf(start, DHAKA)).toBe("2026-12-02");
  });

  it("follows the offset when the zone changes it", () => {
    // London is UTC+0 in December and UTC+1 in summer, so the same local day starts at two
    // different instants in the year.
    const winter = startOfLocalDay("2026-12-01", LONDON);
    const summer = startOfLocalDay("2026-07-01", LONDON);

    expect(winter.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(summer.toISOString()).toBe("2026-06-30T23:00:00.000Z");
  });

  it("lands on the day that was asked for after a daylight-saving change", () => {
    // The hour the clock goes forward is the one a fixed offset gets wrong.
    const start = startOfLocalDay("2026-03-29", LONDON);

    expect(localDateOf(start, LONDON)).toBe("2026-03-29");
    expect(localDateOf(new Date(start.getTime() - 1), LONDON)).toBe(
      "2026-03-28",
    );
  });

  it("refuses a date that is not written as a calendar day", () => {
    expect(() => startOfLocalDay("2026-12-1", DHAKA)).toThrow(
      invalidDateRange("the dates must be written as YYYY-MM-DD"),
    );
    expect(() => startOfLocalDay("01/12/2026", DHAKA)).toThrow(
      invalidDateRange("the dates must be written as YYYY-MM-DD"),
    );
    expect(() => startOfLocalDay("yesterday", DHAKA)).toThrow(
      invalidDateRange("the dates must be written as YYYY-MM-DD"),
    );
  });

  it("refuses a day that does not exist", () => {
    expect(() => startOfLocalDay("2026-02-30", DHAKA)).toThrow(
      invalidDateRange("the dates must be real calendar days"),
    );
    expect(() => startOfLocalDay("2026-13-01", DHAKA)).toThrow(
      invalidDateRange("the dates must be real calendar days"),
    );
  });

  it("accepts the 29th of February in a leap year", () => {
    expect(startOfLocalDay("2024-02-29", DHAKA).toISOString()).toBe(
      "2024-02-28T18:00:00.000Z",
    );
  });
});

describe("addDays", () => {
  it("adds a day to a calendar day", () => {
    expect(addDays("2026-12-01", 1)).toBe("2026-12-02");
  });

  it("crosses the end of the year", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("crosses the end of a month", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
  });

  it("crosses the leap day", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2024-02-28", 2)).toBe("2024-03-01");
  });

  it("refuses a date that is not written as a calendar day", () => {
    expect(() => addDays("2026-12-1", 1)).toThrow(
      invalidDateRange("the dates must be written as YYYY-MM-DD"),
    );
  });
});

describe("localDateRange", () => {
  it("covers the first day from its first moment", () => {
    const range = localDateRange(
      { from: "2026-12-01", to: "2026-12-03" },
      DHAKA,
    );

    expect(range.from.toISOString()).toBe("2026-11-30T18:00:00.000Z");
  });

  it("covers the last day whole, up to the first moment of the day after", () => {
    const range = localDateRange(
      { from: "2026-12-01", to: "2026-12-03" },
      DHAKA,
    );

    // The end is the start of the 4th, exclusive, so the 3rd is covered whole.
    expect(range.to.toISOString()).toBe("2026-12-03T18:00:00.000Z");
    expect(localDateOf(new Date(range.to.getTime() - 1), DHAKA)).toBe(
      "2026-12-03",
    );
    expect(localDateOf(range.to, DHAKA)).toBe("2026-12-04");
  });

  it("covers the last day whole, up to the first moment of the day after", () => {
    const range = localDateRange(
      { from: "2026-12-01", to: "2026-12-03" },
      DHAKA,
    );

    // The end is the start of the 4th, exclusive, so the 3rd is covered whole.
    expect(range.to.toISOString()).toBe("2026-12-03T18:00:00.000Z");
    expect(localDateOf(new Date(range.to.getTime() - 1), DHAKA)).toBe(
      "2026-12-03",
    );
    expect(localDateOf(range.to, DHAKA)).toBe("2026-12-04");
  });

  it("covers one day when both days are the same", () => {
    const range = localDateRange(
      { from: "2026-12-01", to: "2026-12-01" },
      DHAKA,
    );

    expect(range.from.toISOString()).toBe("2026-11-30T18:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-12-01T18:00:00.000Z");
  });

  it("spans midnight, so a weighing at the last minute of a day is in the range", () => {
    const range = localDateRange(
      { from: "2026-12-01", to: "2026-12-01" },
      DHAKA,
    );

    // 23:50 in Dhaka on the 1st is 17:50 UTC on the 1st.
    const lateEvening = new Date("2026-12-01T17:50:00.000Z");
    const firstOfNextDay = new Date("2026-12-01T18:00:00.000Z");

    expect(isWithinRange(lateEvening, range)).toBe(true);
    expect(isWithinRange(firstOfNextDay, range)).toBe(false);
  });

  it("puts a weighing at 23:50 UTC on the station's day, not the server's", () => {
    // 23:50 UTC on the 1st is 05:50 on the 2nd in Dhaka, so it belongs to the **2nd** here and
    // to the 1st on a server that reads UTC. A report built on the server's calendar would put
    // it on the wrong day.
    const second = localDateRange(
      { from: "2026-12-02", to: "2026-12-02" },
      DHAKA,
    );
    const first = localDateRange(
      { from: "2026-12-01", to: "2026-12-01" },
      DHAKA,
    );
    const instant = new Date("2026-12-01T23:50:00.000Z");

    expect(isWithinRange(instant, second)).toBe(true);
    expect(isWithinRange(instant, first)).toBe(false);
  });

  it("puts a weighing at 18:00 UTC on the station's day, not the server's", () => {
    // 18:00 UTC is exactly the local midnight in Dhaka, so it is the first moment of the 2nd
    // and the last moment of the 1st — a boundary the server's calendar and the station's
    // disagree about.
    const instant = new Date("2026-12-01T18:00:00.000Z");
    const second = localDateRange(
      { from: "2026-12-02", to: "2026-12-02" },
      DHAKA,
    );
    const first = localDateRange(
      { from: "2026-12-01", to: "2026-12-01" },
      DHAKA,
    );

    expect(isWithinRange(instant, second)).toBe(true);
    expect(isWithinRange(instant, first)).toBe(false);
  });

  it("refuses a range that ends before it starts", () => {
    expect(() =>
      localDateRange({ from: "2026-12-03", to: "2026-12-01" }, DHAKA),
    ).toThrow(invalidDateRange("the range must not end before it starts"));
  });

  it("refuses a zone the platform does not know", () => {
    expect(() =>
      localDateRange({ from: "2026-12-01", to: "2026-12-01" }, "Mars/Olympus"),
    ).toThrow(invalidTimeZone("Mars/Olympus"));
  });

  it("refuses a date that is not a calendar day", () => {
    expect(() =>
      localDateRange({ from: "2026-12-01", to: "not-a-day" }, DHAKA),
    ).toThrow(invalidDateRange("the dates must be written as YYYY-MM-DD"));
  });
});

describe("isWithinRange", () => {
  const range = localDateRange({ from: "2026-12-01", to: "2026-12-03" }, DHAKA);

  it("includes the first moment of the first day", () => {
    expect(isWithinRange(range.from, range)).toBe(true);
  });

  it("excludes the first moment of the day after the last", () => {
    expect(isWithinRange(range.to, range)).toBe(false);
  });

  it("includes everything in between", () => {
    expect(isWithinRange(new Date("2026-12-02T06:00:00.000Z"), range)).toBe(
      true,
    );
  });

  it("excludes everything before the range", () => {
    expect(isWithinRange(new Date(range.from.getTime() - 1), range)).toBe(
      false,
    );
  });
});
