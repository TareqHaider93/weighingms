import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { loadConfig } from "../config/config";
import { createLogger } from "../logging/logger";
import { createPrismaClient } from "../persistence/prisma-client";
import { PrismaContainerRepository } from "./prisma-container-repository";
import { seedContainers } from "./seed-containers";

// `pnpm --filter @weighingms/api seed:containers` adds the training containers to the local database.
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
  const result = await seedContainers({
    containers: new PrismaContainerRepository(prisma),
  });
  logger.info(result, "training containers seeded");
} finally {
  await prisma.$disconnect();
}
