import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/logging/logger";
import { createDummyApp } from "../app";
import { createDummyState } from "../state";

function build() {
  const state = createDummyState({
    now: () => new Date("2026-12-01T08:00:00.000Z"),
  });
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return createDummyApp({ logger, state });
}

describe("POST /api/scanner/scan", () => {
  it.each([
    ["BATCH_CARD", "B-24187"],
    ["DYESTUFF_BARCODE", "DYE-1180"],
    ["OPERATOR_BADGE", "OP-12"],
    ["CONTAINER_TAG", "C-0042"],
  ])("delivers an event for a %s scan", async (type, code) => {
    const response = await request(build())
      .post("/api/scanner/scan")
      .send({ type, code });

    expect(response.status).toBe(201);
    expect(response.body.type).toBe(type);
    expect(response.body.code).toBe(code);
    expect(response.body.eventId).toBe("SCAN-00001");
    expect(response.body.scannedAt).toBe("2026-12-01T08:00:00.000Z");
  });

  it("delivers an event for an unknown code", async () => {
    const app = build();

    const response = await request(app)
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD", code: "B-00000" });

    expect(response.status).toBe(201);
    expect(response.body.code).toBe("B-00000");

    const events = await request(app).get("/api/scanner/events");
    expect(events.body.events).toHaveLength(1);
    expect(events.body.events[0].code).toBe("B-00000");
  });

  it("refuses an unknown scan type with 400", async () => {
    const response = await request(build())
      .post("/api/scanner/scan")
      .send({ type: "LOT_TAG", code: "X-1" });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCAN_TYPE");
  });

  it("refuses a scan without a code with 400", async () => {
    const response = await request(build())
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD" });

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCAN_CODE");
  });

  it("refuses a request without a body with 400", async () => {
    const response = await request(build()).post("/api/scanner/scan");

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_SCAN");
  });

  it("delivers nothing when the trigger is refused", async () => {
    const app = build();
    await request(app)
      .post("/api/scanner/scan")
      .send({ type: "LOT_TAG", code: "X-1" });

    const events = await request(app).get("/api/scanner/events");

    expect(events.body.events).toEqual([]);
  });
});

describe("GET /api/scanner/events", () => {
  it("returns the delivered events in the order they arrived", async () => {
    const app = build();
    await request(app)
      .post("/api/scanner/scan")
      .send({ type: "BATCH_CARD", code: "B-24187" });
    await request(app)
      .post("/api/scanner/scan")
      .send({ type: "DYESTUFF_BARCODE", code: "DYE-1180" });

    const response = await request(app).get("/api/scanner/events");

    expect(response.status).toBe(200);
    expect(response.body.events).toHaveLength(2);
    expect(
      response.body.events.map((event: { code: string }) => event.code),
    ).toEqual(["B-24187", "DYE-1180"]);
  });

  it("returns an empty list when nothing was scanned", async () => {
    const response = await request(build()).get("/api/scanner/events");

    expect(response.status).toBe(200);
    expect(response.body.events).toEqual([]);
  });
});
