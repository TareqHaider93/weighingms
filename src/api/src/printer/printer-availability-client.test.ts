import { AppError } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPrinterClient } from "./printer-client";
import {
  startFakePrinterServer,
  type FakePrinterServer,
} from "./testing/fake-printer-server";

describe("the printer adapter's availability call", () => {
  let server: FakePrinterServer;

  beforeEach(async () => {
    server = await startFakePrinterServer(() => ({
      status: 200,
      body: { jobs: [] },
    }));
  });

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  function client() {
    return createPrinterClient({ baseUrl: server.baseUrl });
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

  it("says the printer is there when it answers", async () => {
    expect(await client().isAvailable()).toBe(true);
  });

  it("says the printer is not there when it says it is down", async () => {
    server.respondWith(() => ({ status: 503, body: { error: "down" } }));

    expect(await client().isAvailable()).toBe(false);
  });

  it("raises the failure when the printer cannot be reached at all", async () => {
    const unreachable = createPrinterClient({
      baseUrl: "http://127.0.0.1:1",
      timeoutMs: 200,
    });

    // A printer the station cannot reach is a different fact from a printer that says it is
    // down, and the caller has to be able to tell the two apart.
    const error = await expectAppError(unreachable.isAvailable());

    expect(error.code).toBe("PRINTER_UNAVAILABLE");
  });

  it("raises the failure when the printer answers with an unusable answer", async () => {
    server.respondWith(() => ({ status: 200, raw: "not json" }));

    const error = await expectAppError(client().isAvailable());

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
  });

  it("raises the failure when the printer answers with another status", async () => {
    server.respondWith(() => ({ status: 500, body: { error: "boom" } }));

    const error = await expectAppError(client().isAvailable());

    expect(error.code).toBe("PRINTER_RESPONSE_INVALID");
  });
});
