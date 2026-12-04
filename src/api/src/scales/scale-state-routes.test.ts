import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuditService } from "../audit/audit-service";
import { InMemoryAuditRepository } from "../audit/testing/in-memory-audit-repository";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";

import type { ScalePort } from "./scale-port";
import { createScaleService } from "./scale-service";
import type { ScaleReading, ScaleStatus, ScaleSummary } from "./scale-types";
import type { WeightStream } from "./weight-stream";

const SUMMARY: ScaleSummary = {
  scaleId: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
  isConnected: true,
};

function reading(overrides: Partial<ScaleReading> = {}): ScaleReading {
  return {
    scaleId: "precision",
    grossMg: 94_000,
    netMg: 94_000,
    tareMg: 0,
    isStable: true,
    readAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

interface FakeOptions {
  held?: ScaleReading;
  status?: ScaleStatus;
}

/** A stream the test drives by hand: it holds a reading and never polls. */
function stubStream(latest?: ScaleReading): WeightStream {
  return {
    subscribe() {
      return () => undefined;
    },
    latest() {
      return latest;
    },
    stopAll() {
      return undefined;
    },
  };
}

async function build(options: FakeOptions = {}) {
  const port: ScalePort = {
    async listScales() {
      return [SUMMARY];
    },
    async getWeight() {
      return options.held ?? reading();
    },
    async tare() {
      return { reading: reading({ netMg: 0 }), tareMg: 0 };
    },
    async getWeightState() {
      return options.held ?? reading();
    },
    async getScaleStatus(scaleId: string) {
      return (
        options.status ?? {
          scaleId,
          isConnected: true,
          calibrationDueDate: "2027-03-31T00:00:00.000Z",
        }
      );
    },
  };

  const repository = new InMemoryAuditRepository();
  const audit = createAuditService({
    repository,
    clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
  });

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
    clock: new TestClock(new Date("2026-12-04T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });

  const service = createScaleService({
    scale: port,
    stream: stubStream(options.held),
    audit,
    clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
  });

  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    audit,
    scales: service,
  });

  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;

  return { app, audit, authorization: `Bearer ${token}` };
}

describe("the scale status route", () => {
  it("answers with the scale's health", async () => {
    const { app, authorization } = await build({
      held: reading({ isStable: true }),
    });

    const response = await request(app)
      .get("/scales/precision/status")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      scaleId: "precision",
      isConnected: true,
      calibrationDueDate: "2027-03-31T00:00:00.000Z",
      isCalibrationDue: false,
      isAvailable: true,
      isStable: true,
    });
  });

  it("reports a scale that is past its calibration date", async () => {
    const { app, authorization } = await build({
      status: {
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2026-12-01T00:00:00.000Z",
      },
    });

    const response = await request(app)
      .get("/scales/precision/status")
      .set("Authorization", authorization);

    expect(response.body.isCalibrationDue).toBe(true);
  });

  it("answers 401 without a signed-in operator", async () => {
    const { app } = await build();

    const response = await request(app).get("/scales/precision/status");

    expect(response.status).toBe(401);
  });
});

describe("the confirmation gate route", () => {
  it("answers that the weighing may be confirmed", async () => {
    const { app, authorization } = await build({
      held: reading({ isStable: true }),
    });

    const response = await request(app)
      .get("/scales/precision/confirmation-gate")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      scaleId: "precision",
      canConfirm: true,
      reasons: [],
      message: "",
    });
  });

  it("answers that a settling reading may not be confirmed", async () => {
    const { app, authorization } = await build({
      held: reading({ isStable: false }),
    });

    const response = await request(app)
      .get("/scales/precision/confirmation-gate")
      .set("Authorization", authorization);

    expect(response.body.canConfirm).toBe(false);
    expect(response.body.reasons).toEqual(["READING_NOT_STABLE"]);
  });

  it("answers that a scale out of calibration may not be confirmed", async () => {
    const { app, authorization } = await build({
      held: reading({ isStable: true }),
      status: {
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2026-12-01T00:00:00.000Z",
      },
    });

    const response = await request(app)
      .get("/scales/precision/confirmation-gate")
      .set("Authorization", authorization);

    expect(response.body.canConfirm).toBe(false);
    expect(response.body.reasons).toEqual(["SCALE_OUT_OF_CALIBRATION"]);
    expect(response.body.message).toContain("calibration");
  });

  it("writes nothing when the gate is only asked", async () => {
    const { app, authorization, audit } = await build({
      held: reading({ isStable: true }),
      status: {
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2026-12-01T00:00:00.000Z",
      },
    });

    await request(app)
      .get("/scales/precision/confirmation-gate")
      .set("Authorization", authorization);

    expect(await audit.query({ type: "CALIBRATION_BLOCK" })).toHaveLength(0);
  });

  it("answers 401 without a signed-in operator", async () => {
    const { app } = await build();

    const response = await request(app).get(
      "/scales/precision/confirmation-gate",
    );

    expect(response.status).toBe(401);
  });
});

describe("the confirmation attempt route", () => {
  it("refuses a confirmation on a scale that is out of calibration", async () => {
    const { app, authorization } = await build({
      held: reading({ isStable: true }),
      status: {
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2026-12-01T00:00:00.000Z",
      },
    });

    const response = await request(app)
      .post("/scales/precision/confirmation-attempt")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.canConfirm).toBe(false);
    expect(response.body.reasons).toEqual(["SCALE_OUT_OF_CALIBRATION"]);
    expect(response.body.message).toContain("calibration");
  });

  it("writes a calibration block event for the refusal", async () => {
    const { app, authorization, audit } = await build({
      held: reading({ isStable: true }),
      status: {
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2026-12-01T00:00:00.000Z",
      },
    });

    await request(app)
      .post("/scales/precision/confirmation-attempt")
      .set("Authorization", authorization);

    const events = await audit.query({ type: "CALIBRATION_BLOCK" });
    expect(events).toHaveLength(1);
    expect(events[0]?.detail["scaleId"]).toBe("precision");
    expect(events[0]?.detail["reason"]).toBe("SCALE_OUT_OF_CALIBRATION");
  });

  it("lets a weighing through when the scale is in order", async () => {
    const { app, authorization, audit } = await build({
      held: reading({ isStable: true }),
    });

    const response = await request(app)
      .post("/scales/precision/confirmation-attempt")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.canConfirm).toBe(true);
    expect(await audit.query({ type: "CALIBRATION_BLOCK" })).toHaveLength(0);
  });

  it("refuses a confirmation on a settling reading", async () => {
    const { app, authorization } = await build({
      held: reading({ isStable: false }),
    });

    const response = await request(app)
      .post("/scales/precision/confirmation-attempt")
      .set("Authorization", authorization);

    expect(response.body.canConfirm).toBe(false);
    expect(response.body.reasons).toEqual(["READING_NOT_STABLE"]);
  });

  it("answers 401 without a signed-in operator", async () => {
    const { app } = await build();

    const response = await request(app).post(
      "/scales/precision/confirmation-attempt",
    );

    expect(response.status).toBe(401);
  });
});
