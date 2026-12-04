import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/logging/logger";
import { createDummyApp } from "../app";
import { createDummyState } from "../state";
import type { ScenarioTimer } from "./scale-store";

const TARGET_MG = 1_240_000;
const TOLERANCE_MG = 6_000;

/** A timer the test drives by hand, so the curve never depends on real time. */
function createManualTimer() {
  let tick: (() => void) | undefined;
  let isRunning = false;
  return {
    timer: {
      start(callback: () => void) {
        tick = callback;
        isRunning = true;
      },
      stop() {
        tick = undefined;
        isRunning = false;
      },
    } satisfies ScenarioTimer,
    get isRunning() {
      return isRunning;
    },
    tick(times = 1) {
      for (let index = 0; index < times; index += 1) {
        tick?.();
      }
    },
  };
}

function build() {
  const manual = createManualTimer();
  const state = createDummyState({
    now: () => new Date("2026-12-01T08:00:00.000Z"),
    scaleTimer: manual.timer,
  });
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return { app: createDummyApp({ logger, state }), manual, state };
}

describe("GET /api/scales", () => {
  it("lists the Precision Scale and the Heavy-Duty Scale", async () => {
    const { app } = build();

    const response = await request(app).get("/api/scales");

    expect(response.status).toBe(200);
    expect(response.body.scales).toHaveLength(2);
    expect(response.body.scales[0]).toEqual({
      scaleId: "precision",
      name: "Precision Scale",
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
      isConnected: true,
    });
    expect(response.body.scales[1]).toEqual({
      scaleId: "heavy-duty",
      name: "Heavy-Duty Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1_000,
      displayDecimals: 3,
      isConnected: true,
    });
  });
});

describe("GET /api/scales/:scaleId/weight", () => {
  it("reads zero on an empty scale and says it is stable", async () => {
    const { app } = build();

    const response = await request(app).get("/api/scales/precision/weight");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      grossMg: 0,
      netMg: 0,
      tareMg: 0,
      isStable: true,
      readAt: "2026-12-01T08:00:00.000Z",
    });
  });

  it("answers an unknown scale with 404 in the dummy's own error format", async () => {
    const { app } = build();

    const response = await request(app).get("/api/scales/no-such-scale/weight");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      httpStatus: 404,
      errorCode: "SCALE_NOT_FOUND",
      errorMessage: "Scale no-such-scale does not exist",
    });
  });
});

describe("GET /api/scales/:scaleId/status", () => {
  it("returns the connected state and the calibration due date", async () => {
    const { app } = build();

    const response = await request(app).get("/api/scales/precision/status");

    expect(response.status).toBe(200);
    expect(response.body.scaleId).toBe("precision");
    expect(response.body.isConnected).toBe(true);
    expect(response.body.calibrationDueDate).not.toBeNull();
    expect(
      Number.isNaN(Date.parse(response.body.calibrationDueDate ?? "")),
    ).toBe(false);
  });

  it("answers an unknown scale with 404", async () => {
    const { app } = build();

    const response = await request(app).get("/api/scales/no-such-scale/status");

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("SCALE_NOT_FOUND");
  });
});

describe("POST /api/scales/:scaleId/tare", () => {
  it("makes the next net reading zero", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });
    manual.tick(20);

    const tare = await request(app).post("/api/scales/precision/tare");

    expect(tare.status).toBe(200);
    expect(tare.body.netMg).toBe(0);
    expect(tare.body.grossMg).toBeGreaterThan(0);

    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.netMg).toBe(0);
  });

  it("answers an unknown scale with 404", async () => {
    const { app } = build();

    const response = await request(app).post("/api/scales/no-such-scale/tare");

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("SCALE_NOT_FOUND");
  });
});

