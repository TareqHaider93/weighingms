/**
 * The stability rule: has the weight stopped moving?
 *
 * The device decides this, and the station never guesses it. A reading that carries no stable flag
 * is treated as **not stable**: the flag is the only evidence of a settled weight, and its absence
 * is not evidence.
 */

/** How the station describes a reading's stability. */
export type ReadingStability = "STABLE" | "SETTLING";

/**
 * Reads the stability of a reading.
 *
 * The flag is read as the device's own boolean when it is there, and as "not stable" when it is
 * missing. A flag that is present but is not a boolean is not a stability the station can read, so
 * it is treated as not stable as well — the fail-safe reading of an answer that cannot be trusted.
 */
export function resolveStability(
  isStable: boolean | undefined,
): ReadingStability {
  return isStable === true ? "STABLE" : "SETTLING";
}

/**
 * Whether a reading may be treated as settled.
 *
 * This is the same rule as `resolveStability`, in the form the confirmation gate wants: a missing
 * flag is not a stable reading.
 */
export function isReadingStable(isStable: boolean | undefined): boolean {
  return resolveStability(isStable) === "STABLE";
}
