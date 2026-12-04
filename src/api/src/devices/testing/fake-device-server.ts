import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A test double that serves the device side's wire format, so the adapters' translation can be
 * tested without a live process. It answers whatever the test hands it, including deliberately
 * broken answers, and it records the requests it received.
 *
 * It is the counterpart of the fake scale server and the fake printer server, and it follows the
 * same shape so the adapters are tested the same way.
 */

export type FakeDeviceHandler = (request: {
  method: string;
  url: string;
}) =>
  | { status: number; body?: unknown; raw?: string }
  | Promise<{ status: number; body?: unknown; raw?: string }>;

export interface FakeDeviceServer {
  /** The base URL to hand to the adapter. */
  baseUrl: string;
  /** Replace the handler used by the next and all later requests. */
  respondWith(handler: FakeDeviceHandler): void;
  /** The requests the server has received, in the order they arrived. */
  readonly requests: { method: string; url: string }[];
  /** Stop the server and release the port. */
  close(): Promise<void>;
}

/** Starts a fake device side on an ephemeral port. */
export async function startFakeDeviceServer(
  handler: FakeDeviceHandler,
): Promise<FakeDeviceServer> {
  let current = handler;
  const requests: { method: string; url: string }[] = [];

  const server: Server = createServer((request, response) => {
    void (async () => {
      // Node always sets the method and the url on an incoming request, so they are read directly.
      const recorded = {
        method: request.method as string,
        url: request.url as string,
      };
      requests.push(recorded);
      const result = await current(recorded);
      response.statusCode = result.status;
      response.setHeader("content-type", "application/json");
      if (result.raw !== undefined) {
        response.end(result.raw);
        return;
      }
      response.end(JSON.stringify(result.body ?? null));
    })();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port.toString()}`,
    requests,
    respondWith(next: FakeDeviceHandler) {
      current = next;
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

/** A scan in the wire format, as the dummy scanner serves it. */
export function wireScan(overrides: Record<string, unknown> = {}) {
  return {
    eventId: "SCAN-00001",
    type: "BATCH_CARD",
    code: "B-24187",
    scannedAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

/** A scale's health in the wire format, as the dummy scale serves it. */
export function wireScaleStatus(overrides: Record<string, unknown> = {}) {
  return {
    scaleId: "precision",
    isConnected: true,
    calibrationDueDate: "2027-03-31T00:00:00.000Z",
    isCalibrationDue: false,
    ...overrides,
  };
}

/** The OrgaTEX's batches in the wire format, as the dummy OrgaTEX serves them. */
export function wireOrgatexBatches(overrides: Record<string, unknown> = {}) {
  return {
    batches: [],
    ...overrides,
  };
}
