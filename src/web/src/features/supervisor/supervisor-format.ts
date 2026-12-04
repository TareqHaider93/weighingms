/**
 * The supervisor screens' formatting: the "n of N", the weights and the dates.
 *
 * Every function here is **pure**: it is given a number or a timestamp and returns the text the
 * supervisor reads. Nothing here reads a clock, and nothing here reaches for the API.
 *
 * **The weights are in kilograms, and the column says so.**
 *
 * The report's exception carries `actualMg`, `toleranceMinMg` and `toleranceMaxMg` — whole
 * milligrams — and it does **not** carry the chemical's `kind`. The completion screen can put a
 * weight in the unit its container's label uses, because its component carries the kind; the
 * report's exception does not, so the screen cannot know whether a figure is a dye in grams or an
 * auxiliary in kilograms.
 *
 * **This bolt does not invent a `kind` field.** The weight is shown in **kilograms**, the
 * station-wide unit (D-1), and the column's own name carries the unit so that nobody has to guess:
 * "Actual (kg)". If a later bolt widens the report to carry the chemical's kind, the formatting is
 * widened additively then, beside this one — the same rule every other widening in this project
 * followed.
 */

/**
 * The weight of something, in kilograms.
 *
 * Three decimals, as the station's own total is written: a dye's milligrams are not lost, and an
 * auxiliary's last decimal is well below what a 32 kg floor scale can say anyway.
 */
export function kilogramsText(milligrams: number): string {
  return (milligrams / 1_000_000).toFixed(3);
}

/**
 * A range of acceptable weights, in kilograms.
 *
 * The two ends are written as they came — the lowest and the highest acceptable weight — because a
 * supervisor reading an exception wants to see **how far out** the weighing was, and a single
 * number would hide the band it fell out of.
 */
export function toleranceRangeText(
  minimumMg: number,
  maximumMg: number,
): string {
  return `${kilogramsText(minimumMg)} – ${kilogramsText(maximumMg)}`;
}

/**
 * The date of a timestamp, as `YYYY-MM-DD`.
 *
 * The timestamp is read in **UTC**, because the station's records are UTC and a station terminal has
 * no time zone of its own to be right about. This is the *timestamp's* date and it is **not** the
 * report's range: the range is the server's, resolved in the station's own local time, and the
 * screen shows that range exactly as the API sent it.
 *
 * A timestamp that cannot be read is shown as nothing at all, rather than as a wrong date.
 */
export function dateText(isoTimestamp: string | null): string | null {
  if (isoTimestamp === null) {
    return null;
  }
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const year = String(new Date(parsed).getUTCFullYear()).padStart(4, "0");
  const month = String(new Date(parsed).getUTCMonth() + 1).padStart(2, "0");
  const day = String(new Date(parsed).getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * The date and the time of a timestamp, as `YYYY-MM-DD HH:MM:SS`.
 *
 * The exception list is a list of moments, and a moment without a time is half of one.
 */
export function dateTimeText(isoTimestamp: string): string | null {
  if (isoTimestamp === null || isoTimestamp === "") {
    return null;
  }
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) {
    return null;
  }
  const hours = String(Math.floor(parsed / 3_600_000) % 24).padStart(2, "0");
  const minutes = String(Math.floor(parsed / 60_000) % 60).padStart(2, "0");
  const seconds = String(Math.floor(parsed / 1_000) % 60).padStart(2, "0");
  return `${dateText(isoTimestamp)} ${hours}:${minutes}:${seconds}`;
}

/**
 * The local calendar day of an instant, as `YYYY-MM-DD`.
 *
 * The **local** day is the station's own day, read the way the browser reads it, because the
 * default range on the form is a convenience for the person filling it in: it is the day they are
 * standing in the station on.
 *
 * **It is a default and not a rule.** The range that is asked for is sent exactly as it is written
 * in the fields, and the server resolves it in the station's own local time. This function only
 * decides what the fields start out saying.
 */
export function localDayText(instant: Date): string {
  const year = String(instant.getFullYear()).padStart(4, "0");
  const month = String(instant.getMonth() + 1).padStart(2, "0");
  const day = String(instant.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * The range the form starts out with: today, and today.
 *
 * **One day is a perfectly good question.** The API says so itself: a range whose two days are the
 * same is not refused, because it is one day. The form therefore opens on a question the supervisor
 * can answer by changing one date, rather than on an empty form that asks for nothing at all.
 *
 * The instant is passed in rather than read from the clock, so a test can state the day it means
 * and no test depends on the machine's own date.
 */
export function defaultRangeText(now: Date): {
  readonly from: string;
  readonly to: string;
} {
  const day = localDayText(now);
  return { from: day, to: day };
}

/**
 * Whether a date is a calendar day, as `YYYY-MM-DD`.
 *
 * The **shape** is checked here and only the shape: whether the day exists and whether the range
 * runs backwards are the server's rules, and the server answers them with a code the screen shows.
 * The shape is checked locally because an empty field is not a question the server can be asked
 * about.
 */
export function isCalendarDayShape(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date);
}

/**
 * Whether a range ends before it starts.
 *
 * The two dates are compared **as calendar days**, which is the only comparison that means anything
 * here: `YYYY-MM-DD` is written so that the lexicographic order of two of them is the order of the
 * days they name. The screen refuses an inverted range before it sends it, and says so in its own
 * words — but the server refuses it too, and the server's refusal is what the screen shows when the
 * server is the one that answers.
 */
export function isInvertedRange(from: string, to: string): boolean {
  return from > to;
}
