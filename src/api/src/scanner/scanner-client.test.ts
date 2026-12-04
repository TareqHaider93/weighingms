import { AppError } from "@weighingms/shared";
import { afterEach, describe, expect, it } from "vitest";

import {
  startFakeDeviceServer,
  wireScan,
  type FakeDeviceServer,
} from "../devices/testing/fake-device-server";

import { createScannerClient } from "./scanner-client";

/** The servers the tests started, so they are all closed again when the file is done. */
const servers: FakeDeviceServer[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    await server?.close();
  }
});

async function start(
  handler: Parameters<typeof startFakeDeviceServer>[0],
): Promise<FakeDeviceServer> {
  const server = await startFakeDeviceServer(handler);
  servers.push(server);
  return server;
}

describe("the scanner adapter", () => {
  describe("the scans the device has", () => {
    it("asks the device for its events", async () => {
      const server = await start(() => ({ status: 200, body: { events: [] } }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await client.listScans();

      expect(server.requests).toEqual([
        { method: "GET", url: "/api/scanner/events" },
      ]);
    });

    it("reads the scans the device delivered", async () => {
      const server = await start(() => ({
        status: 200,
        body: {
          events: [
            wireScan({ eventId: "SCAN-00001", code: "B-24187" }),
            wireScan({
              eventId: "SCAN-00002",
              type: "DYESTUFF_BARCODE",
              code: "DYE-0091",
            }),
          ],
        },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      const scans = await client.listScans();

      expect(scans).toHaveLength(2);
      expect(scans[0]).toEqual({
        eventId: "SCAN-00001",
        type: "BATCH_CARD",
        code: "B-24187",
        scannedAt: "2026-12-04T08:00:00.000Z",
      });
      expect(scans[1]?.type).toBe("DYESTUFF_BARCODE");
    });

    it("reads a scan of each of the four kinds", async () => {
      const server = await start(() => ({
        status: 200,
        body: {
          events: [
            wireScan({ eventId: "SCAN-00001", type: "BATCH_CARD" }),
            wireScan({ eventId: "SCAN-00002", type: "DYESTUFF_BARCODE" }),
            wireScan({ eventId: "SCAN-00003", type: "OPERATOR_BADGE" }),
            wireScan({ eventId: "SCAN-00004", type: "CONTAINER_TAG" }),
          ],
        },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      const scans = await client.listScans();

      expect(scans.map((scan) => scan.type)).toEqual([
        "BATCH_CARD",
        "DYESTUFF_BARCODE",
        "OPERATOR_BADGE",
        "CONTAINER_TAG",
      ]);
    });

    it("reads a scan with no events as no scans", async () => {
      const server = await start(() => ({ status: 200, body: { events: [] } }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      expect(await client.listScans()).toEqual([]);
    });
  });

  describe("an answer the adapter cannot use", () => {
    it("refuses an answer that is not an object", async () => {
      const server = await start(() => ({ status: 200, body: [] }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses an answer whose events are not a list", async () => {
      const server = await start(() => ({
        status: 200,
        body: { events: "none" },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses an answer that is not JSON", async () => {
      const server = await start(() => ({ status: 200, raw: "not json" }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses a scan of a kind the station does not know", async () => {
      const server = await start(() => ({
        status: 200,
        body: { events: [wireScan({ type: "PALLET_LABEL" })] },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses a scan with no code", async () => {
      const server = await start(() => ({
        status: 200,
        body: { events: [wireScan({ code: "" })] },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses a scan with no id", async () => {
      const server = await start(() => ({
        status: 200,
        body: { events: [wireScan({ eventId: "" })] },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses a scan with no moment", async () => {
      const server = await start(() => ({
        status: 200,
        body: { events: [wireScan({ scannedAt: "" })] },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });

    it("refuses the whole answer rather than half of it", async () => {
      const server = await start(() => ({
        status: 200,
        body: {
          events: [wireScan({ eventId: "SCAN-00001" }), wireScan({ code: "" })],
        },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });
  });

  describe("a device that cannot be reached", () => {
    it("raises the scanner as unavailable", async () => {
      const server = await start(() => ({
        status: 503,
        body: { error: "down" },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_UNAVAILABLE" }),
      );
    });

    it("raises the scanner as unavailable when the network fails", async () => {
      const client = createScannerClient({
        baseUrl: "http://127.0.0.1:1",
        timeoutMs: 200,
      });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_UNAVAILABLE" }),
      );
    });

    it("raises an unusable answer when the device answers with another status", async () => {
      const server = await start(() => ({
        status: 500,
        body: { error: "boom" },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.listScans()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });
  });

  describe("whether the scanner is working", () => {
    it("says the scanner is there when it answers", async () => {
      const server = await start(() => ({ status: 200, body: { events: [] } }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      expect(await client.isAvailable()).toBe(true);
    });

    it("says the scanner is not there when it says it is down", async () => {
      const server = await start(() => ({
        status: 503,
        body: { error: "down" },
      }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      expect(await client.isAvailable()).toBe(false);
    });

    it("raises the failure when the scanner cannot be reached at all", async () => {
      const client = createScannerClient({
        baseUrl: "http://127.0.0.1:1",
        timeoutMs: 200,
      });

      // A scanner the station cannot reach is a different fact from a scanner that says it is
      // down, and the caller has to be able to tell the two apart.
      await expect(client.isAvailable()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_UNAVAILABLE" }),
      );
    });

    it("raises the failure when the scanner answers with an unusable answer", async () => {
      const server = await start(() => ({ status: 200, raw: "not json" }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      await expect(client.isAvailable()).rejects.toThrowError(
        expect.objectContaining({ code: "SCANNER_RESPONSE_INVALID" }),
      );
    });
  });

  describe("the failures the adapter raises", () => {
    it("says the scanner is unavailable with the status 503", async () => {
      const server = await start(() => ({ status: 503, body: {} }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      const error = await client.listScans().catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).status).toBe(503);
    });

    it("says the scanner is unavailable without a status when the network fails", async () => {
      const client = createScannerClient({
        baseUrl: "http://127.0.0.1:1",
        timeoutMs: 200,
      });

      const error = await client.listScans().catch((caught: unknown) => caught);

      expect((error as AppError).details["status"]).toBeUndefined();
      expect((error as AppError).details["reason"]).toBeDefined();
    });

    it("says the answer was unusable with the status 502", async () => {
      const server = await start(() => ({ status: 200, raw: "not json" }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      const error = await client.listScans().catch((caught: unknown) => caught);

      expect((error as AppError).status).toBe(502);
    });

    it("carries the device's own status when the device said it was down", async () => {
      const server = await start(() => ({ status: 503, body: {} }));
      const client = createScannerClient({ baseUrl: server.baseUrl });

      const error = await client.listScans().catch((caught: unknown) => caught);

      expect((error as AppError).details["status"]).toBe(503);
    });
  });
});
