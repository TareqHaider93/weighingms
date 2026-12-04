import { AppError } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createScaleClient } from "./scale-client";
import {
  startFakeScaleServer,
  wireReading,
  wireScale,
  type FakeScaleServer,
} from "./testing/fake-scale-server";

describe("the scale adapter", () => {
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

  describe("listing the scales", () => {
    it("translates every scale into the station's own terms", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          scales: [
            wireScale({ scaleId: "precision", name: "Precision Scale" }),
            wireScale({
              scaleId: "heavy-duty",
              name: "Heavy-Duty Scale",
              resolutionMg: 1_000,
              displayDecimals: 3,
            }),
          ],
        },
      }));

      const scales = await client().listScales();

      expect(scales).toEqual([
        {
          scaleId: "precision",
          name: "Precision Scale",
          capacityMg: 3_000_000,
          resolutionMg: 100,
          displayDecimals: 4,
          isConnected: true,
        },
        {
          scaleId: "heavy-duty",
          name: "Heavy-Duty Scale",
          capacityMg: 3_000_000,
          resolutionMg: 1_000,
          displayDecimals: 3,
          isConnected: true,
        },
      ]);
    });

    it("returns an empty list when the device knows no scales", async () => {
      server.respondWith(() => ({ status: 200, body: { scales: [] } }));

      expect(await client().listScales()).toEqual([]);
    });

    it("rejects an answer whose scales are not an array", async () => {
      server.respondWith(() => ({ status: 200, body: { scales: "none" } }));

      const error = await expectAppError(client().listScales());

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.status).toBe(502);
    });

    it("rejects an answer that is not an object", async () => {
      server.respondWith(() => ({ status: 200, raw: '"a string"' }));

      const error = await expectAppError(client().listScales());

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("object");
    });

    it("rejects a scale that is not an object", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { scales: ["a string"] },
      }));

      const error = await expectAppError(client().listScales());

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("object");
    });

    it("rejects a scale that is missing a field", async () => {
      const incomplete = wireScale();
      delete (incomplete as Record<string, unknown>)["resolutionMg"];
      server.respondWith(() => ({
        status: 200,
        body: { scales: [incomplete] },
      }));

      const error = await expectAppError(client().listScales());

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("resolutionMg");
    });

    it("passes on no scale when one of them is bad", async () => {
      const incomplete = wireScale();
      delete (incomplete as Record<string, unknown>)["name"];
      server.respondWith(() => ({
        status: 200,
        body: {
          scales: [wireScale(), incomplete],
        },
      }));

      const error = await expectAppError(client().listScales());

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });
  });

  describe("reading a weight", () => {
    it("translates the reading into whole milligrams", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({
          grossMg: 94_100,
          netMg: 94_000,
          tareMg: 100,
          isStable: true,
        }),
      }));

      const reading = await client().getWeight("precision");

      expect(reading).toEqual({
        scaleId: "precision",
        grossMg: 94_100,
        netMg: 94_000,
        tareMg: 100,
        isStable: true,
        readAt: "2026-12-04T08:00:00.000Z",
      });
    });

    it("asks the device for the scale it was given", async () => {
      server.respondWith(() => ({ status: 200, body: wireReading() }));

      await client().getWeight("heavy-duty");

      expect(server.requests).toEqual([
        { method: "GET", url: "/api/scales/heavy-duty/weight" },
      ]);
    });

    it("rejects a weight that is not a whole number of milligrams", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ netMg: 94_000.5 }),
      }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("milligrams");
    });

    it("rejects a negative gross weight", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ grossMg: -1 }),
      }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("accepts a negative net weight, because a tare can exceed what is on the scale", async () => {
      // After a tare of 94 000 mg, a scale that holds 81 300 mg weighs -12 700 mg. That is a real
      // reading, and refusing it would blind the station exactly when the operator removes material.
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ grossMg: 81_300, netMg: -12_700, tareMg: 94_000 }),
      }));

      const reading = await client().getWeight("precision");

      expect(reading.netMg).toBe(-12_700);
    });

    it("rejects a negative tare", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ tareMg: -1 }),
      }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("rejects a reading with no stable flag", async () => {
      const incomplete = wireReading();
      delete (incomplete as Record<string, unknown>)["isStable"];
      server.respondWith(() => ({ status: 200, body: incomplete }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("isStable");
    });

    it("rejects a reading with no timestamp", async () => {
      const incomplete = wireReading();
      delete (incomplete as Record<string, unknown>)["readAt"];
      server.respondWith(() => ({ status: 200, body: incomplete }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("readAt");
    });

    it("rejects an answer that is not an object", async () => {
      server.respondWith(() => ({ status: 200, raw: '"a string"' }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("rejects an answer that is not JSON", async () => {
      server.respondWith(() => ({ status: 200, raw: "not json at all" }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });

    it("takes the scale from the request when the device does not name it", async () => {
      // The device's own reading carries no scale id: the request's path is what names the scale.
      server.respondWith(() => ({ status: 200, body: wireReading() }));

      const reading = await client().getWeight("heavy-duty");

      expect(reading.scaleId).toBe("heavy-duty");
    });

    it("accepts a device that names the scale in the body as well", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ scaleId: "precision" }),
      }));

      const reading = await client().getWeight("precision");

      expect(reading.scaleId).toBe("precision");
    });

    it("refuses a device that answers about another scale than the one asked", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ scaleId: "heavy-duty" }),
      }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("heavy-duty");
    });
  });

  describe("taring the scale", () => {
    it("asks the device to tare the scale it was given", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ netMg: 0, tareMg: 94_000 }),
      }));

      const result = await client().tare("precision");

      expect(server.requests).toEqual([
        { method: "POST", url: "/api/scales/precision/tare" },
      ]);
      expect(result.tareMg).toBe(94_000);
      expect(result.reading.netMg).toBe(0);
    });

    it("refuses an answer whose reading cannot be used", async () => {
      server.respondWith(() => ({
        status: 200,
        body: wireReading({ netMg: "zero" }),
      }));

      const error = await expectAppError(client().tare("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });
  });

  describe("when the scale misbehaves", () => {
    it("raises an unavailable error when the scale cannot be reached", async () => {
      await server.close();
      const unreachable = createScaleClient({
        baseUrl: server.baseUrl,
        timeoutMs: 1_000,
      });

      const error = await expectAppError(unreachable.getWeight("precision"));

      expect(error.code).toBe("SCALE_UNAVAILABLE");
      expect(error.status).toBe(503);
    });

    it("raises an invalid-response error when the scale answers with an error status", async () => {
      server.respondWith(() => ({ status: 500, body: { error: "boom" } }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
      expect(error.status).toBe(502);
    });

    it("raises an invalid-response error when the answer is truncated", async () => {
      server.respondWith(() => ({ status: 200, raw: '{"netMg":' }));

      const error = await expectAppError(client().getWeight("precision"));

      expect(error.code).toBe("SCALE_RESPONSE_INVALID");
    });
  });

  it("removes a trailing slash from the base URL", async () => {
    server.respondWith(() => ({ status: 200, body: wireReading() }));
    const trailing = createScaleClient({ baseUrl: `${server.baseUrl}/` });

    await trailing.getWeight("precision");

    expect(server.requests).toEqual([
      { method: "GET", url: "/api/scales/precision/weight" },
    ]);
  });

  it("escapes a scale id that carries a slash", async () => {
    server.respondWith(() => ({ status: 200, body: wireReading() }));

    await client().getWeight("a/b");

    expect(server.requests).toEqual([
      { method: "GET", url: "/api/scales/a%2Fb/weight" },
    ]);
  });
});
