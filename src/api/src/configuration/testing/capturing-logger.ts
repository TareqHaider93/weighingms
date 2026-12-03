import { Writable } from "node:stream";

import type { Logger } from "pino";

import { createLogger } from "../../logging/logger";

/** Test support: a real logger whose output a test can read back as parsed lines. */
export function createCapturingLogger(): {
  logger: Logger;
  lines: () => Record<string, unknown>[];
} {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: "debug", nodeEnv: "test", destination });
  return {
    logger,
    lines: () =>
      chunks
        .join("")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}
