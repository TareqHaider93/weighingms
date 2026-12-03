import { AppError } from "@weighingms/shared";

/**
 * The adapter's own typed failures, so a caller can tell "the outside system is down" (a temporary server-side
 * problem, 503) from "the outside system answered with something unusable" (a bad gateway, 502).
 */

/** The outside OrgaTEX could not be reached, or did not answer in time. */
export function orgatexUnavailable(reason: string): AppError {
  return new AppError(
    "ORGTEX_UNAVAILABLE",
    "The OrgaTEX system is not available",
    { status: 503, details: { reason } },
  );
}

/** The outside OrgaTEX answered, but the answer could not be used. */
export function orgatexResponseInvalid(reason: string): AppError {
  return new AppError(
    "ORGTEX_RESPONSE_INVALID",
    "The OrgaTEX system returned an unusable response",
    { status: 502, details: { reason } },
  );
}
