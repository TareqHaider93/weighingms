import type {
  ConfigurationRepository,
  StoredConfiguration,
} from "./configuration-repository";
import { buildRuleConfiguration } from "./configuration-service";

/**
 * TRAINING CONFIGURATION. This is the only place in the code where scale capacities, the scale threshold and the
 * default tolerances are written down; everything else reads them from the database (FR-47).
 *
 * All quantities are whole milligrams and all percentages are whole basis points (100 basis points is 1%).
 *
 * - Precision Scale: 3 kg capacity, 0.1 g resolution, 4 decimals of a kilogram.
 * - Heavy-Duty Scale: 32 kg capacity, 1 g resolution, 3 decimals of a kilogram.
 * - A target of 3 kg or less uses the Precision Scale; anything above uses the Heavy-Duty Scale.
 * - "Approaching" starts at 10% (1000 basis points).
 * - Default tolerance is 0.5% (50 basis points), a placeholder from the mockup (assumption A-8). The absolute
 *   minimum keeps a small target from getting a tolerance finer than the scale can show: 200 mg (0.2 g, two
 *   resolution steps) on the Precision Scale and 5000 mg (5 g, five resolution steps) on the Heavy-Duty Scale.
 */
export const TRAINING_CONFIGURATION: StoredConfiguration = {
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
      resolutionMg: 1000,
      displayDecimals: 3,
      calibrationDueDate: null,
    },
  ],
  rule: {
    thresholdMg: 3_000_000,
    approachingPercentageBasisPoints: 1000,
    smallScaleId: "precision",
    largeScaleId: "heavy-duty",
  },
  defaultTolerances: [
    { scaleId: "precision", percentageBasisPoints: 50, minimumMg: 200 },
    { scaleId: "heavy-duty", percentageBasisPoints: 50, minimumMg: 5000 },
  ],
};

/**
 * Stores the training configuration when no configuration exists yet. Safe to run repeatedly: a stored configuration
 * (possibly changed by a supervisor) is never overwritten.
 */
export async function seedConfiguration({
  configurations,
  configuration = TRAINING_CONFIGURATION,
}: {
  configurations: ConfigurationRepository;
  configuration?: StoredConfiguration;
}): Promise<{ seeded: boolean }> {
  if (await configurations.read()) {
    return { seeded: false };
  }
  buildRuleConfiguration(configuration);
  await configurations.replace(configuration);
  return { seeded: true };
}
