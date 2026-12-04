import { describe, expect, it } from "vitest";

import {
  startFakeDeviceServer,
  wireOrgatexBatches,
  wireScan,
  wireScaleStatus,
} from "./fake-device-server";

describe("the fake device server", () => {
  it("answers the handler it was given", async () => {
    const server = await startFakeDeviceServer(() => ({
      status: 200,
      body: { events: [] },
    }));

    const answer = await fetch(`${server.baseUrl}/api/scanner/events`);

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ events: [] });
    await server.close();
  });

  it("records the requests it received", async () => {
    const server = await startFakeDeviceServer(() => ({
      status: 200,
      body: {},
    }));

    await fetch(`${server.baseUrl}/api/scanner/events`);
    await fetch(`${server.baseUrl}/api/scales/precision/status`);

    expect(server.requests).toEqual([
      { method: "GET", url: "/api/scanner/events" },
      { method: "GET", url: "/api/scales/precision/status" },
    ]);
    await server.close();
  });

  it("answers with the handler it was given last", async () => {
    const server = await startFakeDeviceServer(() => ({
      status: 200,
      body: {},
    }));

    server.respondWith(() => ({ status: 503, body: { error: "down" } }));
    const answer = await fetch(`${server.baseUrl}/api/scanner/events`);

    expect(answer.status).toBe(503);
    await server.close();
  });

  it("answers with raw text when the handler asks for it", async () => {
    const server = await startFakeDeviceServer(() => ({
      status: 200,
      raw: "not json",
    }));

    const answer = await fetch(`${server.baseUrl}/api/scanner/events`);

    expect(await answer.text()).toBe("not json");
    await server.close();
  });

  it("releases its port when it is closed", async () => {
    const server = await startFakeDeviceServer(() => ({
      status: 200,
      body: {},
    }));

    await server.close();
    await expect(
      fetch(`${server.baseUrl}/api/scanner/events`),
    ).rejects.toThrow();
  });

  describe("the wire formats it serves", () => {
    it("serves a scan in the scanner's format", () => {
      expect(wireScan()).toEqual({
        eventId: "SCAN-00001",
        type: "BATCH_CARD",
        code: "B-24187",
        scannedAt: "2026-12-04T08:00:00.000Z",
      });
    });

    it("lets a test override a field of a scan", () => {
      expect(wireScan({ code: "DYE-0091" }).code).toBe("DYE-0091");
    });

    it("serves a scale's health in the scale's format", () => {
      expect(wireScaleStatus()).toEqual({
        scaleId: "precision",
        isConnected: true,
        calibrationDueDate: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      });
    });

    it("serves the OrgaTEX's batches in the OrgaTEX format", () => {
      expect(wireOrgatexBatches()).toEqual({ batches: [] });
    });
  });
});
