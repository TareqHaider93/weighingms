import { quantityFromMilligrams, selectScale } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import {
  createConfigurationService,
  type ConfigurationUpdate,
} from "./configuration-service";
import { seedConfiguration } from "./seed-configuration";
import { createCapturingLogger } from "./testing/capturing-logger";
import { InMemoryConfigurationRepository } from "./testing/in-memory-configuration-repository";

const supervisor = { operatorId: "op-training-ahmed" };
const PRECISION = "precision";
const HEAVY_DUTY = "heavy-duty";

async function build({ seed = true }: { seed?: boolean } = {}) {
  const repository = new InMemoryConfigurationRepository();
  if (seed) {
    await seedConfiguration({ configurations: repository });
  }
  const { logger, lines } = createCapturingLogger();
  const service = createConfigurationService({ repository, logger });
  return { service, repository, lines };
}

function targetOf(milligrams: number) {
  return quantityFromMilligrams(milligrams);
}

describe("getRuleConfiguration", () => {
  it("reads the seeded scales, threshold and approaching percentage in milligrams", async () => {
    const { service } = await build();

    const configuration = await service.getRuleConfiguration();

    const [precision, heavyDuty] = configuration.scales;
    expect(precision?.profile).toMatchObject({
      id: PRECISION,
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
    });
    expect(heavyDuty?.profile).toMatchObject({
      id: HEAVY_DUTY,
      capacityMg: 32_000_000,
      resolutionMg: 1000,
      displayDecimals: 3,
    });
    expect(configuration.scaleSelection.thresholdMg).toBe(3_000_000);
    expect(configuration.approachingPercentageBasisPoints).toBe(1000);
  });

  it("builds a selection rule the weighing rules can use", async () => {
    const { service } = await build();

    const { scaleSelection } = await service.getRuleConfiguration();

    expect(selectScale(targetOf(3_000_000), scaleSelection).id).toBe(PRECISION);
    expect(selectScale(targetOf(3_000_001), scaleSelection).id).toBe(
      HEAVY_DUTY,
    );
  });

  it("holds a default tolerance for each scale, with a percentage and a minimum", async () => {
    const { service } = await build();

    const { scales } = await service.getRuleConfiguration();

    expect(scales).toHaveLength(2);
    for (const scale of scales) {
      expect(scale.defaultTolerance.percentageBasisPoints).toBe(50);
      expect(scale.defaultTolerance.minimumMg).toBeGreaterThan(0);
    }
  });

  it("orders the scales from the smallest capacity to the largest", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await repository.replace({
      ...stored,
      scales: [...stored.scales].reverse(),
    });

    const { scales } = await service.getRuleConfiguration();

    expect(scales.map((scale) => scale.profile.id)).toEqual([
      PRECISION,
      HEAVY_DUTY,
    ]);
  });

  it("answers unavailable instead of guessing when nothing is stored", async () => {
    const { service } = await build({ seed: false });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
      status: 503,
    });
  });

  it("answers unavailable and logs when a stored value is not valid", async () => {
    const { service, repository, lines } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await repository.replace({
      ...stored,
      scales: stored.scales.map((scale) =>
        scale.scaleId === PRECISION ? { ...scale, capacityMg: -5 } : scale,
      ),
    });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
      status: 503,
    });
    expect(lines()).toContainEqual(
      expect.objectContaining({
        level: 50,
        code: "INVALID_SCALE_PROFILE",
        msg: "the stored configuration is not valid",
      }),
    );
  });

  it("answers unavailable when the rule names a scale that is not stored", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await repository.replace({
      ...stored,
      rule: { ...stored.rule, largeScaleId: "missing" },
    });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
    });
  });

  it("answers unavailable when a scale has no default tolerance", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await repository.replace({
      ...stored,
      defaultTolerances: stored.defaultTolerances.slice(0, 1),
    });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
    });
  });

  it("answers unavailable when two scales share one id", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    const first = stored.scales[0];
    if (!first) {
      throw new Error("expected a stored scale");
    }
    await repository.replace({
      ...stored,
      scales: [...stored.scales, { ...first }],
    });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
    });
  });

  it("answers unavailable when a default tolerance names one scale twice", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    const first = stored.defaultTolerances[0];
    if (!first) {
      throw new Error("expected a stored default tolerance");
    }
    await repository.replace({
      ...stored,
      defaultTolerances: [...stored.defaultTolerances, { ...first }],
    });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
    });
  });

  it("answers unavailable when a default tolerance names a scale that is not stored", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await repository.replace({
      ...stored,
      defaultTolerances: [
        ...stored.defaultTolerances,
        { scaleId: "missing", percentageBasisPoints: 50, minimumMg: 200 },
      ],
    });

    await expect(service.getRuleConfiguration()).rejects.toMatchObject({
      code: "CONFIGURATION_UNAVAILABLE",
    });
  });

  it("passes an unexpected failure through untouched", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    // A corrupted document can hold a value of the wrong type. The kernel then fails with a plain
    // TypeError, which is not an AppError: it must not be dressed up as "the configuration is unavailable".
    await repository.replace({
      ...stored,
      scales: stored.scales.map((scale) =>
        scale.scaleId === PRECISION
          ? { ...scale, scaleId: null as unknown as string }
          : scale,
      ),
    });

    await expect(service.getRuleConfiguration()).rejects.toThrow(TypeError);
  });
});

