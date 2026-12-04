import { AppError } from "@weighingms/shared";

import { DEFAULT_STATION_TIME_ZONE } from "../config/config";

/**
 * The period report's date range, resolved in the **station's local time**.
 *
 * The story's edge case is exact: "Range spanning midnight boundaries → Inclusive dates in
 * station local time". Both halves of that sentence matter, and they are two different rules.
 *
 * - **Inclusive** means the last day of the range is covered whole. A range from the 1st to the
 *   3rd includes everything that happened on the 3rd, up to its last moment.
 * - **In station local time** means the days are the station's calendar days, not the server's.
 *   A weighing at `2026-12-01T23:50:00Z` is on the 2nd of December in Dhaka (UTC+6) and on the
 *   1st in UTC. A report that put it on the 1st would be wrong for the people who work here.
 *
 * The range is therefore held as **two instants**: the first moment of the first local day, and
 * the first moment of the day **after** the last local day. The second is exclusive, which is what
 * makes the last day whole without a special case for it.
 *
 * **The dates are never compared as strings.** The only place a calendar day becomes an instant is
 * `startOfLocalDay` below, and it is the only place that needs to know the zone.
 */

/** The two instants a range covers. `from` is inclusive; `to` is exclusive. */
export interface LocalDateRange {
  /** The first moment of the first local day. */
  readonly from: Date;
  /** The first moment of the day after the last local day. */
  readonly to: Date;
}

/** The two local dates a report is asked for, as `YYYY-MM-DD`. */
export interface LocalDateRangeInput {
  /** The first day of the range, inclusive. */
  readonly from: string;
  /** The last day of the range, inclusive. */
  readonly to: string;
}

/** The name of a station's time zone, as the platform knows it. */
export type TimeZone = string;

/** A date that is not a calendar day. */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A range that cannot be answered. */
export function invalidDateRange(reason: string): AppError {
  return new AppError(
    "SUPERVISOR_DATE_RANGE_INVALID",
    "The date range is not valid",
    { status: 400, details: { reason } },
  );
}

/** A time zone the platform does not know. */
export function invalidTimeZone(timeZone: string): AppError {
  return new AppError(
    "SUPERVISOR_TIME_ZONE_INVALID",
    "The station's time zone is not valid",
    { status: 500, details: { timeZone } },
  );
}

/**
 * Whether the platform knows the time zone.
 *
 * `Intl.DateTimeFormat` throws a `RangeError` for a zone it does not know. That is caught here
 * so the failure is a typed error rather than an unhandled exception deep inside a date
 * calculation.
 */
export function isKnownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar parts of an instant, as they read on the station's wall clock.
 *
 * The zone is asked of the platform rather than worked out by hand: a daylight-saving change is
 * exactly the case a hand-written offset table gets wrong, and the platform has the rule.
 */
interface WallClock {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

function wallClockAt(instant: Date, timeZone: TimeZone): WallClock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(instant);

  const read = (type: string): number => {
    const part = parts.find((candidate) => candidate.type === type);
    if (part === undefined) {
      throw invalidTimeZone(timeZone);
    }
    return Number(part.value);
  };

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    // `hour12: false` can report midnight as 24 in some environments; the platform's own
    // convention is used, so the hour is brought back into the ordinary 0-23 range.
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

/** The local calendar day of an instant, as `YYYY-MM-DD`. */
export function localDateOf(instant: Date, timeZone: TimeZone): string {
  const clock = wallClockAt(instant, timeZone);
  return `${String(clock.year).padStart(4, "0")}-${String(clock.month).padStart(2, "0")}-${String(clock.day).padStart(2, "0")}`;
}

/**
 * The offset of the zone at an instant, in milliseconds.
 *
 * It is the difference between the wall clock and the instant itself: the wall clock read as if
 * it were UTC, minus the instant. It is positive east of Greenwich.
 */
function offsetMsAt(instant: Date, timeZone: TimeZone): number {
  const clock = wallClockAt(instant, timeZone);
  const asUtc = Date.UTC(
    clock.year,
    clock.month - 1,
    clock.day,
    clock.hour,
    clock.minute,
    clock.second,
  );
  // The wall clock is whole seconds, so the milliseconds of the instant are carried over rather
  // than dropped: without them the offset would be wrong by up to a second.
  return asUtc - (instant.getTime() - instant.getMilliseconds());
}

/**
 * The first instant of a local calendar day.
 *
 * The offset is worked out twice, because the offset at the guessed instant may not be the offset
 * that applies at the answer. A zone that changes its offset between the guess and the answer —
 * the hour a daylight-saving change happens — is caught by the second reading, and the answer is
 * recomputed from it.
 */
export function startOfLocalDay(date: string, timeZone: TimeZone): Date {
  const match = DATE_PATTERN.exec(date);
  if (match === null) {
    throw invalidDateRange("the dates must be written as YYYY-MM-DD");
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));

  const midnightAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  // A date such as `2026-02-30` is not a day; `Date.UTC` rolls it over into March, so the
  // calendar date is checked against the date that was asked for.
  const rolled = new Date(midnightAsUtc);
  if (
    rolled.getUTCFullYear() !== year ||
    rolled.getUTCMonth() !== month - 1 ||
    rolled.getUTCDate() !== day
  ) {
    throw invalidDateRange("the dates must be real calendar days");
  }

  const firstGuess = new Date(
    midnightAsUtc - offsetMsAt(new Date(midnightAsUtc), timeZone),
  );
  const settled = new Date(midnightAsUtc - offsetMsAt(firstGuess, timeZone));
  return settled;
}

/**
 * The range two local dates cover.
 *
 * The end is the **start of the day after** the last day, and it is exclusive. That is what makes
 * the last day whole: everything from the first moment of the first day up to, but not including,
 * the first moment of the day after the last one.
 *
 * A range that ends before it starts is refused. A range whose two days are the same is not: it
 * is one day, and it is a perfectly good question.
 */
export function localDateRange(
  input: LocalDateRangeInput,
  timeZone: TimeZone = DEFAULT_STATION_TIME_ZONE,
): LocalDateRange {
  if (!isKnownTimeZone(timeZone)) {
    throw invalidTimeZone(timeZone);
  }

  const from = startOfLocalDay(input.from, timeZone);
  const to = startOfLocalDay(input.to, timeZone);
  const endOfLastDay = new Date(
    startOfLocalDay(addDays(input.to, 1), timeZone).getTime(),
  );

  if (from.getTime() > to.getTime()) {
    throw invalidDateRange("the range must not end before it starts");
  }

  return { from, to: endOfLastDay };
}

/**
 * The day after a calendar day, as `YYYY-MM-DD`.
 *
 * The day is added on the **calendar**, not on the instant: the 31st of December is followed by
 * the 1st of January, and a leap day is followed by the 1st of March.
 */
export function addDays(date: string, days: number): string {
  const match = DATE_PATTERN.exec(date);
  if (match === null) {
    throw invalidDateRange("the dates must be written as YYYY-MM-DD");
  }
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Whether an instant falls inside a range.
 *
 * The comparison is on the **instants**, never on the date strings: the range's two edges are
 * instants, and a record's `confirmedAt` is an instant, so the two can be compared without either
 * of them being read as a calendar day.
 */
export function isWithinRange(instant: Date, range: LocalDateRange): boolean {
  return (
    instant.getTime() >= range.from.getTime() &&
    instant.getTime() < range.to.getTime()
  );
}
