import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A test double that serves the device side's wire format, so the adapter's translation can be
 * tested without a live process. It answers whatever the test hands it, including deliberately broken
 * answers, and it records the requests it received.
 */

export type FakeHandler = (request: {
  method: string;
  url: string;
}) =>
  | { status: number; body?: unknown; raw?: string }
  | Promise<{ status: number; body?: unknown; raw?: string }>;

export interface FakeScaleServer {
  /** The base URL to hand to the adapter. */
  baseUrl: string;
  /** Replace the handler used by the next and all later requests. */
  respondWith(handler: FakeHandler): void;
  /** The requests the server has received, in the order they arrived. */
  readonly requests: { method: string; url: string }[];
  /** Stop the server and release the port. */
  close(): Promise<void>;
}

/** Starts a fake device side on an ephemeral port. */
export async function startFakeScaleServer(
  handler: FakeHandler,
): Promise<FakeScaleServer> {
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
    respondWith(next: FakeHandler) {
      current = next;
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

/**
 * A reading in the wire format, as the device serves it.
 *
 * The scale the reading belongs to is not part of the body: the device serves the reading of the
 * scale that was asked for, so the request's path is what names it. A device that names the scale
 * in the body as well is allowed, and the adapter checks that the two agree.
 */
export function wireReading(overrides: Record<string, unknown> = {}) {
  return {
    grossMg: 94_000,
    netMg: 94_000,
    tareMg: 0,
    isStable: true,
    readAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

/** A scale in the wire format, as the device serves it. */
export function wireScale(overrides: Record<string, unknown> = {}) {
  return {
    scaleId: "precision",
    name: "Precision Scale",
    capacityMg: 3_000_000,
    resolutionMg: 100,
    displayDecimals: 4,
    isConnected: true,
    ...overrides,
  };
}
