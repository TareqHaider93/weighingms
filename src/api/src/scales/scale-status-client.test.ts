import { AppError } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createScaleClient } from "./scale-client";
import {
  startFakeScaleServer,
  type FakeScaleServer,
} from "./testing/fake-scale-server";

/** A scale's health in the wire format, as the dummy scale serves it. */
function wireStatus(overrides: Record<string, unknown> = {}) {
  return {
    scaleId: "precision",
    isConnected: true,
    calibrationDueDate: "2027-03-31T00:00:00.000Z",
    isCalibrationDue: false,
    ...overrides,
  };
}

describe("the scale adapter's status call", () => {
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

  it("asks the scale for its status", async () => {
    server.respondWith(() => ({ status: 200, body: wireStatus() }));

    await client().getStatus("precision");

    expect(server.requests).toEqual([
      { method: "GET", url: "/api/scales/precision/status" },
    ]);
  });

  it("translates the answer into the station's own terms", async () => {
    server.respondWith(() => ({ status: 200, body: wireStatus() }));

    const status = await client().getStatus("precision");

    expect(status).toEqual({
      scaleId: "precision",
      isConnected: true,
      // The due date is read once and answered under both of the names the station uses for it,
      // so neither caller can drift from the other.
      calibrationDueAt: "2027-03-31T00:00:00.000Z",
      calibrationDueDate: "2027-03-31T00:00:00.000Z",
      isCalibrationDue: false,
    });
  });

  it("reports a scale that says it is disconnected", async () => {
    server.respondWith(() => ({
      status: 200,
      body: wireStatus({ isConnected: false }),
    }));

    const status = await client().getStatus("precision");

    expect(status.isConnected).toBe(false);
  });

  it("accepts a scale that has never been calibrated", async () => {
    server.respondWith(() => ({
      status: 200,
      body: wireStatus({ calibrationDueDate: null }),
    }));

    const status = await client().getStatus("precision");

    expect(status.calibrationDueAt).toBeNull();
  });

  it("refuses an answer that names another scale", async () => {
    server.respondWith(() => ({
      status: 200,
      body: wireStatus({ scaleId: "heavy-duty" }),
    }));

    const error = await expectAppError(client().getStatus("precision"));

    expect(error.code).toBe("SCALE_RESPONSE_INVALID");
  });

  it("refuses an answer that is not an object", async () => {
    server.respondWith(() => ({ status: 200, body: [] }));

    const error = await expectAppError(client().getStatus("precision"));

    expect(error.code).toBe("SCALE_RESPONSE_INVALID");
  });

  it("refuses an answer whose calibration date is neither text nor nothing", async () => {
    server.respondWith(() => ({
      status: 200,
      body: wireStatus({ calibrationDueDate: 12 }),
    }));

    const error = await expectAppError(client().getStatus("precision"));

    expect(error.code).toBe("SCALE_RESPONSE_INVALID");
  });

  it("refuses an answer that does not say whether the scale is connected", async () => {
    server.respondWith(() => ({
      status: 200,
      body: wireStatus({ isConnected: "yes" }),
    }));

    const error = await expectAppError(client().getStatus("precision"));

    expect(error.code).toBe("SCALE_RESPONSE_INVALID");
  });

  it("raises an unavailable error when the scale cannot be reached", async () => {
    const unreachable = createScaleClient({
      baseUrl: "http://127.0.0.1:1",
      timeoutMs: 200,
    });

    const error = await expectAppError(unreachable.getStatus("precision"));

    expect(error.code).toBe("SCALE_UNAVAILABLE");
  });

  it("escapes a scale id that carries a slash", async () => {
    server.respondWith(() => ({
      status: 200,
      body: wireStatus({ scaleId: "a/b" }),
    }));

    await client().getStatus("a/b");

    expect(server.requests).toEqual([
      { method: "GET", url: "/api/scales/a%2Fb/status" },
    ]);
  });
});
