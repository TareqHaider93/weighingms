import type { Quantity } from "./quantity";
import type { ScaleProfile } from "./scale-profile";

/**
 * Formats a quantity as kilograms with the decimals of the scale, for example "0.0940 kg". All arithmetic is on
 * whole milligrams (BigInt), so nothing is lost for the largest quantity and no floating point is involved.
 * A value between two display steps is rounded half-up.
 */
export function formatKilograms(
  quantity: Quantity,
  profile: ScaleProfile,
): string {
  const decimals = profile.displayDecimals;
  const stepMg = 10n ** BigInt(6 - decimals);
  const steps = (BigInt(quantity) + stepMg / 2n) / stepMg;

  const perKilogram = 10n ** BigInt(decimals);
  const wholeKilograms = (steps / perKilogram).toString();
  if (decimals === 0) {
    return `${wholeKilograms} kg`;
  }
  const fraction = (steps % perKilogram).toString().padStart(decimals, "0");
  return `${wholeKilograms}.${fraction} kg`;
}
