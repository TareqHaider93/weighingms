/**
 * The clock the strip shows.
 *
 * The formatting lives in its own module so it can be tested without a DOM, and so the strip does
 * not carry the rule in the middle of a render. The clock is read from the injected clock, so a test
 * asserts an exact time rather than "roughly now".
 */

/** The text shown when the clock cannot be read. */
export const CLOCK_UNKNOWN = "--:--:--";

/**
 * The time of day, as `HH:MM:SS`.
 *
 * The time is the machine's own local time, because the operator is standing at the terminal and
 * reads the wall clock, not a time zone. An instant that cannot be read is shown as the unknown
 * clock rather than as a wrong time.
 */
export function formatClock(ms: number): string {
  const at = new Date(ms);
  if (Number.isNaN(at.getTime())) {
    return CLOCK_UNKNOWN;
  }
  const hours = String(at.getHours()).padStart(2, "0");
  const minutes = String(at.getMinutes()).padStart(2, "0");
  const seconds = String(at.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}
