import { AppError } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createScaleClient } from "./scale-client";
import {
  startFakeScaleServer,
  wireReading,
  type FakeScaleServer,
} from "./testing/fake-scale-server";

describe("the scale adapter's widening", () => {
  let server: FakeScaleServer;

  beforeEach(async () => {
    server = await startFakeScaleServer(() => ({ status: 200, body: {} }));
  });

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  function client() {
    return createScaleClient({ baseUrl: server.baseUrl });
  }

  async function expectAppError(promise: Promise<unknown>): Promise<AppError> {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      return error as AppError;
    }
    throw new Error("expected the call to throw");
  }

  describe("reading the weight state", () => {
    it("asks the device for the scale it was given", async () => {
      server.respondWith(() => ({ status: 200, body: wireReading() }));

      await client().getWeightState("heavy-duty");

      expect(server.requests).toEqual([
        { method: "GET", url: "/api/scales/heavy-duty/weight" },
      ]);
    });

    it("translates the reading into the station's own terms", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ grossMg: 94_100, netMg: 94_000, tareMg: 100 }),
      }));

      const reading = await client().getWeightState("precision");

      expect(reading).toEqual({
        scaleId: "precision",
        grossMg: 94_100,
        netMg: 94_000,
        tareMg: 100,
        isStable: true,
        readAt: "2026-12-04T08:00:00.000Z",
      });
    });

    it("treats a reading with no stable flag as not stable", async () => {
      // The edge case the story names. The device is there and answering; it simply does not say
      // the weight has settled. The honest answer is "still settling", not an unusable response.
      const incomplete = wireReading();
      delete (incomplete as Record<string, unknown>)["isStable"];
      server.respondWith(() => ({ status: 200, body: incomplete }));

      const reading = await client().getWeightState("precision");

      expect(reading.isStable).toBe(false);
      expect(reading.netMg).toBe(94_000);
    });

    it("still refuses a stable flag that is not a boolean", async () => {
      // A device that answered "yes" has not said whether the weight has settled. The station does
      // not guess, and an answer it cannot read is not an answer.
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ isStable: "yes" }),
      }));

      const error = await expectAppError(client().getWeightState("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("isStable");
    });

    it("still refuses a reading that is not a whole number of milligrams", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ netMg: 94_000.5 }),
      }));

      const error = await expectAppError(client().getWeightState("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("still refuses an answer that is not the shape of a reading", async () => {
      server.respondWith(() => ({ status: 200, raw: '"a string"' }));

      const error = await expectAppError(client().getWeightState("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("leaves the strict read alone", async () => {
      // The strict read still refuses a reading with no stable flag: bolt 013's contract keeps its
      // meaning, and the two reads are two different contracts with two different callers.
      const incomplete = wireReading();
      delete (incomplete as Record<string, unknown>)["isStable"];
      server.respondWith(() => ({ status: 200, body: incomplete }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("isStable");
    });
  });

  describe("reading the scale's status", () => {
    it("asks the device for the status of the scale it was given", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: "2027-03-31T00:00:00.000Z",
          isCalibrationDue: false,
        },
      }));

      await client().getScaleStatus("precision");

      expect(server.requests).toEqual([
        { method: "GET", url: "/api/scales/precision/status" },
      ]);
    });

    it("translates the status into the station's own terms", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: "2027-03-31T00:00:00.000Z",
          isCalibrationDue: false,
        },
      }));

      const status = await client().getScaleStatus("precision");

      expect(status).toEqual({
        scaleId: "precision",
        isConnected: true,
        // The due date is read once and answered under both of the names the station uses for it,
        // so neither caller can drift from the other.
        calibrationDueDate: "2027-03-31T00:00:00.000Z",
        calibrationDueAt: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      });
    });

    it("accepts a device that names no calibration due date", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: null,
          isCalibrationDue: false,
        },
      }));

      const status = await client().getScaleStatus("precision");

      expect(status.calibrationDueDate).toBeNull();
    });

    it("refuses a status that names another scale than the one asked", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scaleId: "heavy-duty",
          isConnected: true,
          calibrationDueDate: null,
          isCalibrationDue: false,
        },
      }));

      const error = await expectAppError(client().getScaleStatus("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("heavy-duty");
    });

    it("refuses a status that is not an object", async () => {
      server.respondWith(() => ({ status: 200, raw: '"a string"' }));

      const error = await expectAppError(client().getScaleStatus("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("refuses a status with no connection flag", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scaleId: "precision",
          calibrationDueDate: null,
          isCalibrationDue: false,
        },
      }));

      const error = await expectAppError(client().getScaleStatus("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("isConnected");
    });

    it("refuses a calibration due date that is neither text nor nothing", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scaleId: "precision",
          isConnected: true,
          calibrationDueDate: 20270331,
          isCalibrationDue: false,
        },
      }));

      const error = await expectAppError(client().getScaleStatus("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("calibrationDueDate");
    });
  });

  describe("when the device says it is unavailable", () => {
    it("raises an unavailable error when the device answers with a 503", async () => {
      // This is what the dummy's fault injection produces: the scale answers 503 because it is
      // disconnected. The station's fail-safe rule needs to tell that apart from a broken answer.
      server.respondWith(() => ({ status: 503, body: { error: "gone" } }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_UNAVAILABLE");
      expect(error.status).toBe(503);
    });

    it("raises an unavailable error when the weight state is asked of a 503 device", async () => {
      server.respondWith(() => ({ status: 503, body: { error: "gone" } }));

      const error = await expectAppError(client().getWeightState("precision"));

      expect(error.code).toBe("SCALE_UNAVAILABLE");
    });

    it("still raises an invalid-response error when the device answers with a 500", async () => {
      server.respondWith(() => ({ status: 500, body: { error: "boom" } }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.status).toBe(502);
    });
  });
});
