import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { createApp } from "./app";
import { loadConfig } from "./config/config";
import { createLogger } from "./logging/logger";
import { checkDatabaseHealth } from "./persistence/health";
import { createPrismaClient } from "./persistence/prisma-client";

// The repository keeps a single .env at its root.
loadEnvFile({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const config = loadConfig();
const logger = createLogger({
  level: config.logLevel,
  nodeEnv: config.nodeEnv,
});
const prisma = createPrismaClient(config.databaseUrl);

const app = createApp({
  logger,
  exposeStack: config.nodeEnv !== "production",
  healthCheck: () =>
    checkDatabaseHealth(() => prisma.$runCommandRaw({ ping: 1 })),
});

const server = app.listen(config.apiPort, () => {
  logger.info({ port: config.apiPort }, "WeighingMS API listening");
});

function shutdown(signal: string): void {
  logger.info({ signal }, "shutting down");
  server.close(() => {
    void prisma.$disconnect().finally(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
