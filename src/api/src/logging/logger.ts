import pino, {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from "pino";
import pretty from "pino-pretty";

import type { LogLevel, NodeEnvironment } from "../config/config";

/** Fields that must never reach a log: PINs, credentials, tokens and authorization headers. */
export const REDACT_PATHS = [
  "pin",
  "pinHash",
  "password",
  "token",
  "authorization",
  "*.pin",
  "*.pinHash",
  "*.password",
  "*.token",
  "*.authorization",
  "req.headers.authorization",
  "req.headers.cookie",
] as const;

export interface CreateLoggerOptions {
  level: LogLevel;
  nodeEnv: NodeEnvironment;
  /** Where lines are written. Tests pass a capturing stream. */
  destination?: DestinationStream;
}

/** Structured JSON logging with redaction; human-readable output in development. */
export function createLogger({
  level,
  nodeEnv,
  destination,
}: CreateLoggerOptions): Logger {
  const options: LoggerOptions = {
    level,
    redact: { paths: [...REDACT_PATHS], censor: "[Redacted]" },
  };

  if (destination !== undefined) {
    return pino(options, destination);
  }
  if (nodeEnv === "development") {
    return pino(options, pretty({ colorize: true }));
  }
  return pino(options);
}
