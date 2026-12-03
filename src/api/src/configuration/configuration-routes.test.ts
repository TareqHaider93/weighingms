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
import { createConfigurationService } from "./configuration-service";
import { seedConfiguration } from "./seed-configuration";
import { createCapturingLogger } from "./testing/capturing-logger";
import { InMemoryConfigurationRepository } from "./testing/in-memory-configuration-repository";

async function build({ seed = true }: { seed?: boolean } = {}) {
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
  await operators.save({
    operatorId: "sup-1",
    name: "S. Ahmed",
    badgeId: "B-9001",
    role: "SUPERVISOR",
    pinHash: await hasher.hash("7390"),
    active: true,
  });
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-01T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });

  const repository = new InMemoryConfigurationRepository();
  if (seed) {
    await seedConfiguration({ configurations: repository });
  }
  const { logger, lines } = createCapturingLogger();
  const configuration = createConfigurationService({ repository, logger });
  const app = createApp({
    logger,
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    configuration,
  });

  const tokenFor = async (badgeId: string, pin: string) => {
    const response = await request(app)
      .post("/auth/sign-in")
      .send({ badgeId, pin });
    return (response.body as { token: string }).token;
  };
  return {
    app,
    repository,
    lines,
    operatorToken: await tokenFor("B-1001", "4821"),
    supervisorToken: await tokenFor("B-9001", "7390"),
  };
}

const expectedSeededView = {
  scales: [
    {
      scaleId: "precision",
      name: "Precision Scale",
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
      calibrationDueDate: null,
    },
    {
      scaleId: "heavy-duty",
      name: "Heavy-Duty Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1000,
      displayDecimals: 3,
      calibrationDueDate: null,
    },
  ],
  rule: {
    thresholdMg: 3_000_000,
    approachingPercentageBasisPoints: 1000,
    smallScaleId: "precision",
    largeScaleId: "heavy-duty",
  },
  defaultTolerances: [
    { scaleId: "precision", percentageBasisPoints: 50, minimumMg: 200 },
    { scaleId: "heavy-duty", percentageBasisPoints: 50, minimumMg: 5000 },
  ],
};

