import { describe, expect, it } from "vitest";

import { formatKilograms } from "./kilogram-format";
import { quantityFromDecimal, quantityFromMilligrams } from "./quantity";
import { createScaleProfile } from "./scale-profile";

const precision = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});
const heavyDuty = createScaleProfile({
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
});
const wholeKilograms = createScaleProfile({
  id: "bench",
  name: "Bench Scale",
  capacityMg: 30_000_000,
  resolutionMg: 1_000_000,
  displayDecimals: 0,
});
const finest = createScaleProfile({
  id: "lab",
  name: "Lab Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 6,
});

describe("formatKilograms", () => {
  it.each([
    [94_000, precision, "0.0940 kg"],
    [0, precision, "0.0000 kg"],
    [100, precision, "0.0001 kg"],
    [3_000_000, precision, "3.0000 kg"],
    [24_000_000, heavyDuty, "24.000 kg"],
    [0, heavyDuty, "0.000 kg"],
    [1_000, heavyDuty, "0.001 kg"],
    [3_000_000, wholeKilograms, "3 kg"],
    [94_000, finest, "0.094000 kg"],
  ])("formats %d mg on the %# scale as %s", (milligrams, profile, expected) => {
    expect(formatKilograms(quantityFromMilligrams(milligrams), profile)).toBe(
      expected,
    );
  });

  it.each([
    [94_049, precision, "0.0940 kg"],
    [94_050, precision, "0.0941 kg"],
    [1_499, heavyDuty, "0.001 kg"],
    [1_500, heavyDuty, "0.002 kg"],
    [2_500_000, wholeKilograms, "3 kg"],
    [2_499_999, wholeKilograms, "2 kg"],
  ])(
    "rounds %d mg half-up when it falls between display steps (%s)",
    (milligrams, profile, expected) => {
      expect(formatKilograms(quantityFromMilligrams(milligrams), profile)).toBe(
        expected,
      );
    },
  );

  it("does not lose precision at the largest quantity", () => {
    expect(
      formatKilograms(
        quantityFromMilligrams(Number.MAX_SAFE_INTEGER),
        precision,
      ),
    ).toBe("9007199254.7410 kg");
  });

  it("round-trips every Precision Scale step from 0 to 100 g through text and back", () => {
    for (let milligrams = 0; milligrams <= 100_000; milligrams += 100) {
      const text = formatKilograms(
        quantityFromMilligrams(milligrams),
        precision,
      );

      const kilograms = text.replace(" kg", "");
      expect(quantityFromDecimal(kilograms, "kg")).toBe(milligrams);
    }
  });
});