describe("updateConfiguration: changing the threshold", () => {
  it("applies a new threshold together with a larger Precision capacity on the next read, with no restart", async () => {
    const { service } = await build();
    const before = await service.getRuleConfiguration();
    expect(selectScale(targetOf(3_500_000), before.scaleSelection).id).toBe(
      HEAVY_DUTY,
    );

    await service.updateConfiguration(
      {
        thresholdMg: 4_000_000,
        scales: [{ scaleId: PRECISION, capacityMg: 4_000_000 }],
      },
      supervisor,
    );

    const after = await service.getRuleConfiguration();
    expect(after.scaleSelection.thresholdMg).toBe(4_000_000);
    expect(selectScale(targetOf(3_500_000), after.scaleSelection).id).toBe(
      PRECISION,
    );
  });

  it("returns the configuration it saved", async () => {
    const { service } = await build();

    const saved = await service.updateConfiguration(
      { approachingPercentageBasisPoints: 2500 },
      supervisor,
    );

    expect(saved.approachingPercentageBasisPoints).toBe(2500);
    expect(await service.getRuleConfiguration()).toEqual(saved);
  });

  it("refuses a threshold above the Precision capacity with a clear message and changes nothing", async () => {
    const { service, repository } = await build();
    const before = await repository.read();

    await expect(
      service.updateConfiguration({ thresholdMg: 4_000_000 }, supervisor),
    ).rejects.toMatchObject({
      code: "INVALID_CONFIGURATION",
      status: 400,
      message: expect.stringContaining(
        "threshold (4000000 mg) must not be above the capacity of the Precision Scale (3000000 mg)",
      ),
    });

    expect(await repository.read()).toEqual(before);
    expect(repository.replaceCount).toBe(1);
  });

  it("refuses a Precision capacity below the threshold", async () => {
    const { service, repository } = await build();

    await expect(
      service.updateConfiguration(
        { scales: [{ scaleId: PRECISION, capacityMg: 2_000_000 }] },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });

    expect(repository.replaceCount).toBe(1);
  });

  it.each([
    ["negative", -1],
    ["zero", 0],
    ["not a whole number", 1.5],
    ["not a number", Number.NaN],
  ])("refuses a threshold that is %s", async (_name, thresholdMg) => {
    const { service, repository } = await build();

    await expect(
      service.updateConfiguration({ thresholdMg }, supervisor),
    ).rejects.toMatchObject({ code: "INVALID_SCALE_RULE" });

    expect(repository.replaceCount).toBe(1);
  });

  it("refuses a Heavy-Duty capacity that is not larger than the Precision capacity", async () => {
    const { service } = await build();

    await expect(
      service.updateConfiguration(
        { scales: [{ scaleId: HEAVY_DUTY, capacityMg: 3_000_000 }] },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_SCALE_RULE" });
  });
});

describe("updateConfiguration: scales", () => {
  it("changes a name, resolution and display decimals together", async () => {
    const { service } = await build();

    const saved = await service.updateConfiguration(
      {
        scales: [
          {
            scaleId: HEAVY_DUTY,
            name: "Heavy-Duty Scale 2",
            resolutionMg: 5000,
            displayDecimals: 3,
          },
        ],
      },
      supervisor,
    );

    expect(saved.scales[1]?.profile).toMatchObject({
      name: "Heavy-Duty Scale 2",
      resolutionMg: 5000,
      capacityMg: 32_000_000,
    });
  });

  it.each([
    ["a negative capacity", { capacityMg: -1 }],
    ["a zero resolution", { resolutionMg: 0 }],
    ["a resolution above the capacity", { resolutionMg: 4_000_000 }],
    ["seven display decimals", { displayDecimals: 7 }],
    ["a display coarser than the resolution", { displayDecimals: 2 }],
    ["a blank name", { name: " " }],
  ])("refuses %s", async (_name, change) => {
    const { service, repository } = await build();

    await expect(
      service.updateConfiguration(
        { scales: [{ scaleId: PRECISION, ...change }] },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_SCALE_PROFILE" });

    expect(repository.replaceCount).toBe(1);
  });

  it("accepts the largest value MongoDB can store as a 32-bit integer", async () => {
    const { service } = await build();

    const saved = await service.updateConfiguration(
      { scales: [{ scaleId: HEAVY_DUTY, capacityMg: 2_147_483_647 }] },
      supervisor,
    );

    expect(saved.scales[1]?.profile.capacityMg).toBe(2_147_483_647);
  });

  it.each([
    [
      "a capacity",
      { scales: [{ scaleId: HEAVY_DUTY, capacityMg: 2_147_483_648 }] },
    ],
    [
      "a resolution",
      { scales: [{ scaleId: HEAVY_DUTY, resolutionMg: 2_147_483_648 }] },
    ],
    [
      "a default tolerance minimum",
      {
        defaultTolerances: [{ scaleId: HEAVY_DUTY, minimumMg: 2_147_483_648 }],
      },
    ],
  ] satisfies [string, ConfigurationUpdate][])(
    "refuses %s that does not fit a 32-bit integer",
    async (_name, update) => {
      const { service, repository } = await build();

      await expect(
        service.updateConfiguration(update, supervisor),
      ).rejects.toMatchObject({
        code: "INVALID_CONFIGURATION",
        message: expect.stringContaining("32-bit"),
      });

      expect(repository.replaceCount).toBe(1);
    },
  );

  it("refuses a threshold that does not fit a 32-bit integer", async () => {
    const { service } = await build();

    await expect(
      service.updateConfiguration({ thresholdMg: 2_147_483_648 }, supervisor),
    ).rejects.toMatchObject({
      code: "INVALID_CONFIGURATION",
      message: expect.stringContaining("32-bit"),
    });
  });

  it("refuses a scale that does not exist", async () => {
    const { service } = await build();

    await expect(
      service.updateConfiguration(
        { scales: [{ scaleId: "unknown", capacityMg: 1000 }] },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  });

  it("refuses the same scale named twice in one update", async () => {
    const { service } = await build();

    await expect(
      service.updateConfiguration(
        {
          scales: [
            { scaleId: PRECISION, name: "A" },
            { scaleId: PRECISION, name: "B" },
          ],
        },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  });
});

describe("updateConfiguration: approaching percentage", () => {
  it.each([
    ["zero", 0],
    ["negative", -10],
    ["above 100%", 10_001],
    ["not a whole number of basis points", 12.5],
  ])("refuses a percentage that is %s", async (_name, basisPoints) => {
    const { service, repository } = await build();

    await expect(
      service.updateConfiguration(
        { approachingPercentageBasisPoints: basisPoints },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });

    expect(repository.replaceCount).toBe(1);
  });

  it("accepts exactly 100%", async () => {
    const { service } = await build();

    const saved = await service.updateConfiguration(
      { approachingPercentageBasisPoints: 10_000 },
      supervisor,
    );

    expect(saved.approachingPercentageBasisPoints).toBe(10_000);
  });
});

describe("updateConfiguration: default tolerance", () => {
  it("applies a changed default on the next read", async () => {
    const { service } = await build();

    await service.updateConfiguration(
      {
        defaultTolerances: [
          { scaleId: PRECISION, percentageBasisPoints: 75, minimumMg: 300 },
        ],
      },
      supervisor,
    );

    const { scales } = await service.getRuleConfiguration();
    expect(scales[0]?.defaultTolerance).toEqual({
      percentageBasisPoints: 75,
      minimumMg: 300,
    });
    expect(scales[1]?.defaultTolerance.percentageBasisPoints).toBe(50);
  });

  it.each([
    ["a percentage of zero", { percentageBasisPoints: 0 }],
    ["a negative percentage", { percentageBasisPoints: -1 }],
    ["a percentage above 100%", { percentageBasisPoints: 10_001 }],
    ["a fractional percentage", { percentageBasisPoints: 0.5 }],
    ["a minimum of zero", { minimumMg: 0 }],
    ["a negative minimum", { minimumMg: -100 }],
    ["a fractional minimum", { minimumMg: 100.5 }],
    ["a minimum above the scale capacity", { minimumMg: 3_000_100 }],
  ])("refuses %s", async (_name, change) => {
    const { service, repository } = await build();

    await expect(
      service.updateConfiguration(
        { defaultTolerances: [{ scaleId: PRECISION, ...change }] },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });

    expect(repository.replaceCount).toBe(1);
  });

  it("refuses a default tolerance for a scale that does not exist", async () => {
    const { service } = await build();

    await expect(
      service.updateConfiguration(
        {
          defaultTolerances: [{ scaleId: "unknown", percentageBasisPoints: 5 }],
        },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  });
});

describe("updateConfiguration: saving and logging", () => {
  it("logs who changed what, with the old and the new value", async () => {
    const { service, lines } = await build();

    await service.updateConfiguration(
      {
        thresholdMg: 4_000_000,
        scales: [{ scaleId: PRECISION, capacityMg: 4_000_000 }],
      },
      supervisor,
    );

    expect(lines()).toContainEqual(
      expect.objectContaining({
        level: 30,
        msg: "station configuration changed",
        operatorId: "op-training-ahmed",
        changes: [
          { field: "thresholdMg", from: 3_000_000, to: 4_000_000 },
          {
            field: "scale.precision.capacityMg",
            from: 3_000_000,
            to: 4_000_000,
          },
        ],
      }),
    );
  });

  it("logs a changed default tolerance and a changed name", async () => {
    const { service, lines } = await build();

    await service.updateConfiguration(
      {
        scales: [{ scaleId: HEAVY_DUTY, name: "Big Scale" }],
        defaultTolerances: [{ scaleId: HEAVY_DUTY, percentageBasisPoints: 60 }],
      },
      supervisor,
    );

    expect(lines()).toContainEqual(
      expect.objectContaining({
        changes: [
          {
            field: "scale.heavy-duty.name",
            from: "Heavy-Duty Scale",
            to: "Big Scale",
          },
          {
            field: "defaultTolerance.heavy-duty.percentageBasisPoints",
            from: 50,
            to: 60,
          },
        ],
      }),
    );
  });

  it("saves and logs nothing when the update changes nothing", async () => {
    const { service, repository, lines } = await build();

    await service.updateConfiguration(
      { thresholdMg: 3_000_000, scales: [], defaultTolerances: [] },
      supervisor,
    );

    expect(repository.replaceCount).toBe(1);
    expect(lines()).toEqual([]);
  });

  it("answers unavailable when there is nothing to update", async () => {
    const { service } = await build({ seed: false });

    await expect(
      service.updateConfiguration({ thresholdMg: 1000 }, supervisor),
    ).rejects.toMatchObject({ code: "CONFIGURATION_UNAVAILABLE" });
  });

  it("can repair a stored configuration that is no longer valid", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    await repository.replace({
      ...stored,
      scales: stored.scales.map((scale) =>
        scale.scaleId === PRECISION ? { ...scale, capacityMg: -5 } : scale,
      ),
    });

    await service.updateConfiguration(
      { scales: [{ scaleId: PRECISION, capacityMg: 3_000_000 }] },
      supervisor,
    );

    await expect(service.getRuleConfiguration()).resolves.toBeDefined();
  });

  it("carries the stored calibration due date through", async () => {
    const { service, repository } = await build();
    const stored = await repository.read();
    if (!stored) {
      throw new Error("expected a stored configuration");
    }
    const due = new Date("2027-03-01T00:00:00.000Z");
    await repository.replace({
      ...stored,
      scales: stored.scales.map((scale) =>
        scale.scaleId === PRECISION
          ? { ...scale, calibrationDueDate: due }
          : scale,
      ),
    });

    const { scales } = await service.getRuleConfiguration();

    expect(scales[0]?.calibrationDueDate).toEqual(due);
    expect(scales[1]?.calibrationDueDate).toBeNull();
  });
});
