import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/logging/logger";
import { createDummyApp } from "../app";
import { createDummyState, type DummyState } from "../state";

function build(state: DummyState = createDummyState()) {
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return { app: createDummyApp({ logger, state }), state };
}

function ticketBody() {
  return {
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
  };
}

describe("a faulted scale", () => {
  it("reports itself as not connected", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });

    const status = await request(app).get("/api/scales/precision/status");

    expect(status.status).toBe(200);
    expect(status.body.isConnected).toBe(false);
  });

  it("appears as not connected in the scale list", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });

    const scales = await request(app).get("/api/scales");

    expect(
      scales.body.scales.every(
        (scale: { isConnected: boolean }) => !scale.isConnected,
      ),
    ).toBe(true);
  });

  it("refuses to hand out a reading", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });

    const response = await request(app).get("/api/scales/precision/weight");

    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("SCALE_UNAVAILABLE");
  });

  it("refuses a tare", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });

    const response = await request(app).post("/api/scales/precision/tare");

    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("SCALE_UNAVAILABLE");
  });

  it("refuses a scenario", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });

    const response = await request(app)
      .post("/api/scales/precision/scenario")
      .send({ scenario: "dispense", targetMg: 1_240_000, toleranceMg: 6_000 });

    expect(response.status).toBe(409);
    expect(response.body.errorCode).toBe("SCALE_NOT_CONNECTED");
  });

  it("comes back when the fault is cleared", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });
    await request(app).delete("/api/simulator/faults/scale");

    const status = await request(app).get("/api/scales/precision/status");
    const weight = await request(app).get("/api/scales/precision/weight");

    expect(status.body.isConnected).toBe(true);
    expect(weight.status).toBe(200);
  });
});

describe("a faulted OrgaTEX", () => {
  it("refuses to list the batches", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    const response = await request(app).get("/api/batches");

    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("ORGTEX_UNAVAILABLE");
  });

  it("refuses to hand out a batch", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    const response = await request(app).get("/api/batches/B-24187");

    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("ORGTEX_UNAVAILABLE");
  });

  it("refuses to hand out a recipe", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    const response = await request(app).get("/api/batches/B-24187/recipe");

    expect(response.status).toBe(503);
  });

  it("refuses a consumption post", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    const response = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send({ components: [] });

    expect(response.status).toBe(503);
  });

  it("refuses a status update", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    const response = await request(app)
      .patch("/api/batches/B-24187/status")
      .send({ status: "WEIGHING" });

    expect(response.status).toBe(503);
  });

  it("records no consumption while it is down", async () => {
    const { app, state } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send({ components: [] });

    expect(state.orgatex.consumptions.find("B-24187")).toBeUndefined();
  });

  it("comes back when the fault is cleared", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });
    await request(app).delete("/api/simulator/faults/orgatex");

    const response = await request(app).get("/api/batches");

    expect(response.status).toBe(200);
    expect(response.body.batches).toHaveLength(4);
  });
});

describe("a faulted scanner", () => {
  it("refuses a scan", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "scanner" });

    const response = await request(app)
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD", code: "B-24187" });

    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("SCANNER_UNAVAILABLE");
  });

  it("refuses to list the events", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "scanner" });

    const response = await request(app).get("/api/scanner/events");

    expect(response.status).toBe(503);
  });

  it("delivers no event while it is down", async () => {
    const { app, state } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "scanner" });

    await request(app)
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD", code: "B-24187" });

    expect(state.devices.scanner.list()).toEqual([]);
  });

  it("comes back when the fault is cleared", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "scanner" });
    await request(app).delete("/api/simulator/faults/scanner");

    const response = await request(app)
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD", code: "B-24187" });

    expect(response.status).toBe(201);
  });
});

describe("a faulted printer", () => {
  it("refuses a ticket", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    const response = await request(app).post("/api/tickets").send(ticketBody());

    expect(response.status).toBe(503);
    expect(response.body.errorCode).toBe("PRINTER_UNAVAILABLE");
  });

  it("refuses to list the printed jobs", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    const response = await request(app).get("/api/tickets");

    expect(response.status).toBe(503);
  });

  it("refuses to hand out a printed job", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    const response = await request(app).get("/api/tickets/PRINT-0001");

    expect(response.status).toBe(503);
  });

  it("prints nothing while it is down", async () => {
    const { app, state } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    await request(app).post("/api/tickets").send(ticketBody());

    expect(state.devices.printer.list()).toEqual([]);
  });

  it("comes back when the fault is cleared", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });
    await request(app).delete("/api/simulator/faults/printer");

    const response = await request(app).post("/api/tickets").send(ticketBody());

    expect(response.status).toBe(201);
  });
});

describe("several faults at once", () => {
  it("keeps the dummies apart", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    const batches = await request(app).get("/api/batches");
    const tickets = await request(app).get("/api/tickets");
    const scales = await request(app).get("/api/scales");

    expect(batches.status).toBe(503);
    expect(tickets.status).toBe(503);
    expect(scales.status).toBe(200);
  });

  it("leaves the cleared dummy working while the other stays down", async () => {
    const { app } = build();
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "printer" });

    await request(app).delete("/api/simulator/faults/orgatex");

    const batches = await request(app).get("/api/batches");
    const tickets = await request(app).get("/api/tickets");

    expect(batches.status).toBe(200);
    expect(tickets.status).toBe(503);
  });
});

describe("the reset", () => {
  it("clears the injected faults", async () => {
    const { app } = build();
    await request(app).post("/api/simulator/faults").send({ target: "scale" });
    await request(app)
      .post("/api/simulator/faults")
      .send({ target: "orgatex" });

    await request(app).post("/admin/reset");

    const faults = await request(app).get("/api/simulator/faults");
    expect(faults.body.faults).toEqual([]);
    const batches = await request(app).get("/api/batches");
    expect(batches.status).toBe(200);
    const status = await request(app).get("/api/scales/precision/status");
    expect(status.body.isConnected).toBe(true);
  });
});
