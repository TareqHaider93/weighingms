import { quantityFromMilligrams, type Quantity } from "./quantity";

/**
 * How much material was poured past the target. Only meaningful when the reading is OVER; for any
 * other classification the surplus is absent rather than zero.
 */
export interface Surplus {
  /** The excess in whole milligrams, zero or more. */
  readonly amountMg: Quantity;
  /**
   * The excess as a percentage of the target (2.55 means 2.55%). A ratio, not a quantity of
   * material, so it is deliberately not branded as a Quantity. It is a display value only: it is
   * computed after the classification is known and never feeds back into a decision (ADR-2).
   */
  readonly percentOfTarget: number;
}

/** Builds the surplus for an over-target reading. */
export function createSurplus(amountMg: number, targetMg: number): Surplus {
  return Object.freeze({
    amountMg: quantityFromMilligrams(amountMg),
    percentOfTarget: percentOfTarget(amountMg, targetMg),
  });
}

/**
 * The amount as a percentage of the target, rounded half-up to two decimal places. The ratio is
 * scaled by 10 000 first so the rounding happens once, on an integer division, rather than
 * accumulating floating-point error (ADR-2).
 */
export function percentOfTarget(amountMg: number, targetMg: number): number {
  return Math.round((amountMg * 10000) / targetMg) / 100;
}
