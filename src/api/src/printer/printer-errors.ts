import { AppError } from "@weighingms/shared";

/**
 * The printer adapter's own typed failures, so a caller can tell "the printer is down" (a temporary
 * server-side problem, 503) from "the printer answered with something unusable" (a bad gateway, 502).
 */

/** The printer could not be reached, or did not answer in time. */
export function printerUnavailable(reason: string): AppError {
  return new AppError("PRINTER_UNAVAILABLE", "The printer is not available", {
    status: 503,
    details: { reason },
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
