import { fileURLToPath } from "node:url";

import { config as loadEnvFile } from "dotenv";

import { createLogger } from "../src/logging/logger";
import { createDummyApp } from "./app";
import { loadDummyConfig } from "./config";
import { createDummyState } from "./state";

// The repository keeps a single .env at its root.
loadEnvFile({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

const config = loadDummyConfig();
const logger = createLogger({
  level: config.logLevel,
  nodeEnv: config.nodeEnv,
});

const state = createDummyState();
const app = createDummyApp({ logger, state });

const server = app.listen(config.port, () => {
  logger.info({ port: config.port }, "WeighingMS dummy services listening");
});

function shutdown(signal: string): void {
  logger.info({ signal }, "shutting down");
  state.scales.stopAll();
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => {
  shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
