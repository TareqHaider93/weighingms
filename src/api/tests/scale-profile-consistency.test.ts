import { describe, expect, it } from "vitest";

import { DUMMY_SCALES } from "../dummy-services/scales/scale-definitions";
import { TRAINING_CONFIGURATION } from "../src/configuration/seed-configuration";

/**
 * The dummy's training scales and the station's own seed configuration must agree.
 *
 * The dummy may not import the seed configuration: the ESLint boundary keeps the dummy free of API
 * business logic. This test sits outside the dummy's tree on purpose, because it is the one place where
 * both sides may be known at once, and it is what stops the two sets of numbers drifting apart.
 */
describe("the dummy's scales and the seed configuration", () => {
  it("declares the same scales in the same order", () => {
    expect(DUMMY_SCALES.map((scale) => scale.scaleId)).toEqual(
      TRAINING_CONFIGURATION.scales.map((scale) => scale.scaleId),
    );
  });

  it("gives every scale the same capacity, resolution and display decimals", () => {
    for (const scale of DUMMY_SCALES) {
      const configured = TRAINING_CONFIGURATION.scales.find(
        (entry) => entry.scaleId === scale.scaleId,
      );

      expect(configured).toBeDefined();
      expect(scale.profile.capacityMg).toBe(configured?.capacityMg);
      expect(scale.profile.resolutionMg).toBe(configured?.resolutionMg);
      expect(scale.profile.displayDecimals).toBe(configured?.displayDecimals);
      expect(scale.profile.name).toBe(configured?.name);
    }
  });

  it("gives every scale the same id as the profile it is built from", () => {
    for (const scale of DUMMY_SCALES) {
      expect(scale.profile.id).toBe(scale.scaleId);
    }
  });
});
