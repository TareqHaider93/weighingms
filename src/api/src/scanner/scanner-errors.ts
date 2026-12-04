import { AppError } from "@weighingms/shared";

/**
 * The scanner adapter's own typed failures, so a caller can tell "the scanner could not be reached"
 * (a temporary device-side problem, 503) from "the scanner answered with something unusable" (a bad
 * gateway, 502) from "the scan could not be recognised" (the story's unknown code, 422).
 */

/**
 * The scanner could not be reached, or did not answer in time.
 *
 * The `status` detail says where the failure came from: a status of 503 is the scanner's own word
 * about itself, and its absence means the station could not reach the scanner at all. The two are
 * different facts, and the status strip shows them differently.
 */
export function scannerUnavailable(reason: string, status?: number): AppError {
  return new AppError("SCANNER_UNAVAILABLE", "The scanner is not available", {
    status: 503,
    details: status === undefined ? { reason } : { reason, status },
  });
}

/** The scanner answered, but the answer could not be used. */
export function scannerResponseInvalid(reason: string): AppError {
  return new AppError(
    "SCANNER_RESPONSE_INVALID",
    "The scanner returned an unusable response",
    { status: 502, details: { reason } },
  );
}

/**
 * The scan could not be recognised: the kind of label is one the station does not know, or the code
 * is missing or blank.
 *
 * This is the story's "an unknown or unreadable code". It is a fact about the scan itself and not
 * about what the code refers to, so it is raised without asking any other system anything.
 */
export function scanCodeUnknown(reason: string, code?: string): AppError {
  return new AppError("SCAN_CODE_UNKNOWN", "The scan could not be read", {
    status: 422,
    details: code === undefined ? { reason } : { reason, code },
  });
}
