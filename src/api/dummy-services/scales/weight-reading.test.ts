import { describe, expect, it } from "vitest";

import { createScaleProfile } from "@weighingms/shared";

import { createWeightReading, roundToResolution } from "./weight-reading";

const PRECISION = createScaleProfile({
  id: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
});

const HEAVY_DUTY = createScaleProfile({
  id: "heavy-duty",
  name: "Heavy-Duty Scale",
  capacityMg: 32_000_000,
  resolutionMg: 1_000,
  displayDecimals: 3,
});

const READ_AT = new Date("2026-12-01T08:00:00.000Z");

describe("roundToResolution", () => {
  it("leaves a weight that is already a multiple of the resolution alone", () => {
    expect(roundToResolution(94_000, PRECISION)).toBe(94_000);
  });

  it("rounds a weight down to the step the scale has actually reached", () => {
    expect(roundToResolution(94_050, PRECISION)).toBe(94_000);
    expect(roundToResolution(94_099, PRECISION)).toBe(94_000);
  });

  it("rounds down to the coarse scale's step", () => {
    expect(roundToResolution(94_050, HEAVY_DUTY)).toBe(94_000);
    expect(roundToResolution(94_999, HEAVY_DUTY)).toBe(94_000);
  });

  it("keeps zero at zero", () => {
    expect(roundToResolution(0, PRECISION)).toBe(0);
  });
});

describe("createWeightReading", () => {
  it("reports the gross weight rounded to the scale's resolution", () => {
    const reading = createWeightReading({
      grossMg: 94_050,
      tareMg: 0,
      profile: PRECISION,
      isStable: true,
      readAt: READ_AT,
    });

    expect(reading.grossMg).toBe(94_000);
  });

  it("subtracts the tare to give the net weight", () => {
    const reading = createWeightReading({
      grossMg: 94_000,
      tareMg: 4_000,
      profile: PRECISION,
      isStable: true,
      readAt: READ_AT,
    });

    expect(reading.grossMg).toBe(94_000);
    expect(reading.netMg).toBe(90_000);
  });

  it("gives a net of zero when the tare equals the gross weight", () => {
    const reading = createWeightReading({
      grossMg: 94_000,
      tareMg: 94_000,
      profile: PRECISION,
      isStable: true,
      readAt: READ_AT,
    });

    expect(reading.netMg).toBe(0);
  });

  it("gives a negative net when the material is taken off after the tare", () => {
    const reading = createWeightReading({
      grossMg: 90_000,
      tareMg: 94_000,
      profile: PRECISION,
      isStable: true,
      readAt: READ_AT,
    });

    expect(reading.netMg).toBe(-4_000);
  });

  it("carries the stable flag and the moment of the reading", () => {
    const reading = createWeightReading({
      grossMg: 94_000,
      tareMg: 0,
      profile: PRECISION,
      isStable: false,
      readAt: READ_AT,
    });

    expect(reading.isStable).toBe(false);
    expect(reading.readAt).toBe("2026-12-01T08:00:00.000Z");
  });

  it("rounds the net weight down to the resolution as well", () => {
    const reading = createWeightReading({
      grossMg: 94_050,
      tareMg: 50,
      profile: PRECISION,
      isStable: true,
      readAt: READ_AT,
    });

    expect(reading.grossMg).toBe(94_000);
    expect(reading.netMg).toBe(93_900);
  });

  it("reports a net weight that is a multiple of the resolution", () => {
    const reading = createWeightReading({
      grossMg: 94_050,
      tareMg: 50,
      profile: PRECISION,
      isStable: true,
      readAt: READ_AT,
    });

    expect(reading.netMg % PRECISION.resolutionMg).toBe(0);
  });
});
