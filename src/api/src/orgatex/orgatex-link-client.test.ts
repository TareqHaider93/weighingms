import { AppError } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { startFakeDeviceServer } from "../devices/testing/fake-device-server";

import { createOrgatexClient } from "./orgatex-client";
import {
  startFakeOrgatexServer,
  type FakeOrgatexServer,
} from "./testing/fake-orgatex-server";

describe("the OrgaTEX adapter's link check", () => {
  let server: FakeOrgatexServer;

  beforeEach(async () => {
    server = await startFakeOrgatexServer(() => ({
      status: 200,
      body: { batches: [] },
    }));
  });

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  async function expectAppError(promise: Promise<unknown>): Promise<AppError> {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      return error as AppError;
    }
    throw new Error("expected the call to throw");
  }

  it("uses the lightest call the outside system offers", async () => {
    // The fake outside system records the requests it received, so the test can show which call
    // the link check made.
    const device = await startFakeDeviceServer(() => ({
      status: 200,
      body: { batches: [] },
    }));
    const client = createOrgatexClient({ baseUrl: device.baseUrl });

    await client.checkLink();

    expect(device.requests).toEqual([{ method: "GET", url: "/api/batches" }]);
    await device.close();
  });

  it("answers with the moment the call came back", async () => {
    const client = createOrgatexClient({
      baseUrl: server.baseUrl,
      clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
    });

    const linkedAt = await client.checkLink();

    expect(linkedAt.toISOString()).toBe("2026-12-04T08:00:00.000Z");
  });

  it("raises an unavailable error when the outside system cannot be reached", async () => {
    const unreachable = createOrgatexClient({
      baseUrl: "http://127.0.0.1:1",
      timeoutMs: 200,
    });

    const error = await expectAppError(unreachable.checkLink());

    expect(error.code).toBe("ORGTEX_UNAVAILABLE");
  });

  it("raises an invalid-response error when the outside system answers with an error", async () => {
    server.respondWith(() => ({ status: 500, body: { error: "boom" } }));

    const error = await expectAppError(
      createOrgatexClient({ baseUrl: server.baseUrl }).checkLink(),
    );

    expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
  });

  it("leaves the read side of the port alone", async () => {
    server.respondWith(() => ({ status: 200, body: { batches: [] } }));
    const client = createOrgatexClient({ baseUrl: server.baseUrl });

    // The three read methods bolt 011 promised are untouched: the link check was added beside
    // them, not in place of one of them.
    expect(await client.getAllBatches()).toEqual([]);
    expect(await client.getReleasedBatches()).toEqual([]);
  });
});
