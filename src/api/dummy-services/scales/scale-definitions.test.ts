import { describe, expect, it } from "vitest";

import { DUMMY_SCALES } from "./scale-definitions";

describe("DUMMY_SCALES", () => {
  it("declares the two training scales of the unit brief", () => {
    expect(DUMMY_SCALES.map((scale) => scale.scaleId)).toEqual([
      "precision",
      "heavy-duty",
    ]);
  });

  it("gives the Precision Scale a capacity of 3 kg", () => {
    const scale = DUMMY_SCALES[0];
    if (scale === undefined) {
      throw new Error("expected the precision scale");
    }

    expect(scale.profile.capacityMg).toBe(3_000_000);
    expect(scale.profile.name).toBe("Precision Scale");
  });

  it("gives the Heavy-Duty Scale a capacity of 32 kg", () => {
    const scale = DUMMY_SCALES[1];
    if (scale === undefined) {
      throw new Error("expected the heavy-duty scale");
    }

    expect(scale.profile.capacityMg).toBe(32_000_000);
    expect(scale.profile.name).toBe("Heavy-Duty Scale");
  });

  it("gives every scale a calibration due date in the future", () => {
    for (const scale of DUMMY_SCALES) {
      expect(scale.calibrationDueDate).not.toBeNull();
      const due = Date.parse(scale.calibrationDueDate ?? "");
      expect(Number.isNaN(due)).toBe(false);
      expect(due).toBeGreaterThan(Date.parse("2026-12-01T00:00:00.000Z"));
    }
  });

  it("starts every scale connected", () => {
    for (const scale of DUMMY_SCALES) {
      expect(scale.isConnected).toBe(true);
    }
  });
});
