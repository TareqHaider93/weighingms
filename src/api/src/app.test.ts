import { Writable } from "node:stream";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "./app";
import { createLogger } from "./logging/logger";
import type { HealthStatus } from "./persistence/health";

function build(health: HealthStatus) {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: "info", nodeEnv: "test", destination });
  const app = createApp({
    logger,
    exposeStack: false,
    healthCheck: () => Promise.resolve(health),
  });
  return { app, output: () => chunks.join("") };
}

describe("createApp", () => {
  it("GET /health answers 200 and ok when the database is up", async () => {
    const { app } = build({ status: "ok" });

    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok",
      checkedAt: expect.any(String),
    });
  });

  it("GET /health answers 503 and unavailable with the reason when the database is down", async () => {
    const { app } = build({
      status: "unavailable",
      reason: "connection refused",
    });

    const response = await request(app).get("/health");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: "unavailable",
      reason: "connection refused",
      checkedAt: expect.any(String),
    });
  });

  it("answers an unknown route with the standard NOT_FOUND error", async () => {
    const { app } = build({ status: "ok" });

    const response = await request(app).get("/nope");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
        details: { method: "GET", path: "/nope" },
      },
    });
  });

  it("sets a request id header and echoes one that is supplied", async () => {
    const { app } = build({ status: "ok" });

    const generated = await request(app).get("/health");
    const supplied = await request(app)
      .get("/health")
      .set("x-request-id", "req-42");

    expect(generated.headers["x-request-id"]).toEqual(expect.any(String));
    expect(supplied.headers["x-request-id"]).toBe("req-42");
  });

  it("logs each request with method, url, status and duration, without secrets", async () => {
    const { app, output } = build({ status: "ok" });

    await request(app)
      .get("/health")
      .set("Authorization", "Bearer super-secret-token");

    const text = output();
    expect(text).toContain('"method":"GET"');
    expect(text).toContain('"url":"/health"');
    expect(text).toContain('"statusCode":200');
    expect(text).toContain("responseTime");
    expect(text).not.toContain("super-secret-token");
  });
});
