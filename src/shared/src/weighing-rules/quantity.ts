import { parseDecimalToMilligrams, type DecimalUnit } from "./decimal-input";
import { invalidQuantity } from "./errors";

declare const quantityBrand: unique symbol;

/**
 * A whole number of milligrams that has passed validation (ADR-1). At run time it is a plain number, so it
 * travels unchanged through JSON, MongoDB and React; the brand only exists so the compiler refuses an
 * unvalidated number where a quantity is required.
 */
export type Quantity = number & { readonly [quantityBrand]: true };

/** The only way to make a quantity from a number: a safe integer of zero or more. */
export function quantityFromMilligrams(milligrams: number): Quantity {
  if (!Number.isSafeInteger(milligrams) || milligrams < 0) {
    throw invalidQuantity("must be a whole number of milligrams, zero or more");
  }
  return milligrams as Quantity;
}

/** Converts exact decimal text or a number in grams or kilograms. Never rounds. */
export function quantityFromDecimal(
  input: string | number,
  unit: DecimalUnit,
): Quantity {
  return quantityFromMilligrams(parseDecimalToMilligrams(input, unit));
}