describe("GET /config", () => {
  it("returns the configuration in milligrams and basis points to an operator", async () => {
    const { app, operatorToken } = await build();

    const response = await request(app)
      .get("/config")
      .set("Authorization", `Bearer ${operatorToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(expectedSeededView);
  });

  it("returns the configuration to a supervisor", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .get("/config")
      .set("Authorization", `Bearer ${supervisorToken}`);

    expect(response.status).toBe(200);
  });

  it("answers 401 without a session", async () => {
    const { app } = await build();

    const response = await request(app).get("/config");

    expect(response.status).toBe(401);
  });

  it("answers 503 CONFIGURATION_UNAVAILABLE when nothing is stored", async () => {
    const { app, operatorToken } = await build({ seed: false });

    const response = await request(app)
      .get("/config")
      .set("Authorization", `Bearer ${operatorToken}`);

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("CONFIGURATION_UNAVAILABLE");
  });
});

describe("PUT /config", () => {
  it("is refused for an operator and changes nothing", async () => {
    const { app, operatorToken, repository } = await build();

    const response = await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${operatorToken}`)
      .send({ approachingPercentageBasisPoints: 2000 });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
    expect(repository.replaceCount).toBe(1);
  });

  it("answers 401 without a session", async () => {
    const { app } = await build();

    const response = await request(app)
      .put("/config")
      .send({ approachingPercentageBasisPoints: 2000 });

    expect(response.status).toBe(401);
  });

  it("lets a supervisor change the threshold with the Precision capacity, and the next read shows it", async () => {
    const { app, supervisorToken, operatorToken } = await build();

    const put = await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${supervisorToken}`)
      .send({
        thresholdMg: 4_000_000,
        scales: [{ scaleId: "precision", capacityMg: 4_000_000 }],
      });
    const get = await request(app)
      .get("/config")
      .set("Authorization", `Bearer ${operatorToken}`);

    expect(put.status).toBe(200);
    expect(put.body.rule.thresholdMg).toBe(4_000_000);
    expect(put.body.scales[0].capacityMg).toBe(4_000_000);
    expect(get.body).toEqual(put.body);
  });

  it("lets a supervisor change a default tolerance and the approaching percentage", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${supervisorToken}`)
      .send({
        approachingPercentageBasisPoints: 2000,
        defaultTolerances: [
          { scaleId: "heavy-duty", percentageBasisPoints: 40, minimumMg: 6000 },
        ],
      });

    expect(response.status).toBe(200);
    expect(response.body.rule.approachingPercentageBasisPoints).toBe(2000);
    expect(response.body.defaultTolerances[1]).toEqual({
      scaleId: "heavy-duty",
      percentageBasisPoints: 40,
      minimumMg: 6000,
    });
  });

  it("logs who changed the configuration", async () => {
    const { app, supervisorToken, lines } = await build();

    await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${supervisorToken}`)
      .send({ approachingPercentageBasisPoints: 2000 });

    expect(lines()).toContainEqual(
      expect.objectContaining({
        msg: "station configuration changed",
        operatorId: "sup-1",
        changes: [
          {
            field: "approachingPercentageBasisPoints",
            from: 1000,
            to: 2000,
          },
        ],
      }),
    );
  });

  it("answers 400 with a clear message for a threshold above the Precision capacity and keeps the old configuration", async () => {
    const { app, supervisorToken, repository } = await build();

    const response = await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${supervisorToken}`)
      .send({ thresholdMg: 4_000_000 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_CONFIGURATION");
    expect(response.body.error.message).toContain("Precision Scale");
    expect(repository.replaceCount).toBe(1);
  });

  it("answers 400 for a negative threshold", async () => {
    const { app, supervisorToken } = await build();

    const response = await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${supervisorToken}`)
      .send({ thresholdMg: -1 });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_SCALE_RULE");
  });

  it.each([
    ["no body", undefined],
    ["a list instead of an object", []],
    ["nothing to change", {}],
    ["an unknown field", { thresholdKg: 3 }],
    ["a threshold that is text", { thresholdMg: "4000000" }],
    ["a threshold that is null", { thresholdMg: null }],
    ["scales that are not a list", { scales: {} }],
    ["too many scales", { scales: Array.from({ length: 11 }, () => ({})) }],
    ["a scale that is not an object", { scales: ["precision"] }],
    ["a scale without an id", { scales: [{ capacityMg: 1000 }] }],
    ["an empty scale id", { scales: [{ scaleId: "" }] }],
    [
      "an unknown field on a scale",
      { scales: [{ scaleId: "precision", color: "red" }] },
    ],
    [
      "a scale name that is not text",
      { scales: [{ scaleId: "precision", name: 7 }] },
    ],
    [
      "a scale name that is far too long",
      { scales: [{ scaleId: "precision", name: "N".repeat(300) }] },
    ],
    [
      "a capacity that is text",
      { scales: [{ scaleId: "precision", capacityMg: "1000" }] },
    ],
    [
      "an unknown field on a default tolerance",
      { defaultTolerances: [{ scaleId: "precision", percent: 1 }] },
    ],
    [
      "a percentage that is text",
      {
        defaultTolerances: [
          { scaleId: "precision", percentageBasisPoints: "5" },
        ],
      },
    ],
  ])("answers 400 VALIDATION_ERROR for %s", async (_name, body) => {
    const { app, supervisorToken, repository } = await build();

    const response = await request(app)
      .put("/config")
      .set("Authorization", `Bearer ${supervisorToken}`)
      .send(body as object | undefined);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(repository.replaceCount).toBe(1);
  });
});

describe("createApp with the configuration routes", () => {
  it("does not expose /config when no configuration service is given", async () => {
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const app = createApp({
      logger,
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/config");

    expect(response.status).toBe(404);
  });

  it("refuses to start with configuration routes but no way to sign in", () => {
    const { logger } = createCapturingLogger();
    const configuration = createConfigurationService({
      repository: new InMemoryConfigurationRepository(),
      logger,
    });

    expect(() =>
      createApp({
        logger,
        exposeStack: false,
        healthCheck: () => Promise.resolve({ status: "ok" }),
        configuration,
      }),
    ).toThrow("the /config routes need the auth service");
  });
});
