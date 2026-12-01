import { invalidScaleProfile } from "./errors";
import { quantityFromMilligrams, type Quantity } from "./quantity";

export interface ScaleProfileInput {
  id: string;
  name: string;
  capacityMg: number;
  resolutionMg: number;
  /** Decimals of a kilogram to show, 0 to 6 (6 decimals is one milligram). */
  displayDecimals: number;
}

/** The capacity, resolution and display behaviour of one scale. Immutable. */
export interface ScaleProfile {
  readonly id: string;
  readonly name: string;
  readonly capacityMg: Quantity;
  readonly resolutionMg: Quantity;
  readonly displayDecimals: number;
}

function positiveWhole(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

/** Validates once and returns a frozen profile, so later code can trust it. */
export function createScaleProfile(input: ScaleProfileInput): ScaleProfile {
  if (input.id.trim() === "") {
    throw invalidScaleProfile("id", "must not be empty");
  }
  if (input.name.trim() === "") {
    throw invalidScaleProfile("name", "must not be blank");
  }
  if (!positiveWhole(input.capacityMg)) {
    throw invalidScaleProfile(
      "capacityMg",
      "must be a whole number of milligrams above zero",
    );
  }
  if (!positiveWhole(input.resolutionMg)) {
    throw invalidScaleProfile(
      "resolutionMg",
      "must be a whole number of milligrams above zero",
    );
  }
  if (input.resolutionMg > input.capacityMg) {
    throw invalidScaleProfile(
      "resolutionMg",
      "must not be larger than the capacity",
    );
  }
  if (
    !Number.isInteger(input.displayDecimals) ||
    input.displayDecimals < 0 ||
    input.displayDecimals > 6
  ) {
    throw invalidScaleProfile(
      "displayDecimals",
      "must be a whole number from 0 to 6",
    );
  }

  // The display must never hide a real step of the scale: the resolution is a whole multiple of the
  // display step (one unit of the last shown decimal, in milligrams).
  const displayStepMg = 10 ** (6 - input.displayDecimals);
  if (input.resolutionMg % displayStepMg !== 0) {
    throw invalidScaleProfile(
      "displayDecimals",
      "the display step must not be coarser than the resolution",
    );
  }

  return Object.freeze({
    id: input.id,
    name: input.name,
    capacityMg: quantityFromMilligrams(input.capacityMg),
    resolutionMg: quantityFromMilligrams(input.resolutionMg),
    displayDecimals: input.displayDecimals,
  });
}
