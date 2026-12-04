import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A test double that serves the printer's wire format, so the adapter's translation can be tested
 * without a live process. It answers whatever the test hands it, including deliberately broken answers.
 *
 * It is the printer's counterpart of the fake OrgaTEX server, and it follows the same shape so the
 * two adapters are tested the same way.
 */

export type FakePrinterHandler = (request: {
  method: string;
  url: string;
  body: unknown;
}) =>
  | { status: number; body?: unknown; raw?: string }
  | Promise<{ status: number; body?: unknown; raw?: string }>;

export interface FakePrinterServer {
  /** The base URL to hand to the adapter. */
  baseUrl: string;
  /** The bodies the printer was asked to print, in the order they arrived. */
  received(): unknown[];
  /** Replace the handler used by the next and all later requests. */
  respondWith(handler: FakePrinterHandler): void;
  /** Stop the server and release the port. */
  close(): Promise<void>;
}

/** Starts a fake printer on an ephemeral port. */
export async function startFakePrinterServer(
  handler: FakePrinterHandler,
): Promise<FakePrinterServer> {
  let current = handler;
  const bodies: unknown[] = [];

  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      void (async () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let body: unknown = null;
        if (raw !== "") {
          try {
            body = JSON.parse(raw);
          } catch {
            body = raw;
          }
        }
        bodies.push(body);

        const result = await current({
          method: request.method ?? "GET",
          url: request.url ?? "/",
          body,
        });
        response.statusCode = result.status;
        response.setHeader("content-type", "application/json");
        if (result.raw !== undefined) {
          response.end(result.raw);
          return;
        }
        response.end(JSON.stringify(result.body ?? null));
      })();
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port.toString()}`,
    received: () => [...bodies],
    respondWith(next: FakePrinterHandler) {
      current = next;
    },
    close() {
      return new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

/** A print job in the wire format, as the dummy printer serves it. */
export function wirePrintJob(overrides: Record<string, unknown> = {}) {
  return {
    status: "PRINTED",
    jobId: "PRINT-0001",
    batchId: "B-24187",
    printedAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}
