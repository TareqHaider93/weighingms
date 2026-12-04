import { describe, expect, it } from "vitest";

import { createFakeApiClient } from "../test/fakes";
import { readConfiguration, scaleSelectionRuleOf } from "./configuration";

/**
 * The tests of the configuration boundary.
 *
 * The scale-selection rule is the station's own rule, so the tests are about the UI reading it
 * faithfully and handing it to the shared kernel rather than re-deriving it.
 */

/** The configuration as `GET /config` reports it. */
const CONFIGURATION = {
  scales: [
    {
      scaleId: "precision",
      name: "Precision Scale",
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
      calibrationDueDate: null,
    },
    {
      scaleId: "heavy-duty",
      name: "Heavy-Duty Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1_000,
      displayDecimals: 3,
      calibrationDueDate: null,
    },
  ],
  rule: {
    thresholdMg: 3_000_000,
    approachingPercentageBasisPoints: 50,
    smallScaleId: "precision",
    largeScaleId: "heavy-duty",
  },
  defaultTolerances: [],
};

describe("the configuration", () => {
  it("reads the station's rule from the configuration route", async () => {
    const client = createFakeApiClient([
      { path: "/config", method: "GET", body: CONFIGURATION },
    ]);

    const configuration = await readConfiguration(client);

    expect(configuration.rule.thresholdMg).toBe(3_000_000);
    expect(configuration.rule.smallScaleId).toBe("precision");
    expect(configuration.rule.largeScaleId).toBe("heavy-duty");
    expect(client.calls[0]?.path).toBe("/config");
  });

  it("turns the rule into the shared kernel's own rule", async () => {
    const client = createFakeApiClient([
      { path: "/config", method: "GET", body: CONFIGURATION },
    ]);

    const configuration = await readConfiguration(client);
    const rule = scaleSelectionRuleOf(configuration);

    expect(rule).not.toBeNull();
    expect(rule?.thresholdMg).toBe(3_000_000);
    expect(rule?.atOrBelow.id).toBe("precision");
    expect(rule?.atOrBelow.capacityMg).toBe(3_000_000);
    expect(rule?.above.id).toBe("heavy-duty");
    expect(rule?.above.capacityMg).toBe(32_000_000);
  });

  it("has no rule when the configuration does not name two scales", async () => {
    const client = createFakeApiClient([
      {
        path: "/config",
        method: "GET",
        body: {
          ...CONFIGURATION,
          scales: [CONFIGURATION.scales[0]],
        },
      },
    ]);

    const configuration = await readConfiguration(client);

    // One scale cannot choose between two, so the UI says so rather than inventing a second one.
    expect(scaleSelectionRuleOf(configuration)).toBeNull();
  });

  it("has no rule when the configuration names a scale it does not have", async () => {
    const client = createFakeApiClient([
      {
        path: "/config",
        method: "GET",
        body: {
          ...CONFIGURATION,
          rule: { ...CONFIGURATION.rule, largeScaleId: "missing" },
        },
      },
    ]);

    const configuration = await readConfiguration(client);

    expect(scaleSelectionRuleOf(configuration)).toBeNull();
  });
});
