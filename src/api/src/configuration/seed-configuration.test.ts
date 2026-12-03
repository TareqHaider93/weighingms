import { describe, expect, it } from "vitest";

import { buildRuleConfiguration } from "./configuration-service";
import {
  seedConfiguration,
  TRAINING_CONFIGURATION,
} from "./seed-configuration";
import { InMemoryConfigurationRepository } from "./testing/in-memory-configuration-repository";

describe("seedConfiguration", () => {
  it("stores the training configuration when nothing is stored", async () => {
    const configurations = new InMemoryConfigurationRepository();

    const result = await seedConfiguration({ configurations });

    expect(result).toEqual({ seeded: true });
    expect(await configurations.read()).toEqual(TRAINING_CONFIGURATION);
  });

  it("holds the Precision and Heavy-Duty scales in milligrams", () => {
    const [precision, heavyDuty] = TRAINING_CONFIGURATION.scales;

    expect(precision).toMatchObject({
      name: "Precision Scale",
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
    });
    expect(heavyDuty).toMatchObject({
      name: "Heavy-Duty Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1000,
      displayDecimals: 3,
    });
    expect(TRAINING_CONFIGURATION.rule).toMatchObject({
      thresholdMg: 3_000_000,
      approachingPercentageBasisPoints: 1000,
      smallScaleId: precision?.scaleId,
      largeScaleId: heavyDuty?.scaleId,
    });
  });

  it("passes the same validation as every other configuration", () => {
    expect(() => buildRuleConfiguration(TRAINING_CONFIGURATION)).not.toThrow();
  });

  it("gives each scale a default tolerance near 0.5% and a minimum that is a whole number of resolution steps", () => {
    for (const scale of TRAINING_CONFIGURATION.scales) {
      const tolerance = TRAINING_CONFIGURATION.defaultTolerances.find(
        (candidate) => candidate.scaleId === scale.scaleId,
      );

      expect(tolerance?.percentageBasisPoints).toBe(50);
      expect(tolerance?.minimumMg).toBeGreaterThan(0);
      expect((tolerance?.minimumMg ?? 1) % scale.resolutionMg).toBe(0);
    }
  });

  it("leaves a stored configuration alone, so it can be run twice", async () => {
    const configurations = new InMemoryConfigurationRepository();
    await seedConfiguration({ configurations });
    const stored = await configurations.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await configurations.replace({
      ...stored,
      rule: { ...stored.rule, approachingPercentageBasisPoints: 2500 },
    });

    const second = await seedConfiguration({ configurations });

    expect(second).toEqual({ seeded: false });
    expect(configurations.replaceCount).toBe(2);
    expect(
      (await configurations.read())?.rule.approachingPercentageBasisPoints,
    ).toBe(2500);
  });

  it("refuses to store a configuration that is not valid", async () => {
    const configurations = new InMemoryConfigurationRepository();

    await expect(
      seedConfiguration({
        configurations,
        configuration: {
          ...TRAINING_CONFIGURATION,
          rule: { ...TRAINING_CONFIGURATION.rule, thresholdMg: -1 },
        },
      }),
    ).rejects.toMatchObject({ code: "INVALID_SCALE_RULE" });

    expect(await configurations.read()).toBeNull();
  });
});
