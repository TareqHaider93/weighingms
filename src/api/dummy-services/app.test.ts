import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../src/logging/logger";
import { createDummyApp } from "./app";
import { createDummyState, type DummyState } from "./state";

function build(state: DummyState = createDummyState()) {
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return { app: createDummyApp({ logger, state }), state };
}

describe("createDummyApp", () => {
  it("GET /health answers 200 and ok", async () => {
    const { app } = build();

    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok",
      service: "dummy-services",
    });
  });

  it("answers with a request id header", async () => {
    const { app } = build();

    const generated = await request(app).get("/health");
    const supplied = await request(app)
      .get("/health")
      .set("x-request-id", "req-42");

    expect(generated.headers["x-request-id"]).toEqual(expect.any(String));
    expect(supplied.headers["x-request-id"]).toBe("req-42");
  });

  it("POST /admin/reset returns all state to the seed", async () => {
    const { app } = build();
    await request(app)
      .patch("/api/batches/B-24187/status")
      .send({ status: "WEIGHING" });
    await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send({ components: [] });
    await request(app)
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD", code: "B-24187" });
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

    const reset = await request(app).post("/admin/reset");

    expect(reset.status).toBe(200);
    expect(reset.body).toEqual({ status: "reset" });
    const batch = await request(app).get("/api/batches/B-24187");
    expect(batch.body.status).toBe("RELEASED");
    const events = await request(app).get("/api/scanner/events");
    expect(events.body.events).toEqual([]);
    const jobs = await request(app).get("/api/tickets");
    expect(jobs.body.jobs).toEqual([]);
    const weight = await request(app).get("/api/scales/precision/weight");
    expect(weight.body.grossMg).toBe(0);
    expect(weight.body.tareMg).toBe(0);
  });

  it("serves the simulator control page at its own URL", async () => {
    const { app } = build();

    const response = await request(app).get("/simulator/");

    expect(response.status).toBe(200);
    expect(response.text).toContain("Simulator panel");
  });

  it("serves the control page's script and stylesheet", async () => {
    const { app } = build();

    const script = await request(app).get("/simulator/panel.js");
    const stylesheet = await request(app).get("/simulator/panel.css");

    expect(script.status).toBe(200);
    expect(script.text).toContain("/api/simulator");
    expect(stylesheet.status).toBe(200);
  });

  it("answers an unknown route with 404 in the dummy's own error format", async () => {
    const { app } = build();

    const response = await request(app).get("/nope");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      httpStatus: 404,
      errorCode: "ROUTE_NOT_FOUND",
      errorMessage: "No route for GET /nope",
    });
  });

  it("answers malformed JSON with 400", async () => {
    const { app } = build();

    const response = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .set("Content-Type", "application/json")
      .send("{not json");

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_JSON");
  });

  it("hides the details of an unexpected failure behind a 500", async () => {
    const real = createDummyState();
    const { app } = build({
      orgatex: real.orgatex,
      scales: real.scales,
      devices: real.devices,
      faults: real.faults,
      reset: () => {
        throw new Error("secret internal detail");
      },
    });

    const response = await request(app).post("/admin/reset");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      httpStatus: 500,
      errorCode: "INTERNAL_ERROR",
      errorMessage: "An unexpected error occurred",
    });
  });
});
