import { Writable } from "node:stream";

import { describe, expect, it } from "vitest";

import { createLogger } from "./logger";

function capture(): {
  destination: Writable;
  text: () => string;
  records: () => Record<string, unknown>[];
} {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const text = () => chunks.join("");
  const records = () =>
    text()
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { destination, text, records };
}

describe("createLogger", () => {
  it("writes one JSON object per line with the message", () => {
    const { destination, records } = capture();
    const logger = createLogger({
      level: "info",
      nodeEnv: "test",
      destination,
    });

    logger.info({ batchId: "B-24187" }, "batch selected");

    expect(records()).toHaveLength(1);
    expect(records()[0]).toMatchObject({
      msg: "batch selected",
      batchId: "B-24187",
    });
  });

  it("does not write messages below the configured level", () => {
    const { destination, records } = capture();
    const logger = createLogger({
      level: "warn",
      nodeEnv: "test",
      destination,
    });

    logger.info("quiet");
    logger.warn("loud");

    expect(records().map((record) => record["msg"])).toEqual(["loud"]);
  });

  it("redacts PINs, passwords, tokens and authorization data", () => {
    const { destination, text } = capture();
    const logger = createLogger({
      level: "info",
      nodeEnv: "test",
      destination,
    });

    logger.info(
      {
        pin: "1234",
        pinHash: "hash-value-1",
        user: {
          password: "password-value-1",
          token: "token-value-1",
          pin: "5678",
        },
        req: {
          headers: {
            authorization: "Bearer bearer-value-1",
            cookie: "sid=cookie-value-1",
          },
        },
        orderId: "SO-9931",
      },
      "sign-in attempt",
    );

    const output = text();
    for (const secret of [
      "1234",
      "5678",
      "hash-value-1",
      "password-value-1",
      "token-value-1",
      "bearer-value-1",
      "cookie-value-1",
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain("[Redacted]");
    expect(output).toContain("SO-9931");
  });

  it("builds a pretty-printing logger in development without throwing", () => {
    const logger = createLogger({ level: "info", nodeEnv: "development" });

    expect(typeof logger.info).toBe("function");
  });
});
