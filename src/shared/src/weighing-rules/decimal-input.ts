import { invalidQuantity } from "./errors";

export type DecimalUnit = "g" | "kg";

const UNITS: Record<DecimalUnit, { milligramsPerUnit: bigint; digits: number }> =
  {
    g: { milligramsPerUnit: 1_000n, digits: 3 },
    kg: { milligramsPerUnit: 1_000_000n, digits: 6 },
  };

// Plain non-negative decimal text only: no sign, no spaces, no exponent, digits on both sides of a point.
const PLAIN_DECIMAL = /^(\d+)(?:\.(\d+))?$/;

/**
 * Turns exact decimal text (or a number, through its shortest text form) into whole milligrams using integer
 * arithmetic only. Anything that is not exactly a whole number of milligrams is rejected, never rounded.
 */
export function parseDecimalToMilligrams(
  input: string | number,
  unit: DecimalUnit,
): number {
  if (!Object.hasOwn(UNITS, unit)) {
    throw invalidQuantity("the unit must be g or kg", { unit });
  }
  const { milligramsPerUnit, digits } = UNITS[unit];

  const text =
    typeof input === "number" && Number.isFinite(input) ? String(input) : input;
  const match = typeof text === "string" ? PLAIN_DECIMAL.exec(text) : null;
  if (!match) {
    throw invalidQuantity("must be a plain non-negative decimal number", {
      unit,
    });
  }

  const [, whole = "", fraction = ""] = match;
  const kept = fraction.slice(0, digits);
  const extra = fraction.slice(digits);
  if (/[^0]/.test(extra)) {
    throw invalidQuantity("has more detail than one milligram", { unit });
  }

  const milligrams =
    BigInt(whole) * milligramsPerUnit + BigInt(kept.padEnd(digits, "0"));
  if (milligrams > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw invalidQuantity("is too large", { unit });
  }
  return Number(milligrams);
}
