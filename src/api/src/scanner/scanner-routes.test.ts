import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

import type { Express } from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";
import type { ScanStream, ScannedEvent } from "./scan-stream";
import { createScannerService } from "./scanner-service";
import type { ScanEvent, ScanType } from "./scanner-types";

function scan(overrides: Partial<ScanEvent> = {}): ScanEvent {
  return {
    eventId: "SCAN-00001",
    type: "BATCH_CARD" as ScanType,
    code: "B-24187",
    scannedAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

function scanned(overrides: Partial<ScanEvent> = {}): ScannedEvent {
  return {
    event: scan(overrides),
    receivedAt: "2026-12-04T08:00:00.000Z",
  };
}

/**
 * A timer the test drives by hand: the service reads the device only when the test says so.
 */
class TestTimer {
  private callback: (() => void) | undefined;

  start(callback: () => void, intervalMs: number): unknown {
    this.callback = callback;
    void intervalMs;
    return Symbol("handle");
  }

  stop(handle: unknown): void {
    this.callback = undefined;
    void handle;
  }

  /** Runs one read of the device and lets the answer arrive. */
  async tick(): Promise<void> {
    const callback = this.callback;
    if (callback === undefined) {
      return;
    }
    callback();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }
}

/** A stream the test drives by hand: it never reads the device, and the test pushes what it wants. */
class TestStream implements ScanStream {
  private held: ScanEvent | undefined;
  private queued: ScannedEvent[] = [];
  private pending: {
    type: string | undefined;
    code: string | undefined;
    reason: string;
  }[] = [];

  async pollNow(): Promise<ScannedEvent[]> {
    const read = this.queued;
    this.queued = [];
    return read;
  }

  failures() {
    const reported = this.pending;
    this.pending = [];
    return reported;
  }

  last(): ScanEvent | undefined {
    return this.held;
  }

  /** Hands the scans to the next read, as the device would. */
  deliver(...scans: ScannedEvent[]): void {
    this.queued = [...this.queued, ...scans];
    for (const entry of scans) {
      this.held = entry.event;
    }
  }

  /** Reports the failures of the next read. */
  fail(
    type: string | undefined,
    code: string | undefined,
    reason: string,
  ): void {
    this.pending = [...this.pending, { type, code, reason }];
  }
}

async function build() {
  const stream = new TestStream();
  const timer = new TestTimer();
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-04T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });
  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    scanner: createScannerService({ stream, timer }),
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return { app, stream, timer, authorization: `Bearer ${token}` };
}

/**
 * Opens the live stream over a real HTTP connection and collects the frames it carries.
 *
 * The stream never ends, so it cannot be awaited the way a normal response is: the test reads the
 * frames the browser would receive and then closes the connection.
 */
function openStream(
  app: Express,
  authorization: string,
): Promise<{
  status: number;
  headers: IncomingHttpHeaders;
  frames: string[];
  close: () => void;
}> {
  const server = app.listen(0);
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.on("listening", () => {
      const address = server.address() as AddressInfo;
      const request = httpRequest({
        host: "127.0.0.1",
        port: address.port,
        path: "/scanner/scans/stream",
        method: "GET",
        headers: { authorization },
      });
      let body = "";
      request.on("response", (response) => {
        const frames: string[] = [];
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          body += chunk;
          const parts = body.split("\n\n");
          body = parts.pop() ?? "";
          for (const part of parts) {
            frames.push(part);
          }
        });
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          frames,
          close: () => {
            request.destroy();
            server.close();
          },
        });
      });
      request.on("error", reject);
      request.end();
    });
  });
}

/**
 * Waits until the condition holds. The stream pushes its frames from a socket callback, so the
 * test has to give the event loop a turn before it can look at them.
 */
