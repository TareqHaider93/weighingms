import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { loadConfig } from "../config/config";
import { createLogger } from "../logging/logger";
import { createPrismaClient } from "../persistence/prisma-client";
import { createPinHasher } from "./pin-hasher";
import { PrismaOperatorRepository } from "./prisma-operator-repository";
import { seedOperators } from "./seed-operators";

// `pnpm --filter @weighingms/api seed:operators` adds the training operators to the local database.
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
  const result = await seedOperators({
    operators: new PrismaOperatorRepository(prisma),
    hasher: createPinHasher(),
  });
  logger.info(result, "training operators seeded");
} finally {
  await prisma.$disconnect();
}
