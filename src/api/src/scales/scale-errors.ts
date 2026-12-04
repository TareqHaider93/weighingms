import { AppError } from "@weighingms/shared";

/**
 * The adapter's own typed failures, so a caller can tell "the scale could not be reached" (a
 * temporary device-side problem, 503) from "the scale answered with something unusable" (a bad
 * gateway, 502).
 */

/** The scale could not be reached, or did not answer in time. */
export function scaleUnavailable(reason: string): AppError {
  return new AppError("SCALE_UNAVAILABLE", "The scale is not available", {
    status: 503,
    details: { reason },
  });
}

/** The scale answered, but the answer could not be used. */
export function scaleResponseInvalid(reason: string): AppError {
  return new AppError(
    "SCALE_RESPONSE_INVALID",
    "The scale returned an unusable response",
    { status: 502, details: { reason } },
  );
}

/**
 * The scale answered a tare, but the reading it took afterwards is not zero. The tare did not take
 * effect, so the station must not report it as a success.
 */
export function scaleTareNotApplied(scaleId: string, netMg: number): AppError {
  return new AppError(
    "SCALE_TARE_NOT_APPLIED",
    "The scale did not apply the tare",
    { status: 502, details: { scaleId, netMg } },
  );
}
