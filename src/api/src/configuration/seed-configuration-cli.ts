import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { loadConfig } from "../config/config";
import { createLogger } from "../logging/logger";
import { createPrismaClient } from "../persistence/prisma-client";
import { PrismaConfigurationRepository } from "./prisma-configuration-repository";
import { seedConfiguration } from "./seed-configuration";

// `pnpm --filter @weighingms/api seed:configuration` stores the training configuration in the local database.
// A configuration that is already stored is left alone.
loadEnvFile({
  path: fileURLToPath(new URL("../../../../.env", import.meta.url)),
});

const config = loadConfig();
const logger = createLogger({
  level: config.logLevel,
  nodeEnv: config.nodeEnv,
});
const prisma = createPrismaClient(config.databaseUrl);

try {
  const result = await seedConfiguration({
    configurations: new PrismaConfigurationRepository(prisma),
  });
  logger.info(result, "training configuration seeded");
} finally {
  await prisma.$disconnect();
}