describe("POST /api/scales/:scaleId/scenario", () => {
  it("accepts a dispense and starts the weight moving", async () => {
    const { app, manual } = build();

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({
        scenario: "dispense",
        targetMg: TARGET_MG,
        toleranceMg: TOLERANCE_MG,
      });

    expect(response.status).toBe(202);
    expect(response.body.scenario).toBe("dispense");
    expect(response.body.scaleId).toBe("precision");
    expect(response.body.reading.isStable).toBe(false);

    manual.tick(5);
    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.grossMg).toBeGreaterThan(0);
    expect(reading.body.isStable).toBe(false);
  });

  it("lands a dispense inside the acceptable range and then settles", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    manual.tick(500);

    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.isStable).toBe(true);
    expect(reading.body.grossMg).toBeGreaterThanOrEqual(
      TARGET_MG - TOLERANCE_MG,
    );
    expect(reading.body.grossMg).toBeLessThanOrEqual(TARGET_MG + TOLERANCE_MG);
  });

  it("keeps a stall below the acceptable range", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "stall",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    manual.tick(500);

    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.isStable).toBe(true);
    expect(reading.body.grossMg).toBeLessThan(TARGET_MG - TOLERANCE_MG);
  });

  it("enters the range and then exceeds it with an overshoot", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "overshoot",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    // Sampled over the whole run: the curve is monotonic, so the samples in order tell the story.
    const readings: number[] = [];
    for (let index = 0; index < 60; index += 1) {
      manual.tick(5);
      const reading = await request(app).get("/api/scales/precision/weight");
      readings.push(reading.body.grossMg);
    }

    const isInsideRange = readings.some(
      (weight) =>
        weight >= TARGET_MG - TOLERANCE_MG &&
        weight <= TARGET_MG + TOLERANCE_MG,
    );
    const isAboveRange = readings.some(
      (weight) => weight > TARGET_MG + TOLERANCE_MG,
    );

    expect(isInsideRange).toBe(true);
    expect(isAboveRange).toBe(true);
  });

  it("lands an enter-range scenario on the target", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "enter-range",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    manual.tick(500);

    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.grossMg).toBe(TARGET_MG);
    expect(reading.body.isStable).toBe(true);
  });

  it("leaves the weight at zero after a reset", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });
    manual.tick(20);

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({ scenario: "reset" });

    expect(response.status).toBe(202);
    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.grossMg).toBe(0);
    expect(reading.body.isStable).toBe(true);
  });

  it("rises quickly and then eases as it nears the target", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    const weights: number[] = [];
    for (let index = 0; index < 60; index += 1) {
      manual.tick(1);
      const reading = await request(app).get("/api/scales/precision/weight");
      weights.push(reading.body.grossMg);
    }

    const steps = weights.map((weight, index) => {
      const previous = weights[index - 1] ?? 0;
      return index === 0 ? weight : weight - previous;
    });
    const earlyAverage =
      steps.slice(0, 10).reduce((sum, value) => sum + value, 0) / 10;
    const lateAverage =
      steps.slice(50).reduce((sum, value) => sum + value, 0) / 10;

    expect(earlyAverage).toBeGreaterThan(lateAverage);
  });

  it("refuses a scenario on a disconnected scale", async () => {
    const { app, state } = build();
    state.scales.setConnected("precision", false);

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({
        scenario: "dispense",
        targetMg: TARGET_MG,
        toleranceMg: TOLERANCE_MG,
      });

    expect(response.status).toBe(409);
    expect(response.body.errorCode).toBe("SCALE_NOT_CONNECTED");
    expect(response.body.httpStatus).toBe(409);
  });

  it("refuses an unknown scenario with 400", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({
        scenario: "explode",
        targetMg: TARGET_MG,
        toleranceMg: TOLERANCE_MG,
      });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCENARIO");
  });

  it("refuses a target of zero with 400", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({ scenario: "dispense", targetMg: 0, toleranceMg: TOLERANCE_MG });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCENARIO");
  });

  it("refuses a negative tolerance with 400", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({ scenario: "dispense", targetMg: TARGET_MG, toleranceMg: -1 });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCENARIO");
  });

  it("refuses a fractional target with 400", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({
        scenario: "dispense",
        targetMg: 1240.5,
        toleranceMg: TOLERANCE_MG,
      });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCENARIO");
  });

  it("refuses a request without a body with 400", async () => {
    const { app } = build();

    const response = await request(app).post("/api/scales/precision/scenario");

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCENARIO");
  });

  it("answers an unknown scale with 404", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/scales/no-such-scale/scenario")
      .send({
        scenario: "dispense",
        targetMg: TARGET_MG,
        toleranceMg: TOLERANCE_MG,
      });

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("SCALE_NOT_FOUND");
  });
});

describe("the scale readings", () => {
  it("respects each scale's own resolution", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });
    await request(app).post("/api/scales/heavy-duty/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    manual.tick(7);

    const precision = await request(app).get("/api/scales/precision/weight");
    const heavyDuty = await request(app).get("/api/scales/heavy-duty/weight");

    expect(precision.body.grossMg % 100).toBe(0);
    expect(heavyDuty.body.grossMg % 1_000).toBe(0);
  });

  it("offers ten readings a second without waiting", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });
    manual.tick(10);

    // A warm-up reading, so the first call's setup is not counted as the reading's cost.
    await request(app).get("/api/scales/precision/weight");

    const readings = [];
    const durationsMs: number[] = [];
    for (let index = 0; index < 10; index += 1) {
      const startedAt = performance.now();
      const response = await request(app).get("/api/scales/precision/weight");
      durationsMs.push(performance.now() - startedAt);
      readings.push(response.body);
    }

    expect(readings).toHaveLength(10);
    for (const reading of readings) {
      expect(reading.grossMg % 100).toBe(0);
      expect(typeof reading.isStable).toBe("boolean");
    }
    // Ten readings a second means every reading is available within a tenth of a second. The budget is
    // generous because the criterion is about the reading never blocking behind the simulator, not
    // about a benchmark.
    const averageMs =
      durationsMs.reduce((sum, value) => sum + value, 0) / durationsMs.length;
    expect(averageMs).toBeLessThan(50);
  });

  it("keeps the reading available while the scenario is moving", async () => {
    const { app, manual } = build();
    await request(app).post("/api/scales/precision/scenario").send({
      scenario: "dispense",
      targetMg: TARGET_MG,
      toleranceMg: TOLERANCE_MG,
    });

    manual.tick(1);
    const during = await request(app).get("/api/scales/precision/weight");

    expect(during.status).toBe(200);
    expect(during.body.isStable).toBe(false);
  });
});
