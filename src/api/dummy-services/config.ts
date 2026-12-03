import { AppError } from "@weighingms/shared";

import {
  LOG_LEVELS,
  NODE_ENVIRONMENTS,
  parseChoice,
  parsePort,
  type LogLevel,
  type NodeEnvironment,
} from "../src/config/config";

export interface DummyConfig {
  nodeEnv: NodeEnvironment;
  logLevel: LogLevel;
  port: number;
}

type Env = Readonly<Record<string, string | undefined>>;

/**
 * Reads the environment of the dummy services. They are a separate process and need no database, so this does not
 * share the API's `loadConfig`. Every problem is reported at once and no value is echoed back.
 */
export function loadDummyConfig(env: Env = process.env): DummyConfig {
  const problems: string[] = [];

  const nodeEnv = parseChoice(
    "NODE_ENV",
    env["NODE_ENV"],
    NODE_ENVIRONMENTS,
    "development",
    problems,
  );
  const logLevel = parseChoice(
    "LOG_LEVEL",
    env["LOG_LEVEL"],
    LOG_LEVELS,
    "info",
    problems,
  );
  const port = parsePort(
    "DUMMY_SERVICES_PORT",
    env["DUMMY_SERVICES_PORT"],
    4100,
    problems,
  );

  if (problems.length > 0) {
    throw new AppError(
      "CONFIG_INVALID",
      "The environment configuration is invalid",
      { details: { problems } },
    );
  }

  return { nodeEnv, logLevel, port };
}
