import { AppError } from "@weighingms/shared";

/**
 * The printer adapter's own typed failures, so a caller can tell "the printer is down" (a temporary
 * server-side problem, 503) from "the printer answered with something unusable" (a bad gateway, 502).
 */

/**
 * The printer could not be reached, or did not answer in time.
 *
 * The `status` detail says where the failure came from: a status of 503 is the printer's own word
 * about itself, and its absence means the station could not reach the printer at all. The two are
 * different facts, and the status strip shows them differently.
 */
export function printerUnavailable(reason: string, status?: number): AppError {
  return new AppError("PRINTER_UNAVAILABLE", "The printer is not available", {
    status: 503,
    details: status === undefined ? { reason } : { reason, status },
  });
}

/** The printer answered, but the answer could not be used. */
export function printerResponseInvalid(reason: string): AppError {
  return new AppError(
    "PRINTER_RESPONSE_INVALID",
    "The printer returned an unusable response",
    { status: 502, details: { reason } },
  );
}
