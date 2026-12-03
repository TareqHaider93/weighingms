import type { AppPrismaClient } from "../persistence/prisma-client";
import type {
  ConfigurationRepository,
  StoredConfiguration,
} from "./configuration-repository";

/** The one rule record always has this id. */
const RULE_ID = "station";

/**
 * Stores the station configuration in MongoDB through Prisma. Reads and the replacement each run in one transaction,
 * so a reader never sees half of an update. Covered by the Docker-based tests.
 */
export class PrismaConfigurationRepository implements ConfigurationRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async read(): Promise<StoredConfiguration | null> {
    const [scales, rule, tolerances] = await this.prisma.$transaction([
      this.prisma.scaleDefinition.findMany(),
      this.prisma.ruleConfiguration.findUnique({ where: { id: RULE_ID } }),
      this.prisma.defaultTolerance.findMany(),
    ]);
    if (!rule) {
      return null;
    }
    return {
      scales: scales.map((row) => ({
        scaleId: row.id,
        name: row.name,
        capacityMg: row.capacityMg,
        resolutionMg: row.resolutionMg,
        displayDecimals: row.displayDecimals,
        calibrationDueDate: row.calibrationDueDate,
      })),
      rule: {
        thresholdMg: rule.thresholdMg,
        approachingPercentageBasisPoints: rule.approachingPercentageBasisPoints,
        smallScaleId: rule.smallScaleId,
        largeScaleId: rule.largeScaleId,
      },
      defaultTolerances: tolerances.map((row) => ({
        scaleId: row.scaleId,
        percentageBasisPoints: row.percentageBasisPoints,
        minimumMg: row.minimumMg,
      })),
    };
  }

  async replace(configuration: StoredConfiguration): Promise<void> {
    const scaleIds = configuration.scales.map((scale) => scale.scaleId);
    const { rule } = configuration;
    const ruleData = {
      thresholdMg: rule.thresholdMg,
      approachingPercentageBasisPoints: rule.approachingPercentageBasisPoints,
      smallScaleId: rule.smallScaleId,
      largeScaleId: rule.largeScaleId,
    };

    await this.prisma.$transaction([
      ...configuration.scales.map((scale) => {
        const data = {
          name: scale.name,
          capacityMg: scale.capacityMg,
          resolutionMg: scale.resolutionMg,
          displayDecimals: scale.displayDecimals,
          calibrationDueDate: scale.calibrationDueDate,
        };
        return this.prisma.scaleDefinition.upsert({
          where: { id: scale.scaleId },
          create: { id: scale.scaleId, ...data },
          update: data,
        });
      }),
      this.prisma.ruleConfiguration.upsert({
        where: { id: RULE_ID },
        create: { id: RULE_ID, ...ruleData },
        update: ruleData,
      }),
      ...configuration.defaultTolerances.map((tolerance) => {
        const data = {
          percentageBasisPoints: tolerance.percentageBasisPoints,
          minimumMg: tolerance.minimumMg,
        };
        return this.prisma.defaultTolerance.upsert({
          where: { scaleId: tolerance.scaleId },
          create: { scaleId: tolerance.scaleId, ...data },
          update: data,
        });
      }),
      this.prisma.scaleDefinition.deleteMany({
        where: { id: { notIn: scaleIds } },
      }),
      this.prisma.defaultTolerance.deleteMany({
        where: { scaleId: { notIn: scaleIds } },
      }),
    ]);
  }
}
