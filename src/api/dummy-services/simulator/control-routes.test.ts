import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/logging/logger";
import { createDummyApp } from "../app";
import { createDummyState, type DummyState } from "../state";

const NOW = new Date("2026-12-04T10:00:00.000Z");

/** A timer the test drives by hand, so the scenario curve never depends on real time. */
function createManualTimer() {
  let tick: (() => void) | undefined;
  return {
    start(callback: () => void) {
      tick = callback;
    },
    stop() {
      tick = undefined;
    },
    tick(times = 1) {
      for (let index = 0; index < times; index += 1) {
        tick?.();
      }
    },
  };
}

function build(state: DummyState = createDummyState({ now: () => NOW })) {
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return { app: createDummyApp({ logger, state }), state };
}

describe("the simulator control API", () => {
  it("reports the state the panel draws", async () => {
    const { app } = build();

    const response = await request(app).get("/api/simulator/state");

    expect(response.status).toBe(200);
    expect(response.body.faults).toEqual([]);
    expect(response.body.scales).toHaveLength(2);
    expect(response.body.lastPrintJob).toBeNull();
    expect(response.body.scales[0]).toMatchObject({
      scaleId: "precision",
      isConnected: true,
      isCalibrationDue: false,
    });
  });

  it("starts the scenario the panel asked for", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/scale/precision/scenario")
      .send({ scenario: "dispense", targetMg: 1_240_000, toleranceMg: 6_000 });

    expect(response.status).toBe(202);
    expect(response.body.scenario).toBe("dispense");
    expect(response.body.targetMg).toBe(1_240_000);
    expect(response.body.toleranceMg).toBe(6_000);
  });

  it("moves the scale along the scenario it was given", async () => {
    const timer = createManualTimer();
    const state = createDummyState({ now: () => NOW, scaleTimer: timer });
    const { app } = build(state);

    await request(app)
      .post("/api/simulator/scale/precision/scenario")
      .send({ scenario: "overshoot", targetMg: 1_240_000, toleranceMg: 6_000 });
    timer.tick(3);

    const reading = await request(app).get("/api/scales/precision/weight");
    expect(reading.body.grossMg).toBeGreaterThan(0);
  });

  it("settles an overshoot past the target, the way the scenario says", async () => {
    const timer = createManualTimer();
    const state = createDummyState({ now: () => NOW, scaleTimer: timer });
    const { app } = build(state);

    await request(app)
      .post("/api/simulator/scale/precision/scenario")
      .send({ scenario: "overshoot", targetMg: 1_240_000, toleranceMg: 6_000 });
    timer.tick(500);

    const reading = await request(app).get("/api/scales/precision/weight");
    // The overshoot lands at the target plus 4.8 tolerances.
    expect(reading.body.grossMg).toBe(1_240_000 + 4.8 * 6_000);
    expect(reading.body.isStable).toBe(true);
  });

  it("refuses a scenario the dummy does not know", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/scale/precision/scenario")
      .send({ scenario: "pour", targetMg: 1_240_000, toleranceMg: 6_000 });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCENARIO");
  });

  it("refuses a scenario on a scale that does not exist", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/scale/kitchen/scenario")
      .send({ scenario: "dispense", targetMg: 1_240_000, toleranceMg: 6_000 });

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("SCALE_NOT_FOUND");
  });

  it("puts the scale back to zero on reset", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/scale/precision/scenario")
      .send({ scenario: "dispense", targetMg: 1_240_000, toleranceMg: 6_000 });

    const response = await request(app).post(
      "/api/simulator/scale/precision/reset",
    );

    expect(response.status).toBe(200);
    expect(response.body.reading.grossMg).toBe(0);
    expect(response.body.reading.tareMg).toBe(0);
  });

  it("makes the scale report out of calibration once its date is in the past", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/scale/precision/calibration")
      .send({ calibrationDueDate: "2026-12-01" });

    expect(response.status).toBe(200);
    expect(response.body.calibrationDueDate).toBe("2026-12-01");
    expect(response.body.isCalibrationDue).toBe(true);
  });

  it("leaves the other scale in calibration", async () => {
    const { app } = build();

    await request(app)
      .post("/api/simulator/scale/precision/calibration")
      .send({ calibrationDueDate: "2026-12-01" });

    const other = await request(app).get("/api/scales/heavy-duty/status");
    expect(other.body.isCalibrationDue).toBe(false);
  });

  it("refuses a calibration date that is not a plain date", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/scale/precision/calibration")
      .send({ calibrationDueDate: "2026-12-01T10:00:00.000Z" });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_CALIBRATION");
  });

  it("injects a fault on a target", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      target: "orgatex",
      kind: "DEVICE_UNAVAILABLE",
      message: "The OrgaTEX is unavailable",
    });
  });

  it("lists the active faults", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "scanner" });

    const response = await request(app).get("/api/simulator/faults");

    expect(response.status).toBe(200);
    expect(response.body.faults).toHaveLength(1);
    expect(response.body.faults[0].target).toBe("scanner");
  });

  it("refuses a fault on a target it does not know", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/simulator/faults")
      .send({ target: "label-printer" });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_FAULT");
  });

  it("clears the fault on a target", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    const response = await request(app).delete("/api/simulator/faults/printer");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ target: "printer", isAvailable: true });
    const faults = await request(app).get("/api/simulator/faults");
    expect(faults.body.faults).toEqual([]);
  });

  it("clears a target that has no fault without complaining", async () => {
    const { app } = build();

    const response = await request(app).delete("/api/simulator/faults/printer");

    expect(response.status).toBe(200);
  });

  it("refuses to clear a target it does not know", async () => {
    const { app } = build();

    const response = await request(app).delete("/api/simulator/faults/coffee");

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_FAULT");
  });

  it("keeps the faults of two targets apart", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    await request(app).delete("/api/simulator/faults/orgatex");

    const faults = await request(app).get("/api/simulator/faults");
    expect(faults.body.faults).toHaveLength(1);
    expect(faults.body.faults[0].target).toBe("printer");
  });

  it("shows the last printed ticket in the panel state", async () => {
    const { app } = build();
    await request(app)
      .post("/api/tickets")
      .send({
        batchId: "B-24187",
        orderNumber: "SO-9931",
        machine: "JET-04",
        shade: "Teal 4C",
        date: "2026-08-04 07:48",
        operator: "R. Karim",
        statusLine: "ALL WITHIN TOLERANCE",
        components: [
          {
            name: "Blue RSPL",
            target: { value: "1240.0", unit: "g" },
            actual: { value: "1241.5", unit: "g" },
          },
        ],
      });

    const response = await request(app).get("/api/simulator/state");

    expect(response.body.lastPrintJob).not.toBeNull();
    expect(response.body.lastPrintJob.batchId).toBe("B-24187");
  });
});
