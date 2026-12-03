import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { createApp } from "./app";
import { createAuditService } from "./audit/audit-service";
import { PrismaAuditRepository } from "./audit/prisma-audit-repository";
import { createAuthService } from "./auth/auth-service";
import { createPinHasher } from "./auth/pin-hasher";
import { PrismaOperatorRepository } from "./auth/prisma-operator-repository";
import { PrismaSessionRepository } from "./auth/prisma-session-repository";
import { loadConfig } from "./config/config";
import { createContainerService } from "./containers/container-service";
import { PrismaContainerRepository } from "./containers/prisma-container-repository";
import { createConfigurationService } from "./configuration/configuration-service";
import { PrismaConfigurationRepository } from "./configuration/prisma-configuration-repository";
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

const auth = createAuthService({
  operators: new PrismaOperatorRepository(prisma),
  sessions: new PrismaSessionRepository(prisma),
  hasher: createPinHasher(),
  clock: { now: () => new Date() },
  sessionTtlMinutes: config.sessionTtlMinutes,
});

const audit = createAuditService({
  repository: new PrismaAuditRepository(prisma),
  clock: { now: () => new Date() },
});

const containers = createContainerService({
  containers: new PrismaContainerRepository(prisma),
});

const configuration = createConfigurationService({
  repository: new PrismaConfigurationRepository(prisma),
  logger,
});

const app = createApp({
  logger,
  exposeStack: config.nodeEnv !== "production",
  healthCheck: () =>
    checkDatabaseHealth(() => prisma.$runCommandRaw({ ping: 1 })),
  auth,
  audit,
  containers,
  configuration,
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
