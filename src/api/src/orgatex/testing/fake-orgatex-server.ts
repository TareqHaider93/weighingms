import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A test double that serves the outside system's wire format, so the adapter's translation can be tested
 * without a live process. It answers whatever the test hands it, including deliberately broken answers.
 */

export type FakeHandler = (request: {
  method: string;
  url: string;
}) =>
  | { status: number; body?: unknown; raw?: string }
  | Promise<{ status: number; body?: unknown; raw?: string }>;

export interface FakeOrgatexServer {
  /** The base URL to hand to the adapter. */
  baseUrl: string;
  /** Replace the handler used by the next and all later requests. */
  respondWith(handler: FakeHandler): void;
  /** Stop the server and release the port. */
  close(): Promise<void>;
}

/** Starts a fake outside system on an ephemeral port. */
export async function startFakeOrgatexServer(
  handler: FakeHandler,
): Promise<FakeOrgatexServer> {
  let current = handler;

  const server: Server = createServer((request, response) => {
    void (async () => {
      const result = await current({
        method: request.method ?? "GET",
        url: request.url ?? "/",
      });
      response.statusCode = result.status;
      if (result.raw !== undefined) {
        response.setHeader("content-type", "application/json");
        response.end(result.raw);
        return;
      }
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(result.body ?? null));
    })();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port.toString()}`,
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

/** A batch summary in the wire format, as the dummy serves it. */
export function wireBatch(overrides: Record<string, unknown> = {}) {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabric: {
      description: "100% CTN knit",
      weight: { value: "480", unit: "kg" },
    },
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
    ...overrides,
  };
}

/** A component in the wire format, as the dummy serves it. */
export function wireComponent(overrides: Record<string, unknown> = {}) {
  return {
    position: 1,
    code: "DYE-1180",
    name: "Remazol Brill. Blue RSPL",
    kind: "DYE",
    target: { value: "1240.0", unit: "g" },
    tolerance: { value: "6.0", unit: "g" },
    lotNumber: "2026-0341",
    ...overrides,
  };
}
