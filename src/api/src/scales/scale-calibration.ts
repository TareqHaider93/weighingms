/**
 * The calibration rule: is the scale still within its calibration?
 *
 * A calibration due date is a **calendar day**, not an instant. A scale is out of calibration from
 * the day **after** its due date: a scale due today is still in calibration until the day ends.
 *
 * The station judges the date against its **own** clock rather than trusting a flag from the
 * device. Two processes with two clocks would otherwise answer two different questions about the
 * same scale.
 */

/**
 * The start of a calendar day, in milliseconds since the epoch, in UTC.
 *
 * The calibration comparison is between whole days, so the time of day is dropped on both sides.
 */
export function startOfUtcDay(instant: Date): number {
  return Date.parse(`${instant.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

/**
 * The start of the day a due date names, or undefined when the date cannot be read.
 *
 * The due date may be a plain date (`2026-12-04`) or a full timestamp, because the seed scales
 * carry a timestamp and the presenter sets a plain date. Both are read as the start of their day.
 */
function startOfDueDay(calibrationDueDate: string): number | undefined {
  const day = calibrationDueDate.slice(0, 10);
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/**
 * Whether a scale is past its calibration due date.
 *
 * A scale with **no due date**, or with a date the station cannot read, is **in calibration**: the
 * station must not block a scale on a fact it does not have.
 */
export function isCalibrationDue(
  calibrationDueDate: string | null,
  now: Date,
): boolean {
  if (calibrationDueDate === null) {
    return false;
  }
  const dueAt = startOfDueDay(calibrationDueDate);
  if (dueAt === undefined) {
    return false;
  }
  return dueAt < startOfUtcDay(now);
}
