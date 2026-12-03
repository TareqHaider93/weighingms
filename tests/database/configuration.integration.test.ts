import {
  quantityFromMilligrams,
  selectScale,
} from "../../src/shared/src/index";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { StoredConfiguration } from "../../src/api/src/configuration/configuration-repository";
import { createConfigurationService } from "../../src/api/src/configuration/configuration-service";
import { PrismaConfigurationRepository } from "../../src/api/src/configuration/prisma-configuration-repository";
import { seedConfiguration } from "../../src/api/src/configuration/seed-configuration";
import { createLogger } from "../../src/api/src/logging/logger";
import { createPrismaClient } from "../../src/api/src/persistence/prisma-client";

// Needs the Docker database, `prisma:generate` and `db:push` (see the README).
// The configuration is a single set of records, so this test clears the three collections first and puts back
// whatever was stored before when it finishes.
try {
  process.loadEnvFile();
} catch {
  // No .env file: DATABASE_URL may already be set in the environment.
}
const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env and start the database with `pnpm db:up`.",
  );
}

const prisma = createPrismaClient(databaseUrl);
const repository = new PrismaConfigurationRepository(prisma);
const logger = createLogger({ level: "silent", nodeEnv: "test" });
const service = createConfigurationService({ repository, logger });
const supervisor = { operatorId: "integration-supervisor" };
const COLLECTIONS = [
  "ScaleDefinition",
  "RuleConfiguration",
  "DefaultTolerance",
];

let original: StoredConfiguration | null = null;

async function clearCollections() {
  for (const collection of COLLECTIONS) {
    await prisma.$runCommandRaw({
      delete: collection,
      deletes: [{ q: {}, limit: 0 }],
    });
  }
}

beforeAll(async () => {
  await prisma.$connect();
  original = await repository.read();
  await clearCollections();
  await seedConfiguration({ configurations: repository });
});

afterAll(async () => {
  await clearCollections();
  if (original) {
    await repository.replace(original);
  }
  await prisma.$disconnect();
});

describe("station configuration in MongoDB", () => {
  it("reads the seeded scales, threshold and approaching percentage back in milligrams", async () => {
    const configuration = await service.getRuleConfiguration();

    const [precision, heavyDuty] = configuration.scales;
    expect(precision?.profile).toMatchObject({
      id: "precision",
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
    });
    expect(heavyDuty?.profile).toMatchObject({
      id: "heavy-duty",
      capacityMg: 32_000_000,
      resolutionMg: 1000,
      displayDecimals: 3,
    });
    expect(configuration.scaleSelection.thresholdMg).toBe(3_000_000);
    expect(configuration.approachingPercentageBasisPoints).toBe(1000);
    expect(configuration.scales.map((scale) => scale.defaultTolerance)).toEqual(
      [
        { percentageBasisPoints: 50, minimumMg: 200 },
        { percentageBasisPoints: 50, minimumMg: 5000 },
      ],
    );
  });

  it("leaves the stored configuration alone when the seed runs a second time", async () => {
    const before = await repository.read();

    const result = await seedConfiguration({ configurations: repository });

    expect(result).toEqual({ seeded: false });
    expect(await repository.read()).toEqual(before);
  });

  it("applies a changed threshold and Precision capacity on the next read, with no restart", async () => {
    await service.updateConfiguration(
      {
        thresholdMg: 4_000_000,
        scales: [{ scaleId: "precision", capacityMg: 4_000_000 }],
      },
      supervisor,
    );

    const { scaleSelection } = await service.getRuleConfiguration();
    expect(
      selectScale(quantityFromMilligrams(3_500_000), scaleSelection).id,
    ).toBe("precision");
  });

  it("applies a changed default tolerance on the next read", async () => {
    await service.updateConfiguration(
      {
        defaultTolerances: [
          { scaleId: "heavy-duty", percentageBasisPoints: 60, minimumMg: 6000 },
        ],
      },
      supervisor,
    );

    const { scales } = await service.getRuleConfiguration();
    expect(scales[1]?.defaultTolerance).toEqual({
      percentageBasisPoints: 60,
      minimumMg: 6000,
    });
  });

  it("changes nothing when an update is invalid", async () => {
    const before = await repository.read();

    await expect(
      service.updateConfiguration({ thresholdMg: 5_000_000 }, supervisor),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
    await expect(
      service.updateConfiguration(
        {
          thresholdMg: 4_000_000,
          scales: [{ scaleId: "heavy-duty", capacityMg: -1 }],
        },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_SCALE_PROFILE" });

    expect(await repository.read()).toEqual(before);
  });

  it("refuses a value that does not fit a 32-bit integer and stores nothing", async () => {
    const before = await repository.read();

    await expect(
      service.updateConfiguration(
        { scales: [{ scaleId: "heavy-duty", capacityMg: 2_147_483_648 }] },
        supervisor,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });

    expect(await repository.read()).toEqual(before);
  });
});
