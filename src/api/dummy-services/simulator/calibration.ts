import { DummyError } from "../dummy-error";

/**
 * The start of the day a scale is due, as a timestamp. A scale is out of calibration from the day
 * *after* its due date: a scale due today is still good until the day ends.
 *
 * The due date may be a plain date (`2026-12-04`) or a full timestamp, because the seed scales carry
 * a timestamp and the presenter sets a plain date. Both are read as the start of their day.
 */
function startOfDueDay(calibrationDueDate: string): number | undefined {
  const day = calibrationDueDate.slice(0, 10);
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) {
    return undefined;
  }
  return parsed;
}

/**
 * Whether a scale is past its calibration date. A scale with no due date, or with a date the dummy
 * cannot read, is in calibration: the dummy must not block a scale on a fact it does not have.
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
  const todayAt = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  return dueAt < todayAt;
}

function invalid(message: string): DummyError {
  return new DummyError(400, "INVALID_CALIBRATION", message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** A plain calendar date, as `YYYY-MM-DD`. The time of day is not part of a calibration date. */
const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Reads the body of a calibration request. The presenter sets a date, not a timestamp: the scale
 * is due for calibration on a day, and the day ends with the day.
 */
export function parseCalibrationRequest(body: unknown): {
  calibrationDueDate: string;
} {
  if (!isRecord(body)) {
    throw invalid("The request body must be an object");
  }

  const calibrationDueDate = body["calibrationDueDate"];
  if (typeof calibrationDueDate !== "string") {
    throw invalid("The calibration due date must be given as YYYY-MM-DD");
  }
  if (!PLAIN_DATE.test(calibrationDueDate)) {
    throw invalid("The calibration due date must be given as YYYY-MM-DD");
  }

  // A date like 31 February is read as a real day by the date parser, which rolls it over into the
  // next month. The date is only accepted when it survives the round trip unchanged.
  const parsed = Date.parse(`${calibrationDueDate}T00:00:00.000Z`);
  if (new Date(parsed).toISOString().slice(0, 10) !== calibrationDueDate) {
    throw invalid("The calibration due date is not a date");
  }

  return { calibrationDueDate };
}
