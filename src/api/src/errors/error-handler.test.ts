import { Writable } from "node:stream";

import { AppError } from "@weighingms/shared";
import type { NextFunction, Request, Response } from "express";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createLogger } from "../logging/logger";
import { createErrorHandler, notFoundHandler } from "./error-handler";

function capture() {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const records = () =>
    chunks
      .join("")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as { level: number; msg: string });
  return { destination, records };
}

function buildApp(exposeStack: boolean, throwing: () => never) {
  const { destination, records } = capture();
  const logger = createLogger({ level: "debug", nodeEnv: "test", destination });
  const app = express();
  app.get("/boom", () => throwing());
  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger, exposeStack }));
  return { app, records };
}

describe("error handler", () => {
  it("maps an AppError to its status and the standard error body", async () => {
    const { app } = buildApp(false, () => {
      throw new AppError("WEIGHT_OUT_OF_TOLERANCE", "Out of tolerance", {
        status: 409,
        details: { actualMg: 94600 },
      });
    });

    const response = await request(app).get("/boom");

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: "WEIGHT_OUT_OF_TOLERANCE",
        message: "Out of tolerance",
        details: { actualMg: 94600 },
      },
    });
  });

  it("returns a generic 500 for an unknown error and hides the internals", async () => {
    const { app } = buildApp(false, () => {
      throw new Error("connection string mongodb://user:secret@host failed");
    });

    const response = await request(app).get("/boom");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
        details: {},
      },
    });
    expect(JSON.stringify(response.body)).not.toContain("secret");
  });

  it("includes the stack only when exposeStack is true", async () => {
    const { app } = buildApp(true, () => {
      throw new Error("boom");
    });

    const response = await request(app).get("/boom");

    expect(response.status).toBe(500);
    expect(response.body.error.details.stack).toEqual(
      expect.stringContaining("boom"),
    );
  });

  it("includes the stack for an AppError of status 500 only when exposeStack is true", async () => {
    const { app } = buildApp(true, () => {
      throw new AppError("DB_UNAVAILABLE", "Database unavailable", {
        status: 503,
      });
    });

    const response = await request(app).get("/boom");

    expect(response.status).toBe(503);
    expect(response.body.error.details.stack).toEqual(expect.any(String));
  });

  it("logs client errors as warnings and server errors as errors", async () => {
    const client = buildApp(false, () => {
      throw new AppError("BAD", "bad", { status: 400 });
    });
    const server = buildApp(false, () => {
      throw new Error("kaboom");
    });

    await request(client.app).get("/boom");
    await request(server.app).get("/boom");

    expect(client.records().some((record) => record.level === 40)).toBe(true);
    expect(client.records().some((record) => record.level >= 50)).toBe(false);
    expect(server.records().some((record) => record.level === 50)).toBe(true);
  });

  it("answers a refusal whose details carry a message, even though the details are frozen", async () => {
    // The details are frozen, and they carry a `message` string — the shape the station's own
    // refusals use. A logger that cannot serialise that must not take the answer down with it:
    // the operator is waiting for a refusal, not for a crash.
    const { app } = buildApp(false, () => {
      throw new AppError("WEIGHT_OUT_OF_TOLERANCE", "Out of tolerance", {
        status: 422,
        details: {
          sessionId: "session-1",
          reasons: ["WEIGHT_OUT_OF_TOLERANCE"],
          message: "The weight is not within the tolerance for this component",
        },
      });
    });

    const response = await request(app).get("/boom");

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("WEIGHT_OUT_OF_TOLERANCE");
    expect(response.body.error.details["message"]).toBe(
      "The weight is not within the tolerance for this component",
    );
  });

  it("answers an unknown route with the standard NOT_FOUND error", async () => {
    const { app } = buildApp(false, () => {
      throw new Error("not used");
    });

    const response = await request(app).get("/missing");

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("hands the error to the default handler when the response has already started", () => {
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const handler = createErrorHandler({ logger, exposeStack: false });
    const next = vi.fn() as unknown as NextFunction;
    const error = new Error("late");

    handler(error, {} as Request, { headersSent: true } as Response, next);

    expect(next).toHaveBeenCalledWith(error);
  });
});
