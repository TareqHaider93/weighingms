import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";
import { createContainerService } from "./container-service";
import { seedContainers } from "./seed-containers";
import { InMemoryContainerRepository } from "./testing/in-memory-container-repository";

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
  const containers = new InMemoryContainerRepository();
  await seedContainers({ containers });
  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    containers: createContainerService({ containers }),
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return { app, authorization: `Bearer ${token}` };
}

describe("GET /containers/:idOrTag", () => {
  it("returns the container and its tare in milligrams for a seeded id", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/containers/C-12")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      containerId: "C-12",
      type: "BUCKET",
      tag: "CT-C-12",
      tareMg: 214_000,
    });
  });

  it("finds a drum by the tag a scanner delivers", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/containers/CT-D-03")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      containerId: "D-03",
      type: "DRUM",
      tag: "CT-D-03",
      tareMg: 1_850_000,
    });
  });

  it("answers 404 CONTAINER_NOT_FOUND for an unknown container", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/containers/C-99")
      .set("Authorization", authorization);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("CONTAINER_NOT_FOUND");
  });

  it("answers 409 CONTAINER_OUT_OF_SERVICE for C-13", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/containers/C-13")
      .set("Authorization", authorization);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CONTAINER_OUT_OF_SERVICE");
  });

  it("answers 400 VALIDATION_ERROR for an id or tag that is far too long", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get(`/containers/${"C".repeat(300)}`)
      .set("Authorization", authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).get("/containers/C-12");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("answers 401 for a token that was never issued", async () => {
    const { app } = await build();

    const response = await request(app)
      .get("/containers/C-12")
      .set("Authorization", "Bearer not-a-real-token");

    expect(response.status).toBe(401);
  });
});

describe("createApp without the container service or the auth service", () => {
  it("does not expose the container route without the container service", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/containers/C-12");

    expect(response.status).toBe(404);
  });

  it("does not expose the container route without a way to sign in", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
      containers: createContainerService({
        containers: new InMemoryContainerRepository(),
      }),
    });

    const response = await request(app).get("/containers/C-12");

    expect(response.status).toBe(404);
  });
});