async function waitFor(
  condition: () => boolean,
  timeoutMs = 2_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) {
      throw new Error("the condition was not met in time");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("the scanner routes", () => {
  describe("GET /scanner/scans", () => {
    it("answers with the scans the station has read", async () => {
      const { app, authorization, stream, timer } = await build();
      stream.deliver(scanned());
      await timer.tick();

      const response = await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.scans).toHaveLength(1);
      expect(response.body.scans[0]).toMatchObject({
        eventId: "SCAN-00001",
        type: "BATCH_CARD",
        code: "B-24187",
        scannedAt: "2026-12-04T08:00:00.000Z",
        receivedAt: "2026-12-04T08:00:00.000Z",
      });
    });

    it("answers with a scan of each of the four kinds", async () => {
      const { app, authorization, stream, timer } = await build();
      stream.deliver(
        scanned({ eventId: "SCAN-00001", type: "BATCH_CARD" }),
        scanned({ eventId: "SCAN-00002", type: "DYESTUFF_BARCODE" }),
        scanned({ eventId: "SCAN-00003", type: "OPERATOR_BADGE" }),
        scanned({ eventId: "SCAN-00004", type: "CONTAINER_TAG" }),
      );
      await timer.tick();

      const response = await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);

      expect(
        response.body.scans.map((entry: { type: string }) => entry.type),
      ).toEqual([
        "BATCH_CARD",
        "DYESTUFF_BARCODE",
        "OPERATOR_BADGE",
        "CONTAINER_TAG",
      ]);
    });

    it("answers with the scans in the order the device delivered them", async () => {
      const { app, authorization, stream, timer } = await build();
      stream.deliver(
        scanned({ eventId: "SCAN-00001", code: "B-24187" }),
        scanned({ eventId: "SCAN-00002", code: "DYE-0091" }),
      );
      await timer.tick();

      const response = await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);

      expect(
        response.body.scans.map((entry: { code: string }) => entry.code),
      ).toEqual(["B-24187", "DYE-0091"]);
    });

    it("empties the queue when it answers", async () => {
      const { app, authorization, stream, timer } = await build();
      stream.deliver(scanned());
      await timer.tick();

      await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);
      const second = await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);

      expect(second.body.scans).toHaveLength(0);
    });

    it("reports a scan it could not read as a failure", async () => {
      const { app, authorization, stream, timer } = await build();
      stream.fail(
        "PALLET_LABEL",
        "P-001",
        "the scan kind is not one the station knows",
      );
      await timer.tick();

      const response = await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);

      expect(response.body.scans).toHaveLength(0);
      expect(response.body.failures).toHaveLength(1);
      expect(response.body.failures[0]).toEqual({
        type: "PALLET_LABEL",
        code: "P-001",
        reason: "the scan kind is not one the station knows",
      });
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/scanner/scans");

      expect(response.status).toBe(401);
    });
  });

  describe("GET /scanner/last", () => {
    it("answers with no scan before the station has read one", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/scanner/last")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.scan).toBeNull();
    });

    it("answers with the last scan the station read", async () => {
      const { app, authorization, stream, timer } = await build();
      stream.deliver(scanned({ code: "B-24187" }));
      await timer.tick();

      const response = await request(app)
        .get("/scanner/last")
        .set("Authorization", authorization);

      expect(response.body.scan).toEqual({
        eventId: "SCAN-00001",
        type: "BATCH_CARD",
        code: "B-24187",
        scannedAt: "2026-12-04T08:00:00.000Z",
      });
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/scanner/last");

      expect(response.status).toBe(401);
    });
  });

  describe("GET /scanner/scans/stream", () => {
    it("answers with an event stream", async () => {
      const { app, authorization } = await build();

      const stream = await openStream(app, authorization);

      expect(stream.status).toBe(200);
      expect(stream.headers["content-type"]).toContain("text/event-stream");
      stream.close();
    });

    it("pushes a scan to the browser as it arrives", async () => {
      const { app, authorization, stream: testStream, timer } = await build();

      const stream = await openStream(app, authorization);
      testStream.deliver(scanned({ code: "B-24187" }));
      await timer.tick();
      await waitFor(() => stream.frames.length > 0);

      const payload = JSON.parse(
        (stream.frames[0] ?? "").replace(/^data: /, ""),
      ) as Record<string, unknown>;
      expect(payload["code"]).toBe("B-24187");
      expect(payload["type"]).toBe("BATCH_CARD");
      stream.close();
    });

    it("does not take the scan away from the caller that polls", async () => {
      const { app, authorization, stream: testStream, timer } = await build();

      const stream = await openStream(app, authorization);
      testStream.deliver(scanned({ code: "B-24187" }));
      await timer.tick();
      await waitFor(() => stream.frames.length > 0);

      const polled = await request(app)
        .get("/scanner/scans")
        .set("Authorization", authorization);

      // The watcher and the poller both get the scan: neither takes it away from the other.
      expect(polled.body.scans).toHaveLength(1);
      expect(polled.body.scans[0]?.code).toBe("B-24187");
      stream.close();
    });

    it("reports a scan it could not read as an error event, and keeps the stream open", async () => {
      const { app, authorization, stream: testStream, timer } = await build();

      const stream = await openStream(app, authorization);
      testStream.fail(
        "PALLET_LABEL",
        "P-001",
        "the scan kind is not one the station knows",
      );
      await timer.tick();
      await waitFor(() => stream.frames.length > 0);

      const frame = stream.frames[0] ?? "";
      expect(frame).toContain("event: error");
      expect(frame).toContain("SCAN_CODE_UNKNOWN");
      stream.close();
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/scanner/scans/stream");

      expect(response.status).toBe(401);
    });
  });
});

describe("createApp without the scanner service", () => {
  it("does not expose the scanner routes", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/scanner/scans");

    expect(response.status).toBe(404);
  });
});
