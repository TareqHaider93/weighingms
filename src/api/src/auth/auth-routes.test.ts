import { Writable } from "node:stream";

import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createLogger } from "../logging/logger";
import { createAuthService } from "./auth-service";
import { createPinHasher } from "./pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "./testing/in-memory-repositories";

async function build() {
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-01T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });

  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger({ level: "debug", nodeEnv: "test", destination });
  const app = createApp({
    logger,
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
  });
  return { app, logs: () => chunks.join("") };
}

async function signIn(app: Awaited<ReturnType<typeof build>>["app"]) {
  const response = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  return response.body as { token: string };
}

describe("POST /auth/sign-in", () => {
  it("returns a token, the expiry and the operator, and nothing secret", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/auth/sign-in")
      .send({ badgeId: "B-1001", pin: "4821" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      expiresAt: "2026-12-01T16:00:00.000Z",
      operator: { operatorId: "op-1", name: "R. Karim", role: "OPERATOR" },
    });
    expect(JSON.stringify(response.body)).not.toContain("pinHash");
  });

  it("answers 401 INVALID_CREDENTIALS for a wrong PIN", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/auth/sign-in")
      .send({ badgeId: "B-1001", pin: "0000" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it.each([
    ["no body", undefined],
    ["a missing PIN", { badgeId: "B-1001" }],
    ["a missing badge", { pin: "4821" }],
    ["a PIN that is not text", { badgeId: "B-1001", pin: 4821 }],
    ["an empty badge", { badgeId: "", pin: "4821" }],
    ["an empty PIN", { badgeId: "B-1001", pin: "" }],
    ["a badge that is far too long", { badgeId: "B".repeat(300), pin: "4821" }],
  ])("answers 400 VALIDATION_ERROR for %s", async (_name, body) => {
    const { app } = await build();

    const response = await request(app)
      .post("/auth/sign-in")
      .send(body as object | undefined);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("never writes the PIN or the token to the logs", async () => {
    const { app, logs } = await build();
    await request(app)
      .post("/auth/sign-in")
      .send({ badgeId: "B-1001", pin: "0000" });
    const { token } = await signIn(app);
    await request(app).get("/auth/me").set("Authorization", `Bearer ${token}`);

    // The request id is a random UUID that can contain any four digits by chance, and it is an
    // opaque identifier rather than the PIN. It is dropped before checking; every other field is
    // still checked, so a PIN written into the message, the request body or the error would be
    // caught.
    const checked = logs()
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => {
        const record = JSON.parse(line) as Record<string, unknown>;
        const withoutTopLevelId = { ...record };
        delete withoutTopLevelId["id"];
        const request = {
          ...((record["req"] ?? {}) as Record<string, unknown>),
        };
        delete request["id"];
        return JSON.stringify({ ...withoutTopLevelId, req: request });
      })
      .join("\n");

    expect(checked).not.toContain("0000");
    expect(checked).not.toContain("4821");
    expect(checked).not.toContain(token);
  });
});

describe("GET /auth/me", () => {
  it("returns the signed-in operator", async () => {
    const { app } = await build();
    const { token } = await signIn(app);

    const response = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      operatorId: "op-1",
      name: "R. Karim",
      role: "OPERATOR",
    });
  });

  it("answers 401 without a token", async () => {
    const { app } = await build();

    const response = await request(app).get("/auth/me");

    expect(response.status).toBe(401);
  });
});

describe("POST /auth/sign-out", () => {
  it("ends the session so the token is refused afterwards", async () => {
    const { app } = await build();
    const { token } = await signIn(app);

    const out = await request(app)
      .post("/auth/sign-out")
      .set("Authorization", `Bearer ${token}`);
    const after = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(out.status).toBe(204);
    expect(after.status).toBe(401);
  });

  it("answers 401 without a token", async () => {
    const { app } = await build();

    const response = await request(app).post("/auth/sign-out");

    expect(response.status).toBe(401);
  });
});

describe("createApp without an auth service", () => {
  it("does not expose the auth routes", async () => {
    const hasher = createPinHasher({ cost: 1024 });
    expect(hasher).toBeDefined();
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const app = createApp({
      logger,
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/auth/me");

    expect(response.status).toBe(404);
  });
});
