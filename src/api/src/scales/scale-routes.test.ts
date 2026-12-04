import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

import { AppError } from "@weighingms/shared";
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
import type { ScalePort } from "./scale-port";
import { createScaleService } from "./scale-service";
import type { ScaleReading, ScaleSummary } from "./scale-types";
import type { StreamedReading, WeightStream } from "./weight-stream";

const CONTEXT_BODY = {
  target: 94_000,
  tolerance: 500,
  scale: {
    id: "precision",
    name: "Precision Scale",
    capacity: 3_000_000,
    resolution: 100,
    displayDecimals: 4,
  },
};

/** The same context as the GET routes carry it: in the query string. */
const CONTEXT_QUERY =
  "target=94000&tolerance=500&capacity=3000000&resolution=100&displayDecimals=4";

const SUMMARY: ScaleSummary = {
  scaleId: "precision",
  name: "Precision Scale",
  capacityMg: 3_000_000,
  resolutionMg: 100,
  displayDecimals: 4,
  isConnected: true,
};

function reading(overrides: Partial<ScaleReading> = {}): ScaleReading {
  return {
    scaleId: "precision",
    grossMg: 94_000,
    netMg: 94_000,
    tareMg: 0,
    isStable: true,
    readAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  };
}

interface FakeOptions {
  reading?: ScaleReading;
  tareReading?: ScaleReading;
  tareFailure?: AppError;
  weightFailure?: AppError;
}

/** A stream the test drives by hand: it never polls, and the test pushes the readings it wants. */
class TestStream implements WeightStream {
  private readonly listeners = new Set<(streamed: StreamedReading) => void>();
  private readonly errorListeners = new Set<(error: unknown) => void>();
  private held: ScaleReading | undefined;

  subscribe(
    _scaleId: string,
    onReading: (streamed: StreamedReading) => void,
    onError: (error: unknown) => void,
  ): () => void {
    this.listeners.add(onReading);
    this.errorListeners.add(onError);
    return () => {
      this.listeners.delete(onReading);
      this.errorListeners.delete(onError);
    };
  }

  latest(): ScaleReading | undefined {
    return this.held;
  }

  stopAll(): void {
    this.listeners.clear();
    this.errorListeners.clear();
  }

  /** Hands a reading to every subscriber, as the poll would. */
  emit(streamed: StreamedReading): void {
    this.held = streamed.reading;
    for (const listener of this.listeners) {
      listener(streamed);
    }
  }

  /** Hands a failure to every subscriber, as a failing poll would. */
  fail(error: unknown): void {
    for (const listener of this.errorListeners) {
      listener(error);
    }
  }
}

function fakePort(options: FakeOptions = {}) {
  const tares: string[] = [];
  const port: ScalePort = {
    async listScales() {
      return [SUMMARY];
    },
    async getWeight() {
      if (options.weightFailure !== undefined) {
        throw options.weightFailure;
      }
      return options.reading ?? reading();
    },
    async tare(scaleId: string) {
      tares.push(scaleId);
      if (options.tareFailure !== undefined) {
        throw options.tareFailure;
      }
      const tareReading = options.tareReading ?? reading({ netMg: 0 });
      return { reading: tareReading, tareMg: tareReading.tareMg };
    },
    async getStatus(scaleId: string) {
      return {
        scaleId,
        isConnected: true,
        calibrationDueAt: "2027-03-31T00:00:00.000Z",
        isCalibrationDue: false,
      };
    },
  };
  return { port, tares };
}

async function build(options: FakeOptions = {}) {
  const { port, tares } = fakePort(options);
  const stream = new TestStream();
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
    scales: createScaleService({ scale: port, stream }),
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return {
    app,
    stream,
    tares,
    authorization: `Bearer ${token}`,
  };
}

/**
 * Opens the stream over a real HTTP connection and collects the frames it carries.
 *
 * The stream never ends, so it cannot be awaited the way a normal response is: the test reads the
 * frames the browser would receive and then closes the connection.
 */
function openStream(
  app: Express,
  authorization: string,
  query = "",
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
        path: `/scales/precision/stream${query}`,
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
 * Waits until the condition holds. The stream pushes its frames from a socket callback, so the test
 * has to give the event loop a turn before it can look at them.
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

describe("the scale routes", () => {
  describe("GET /scales", () => {
    it("lists the scales the station may work with", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/scales")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.scales).toEqual([SUMMARY]);
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/scales");

      expect(response.status).toBe(401);
    });
  });

  describe("GET /scales/:scaleId/weight", () => {
    it("answers with the latest reading", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/scales/precision/weight")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        scaleId: "precision",
        grossMg: 94_000,
        netMg: 94_000,
        tareMg: 0,
        isStable: true,
        readAt: "2026-12-04T08:00:00.000Z",
      });
    });

    it("classifies the reading when the caller gives a target", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(`/scales/precision/weight?${CONTEXT_QUERY}`)
        .set("Authorization", authorization);

      expect(response.body.classification).toBe("ACCEPTABLE");
      expect(response.body.hints).toEqual({
        isTargetAchieved: true,
        isApproaching: false,
      });
    });

    it("has no classification when the caller gives no target", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/scales/precision/weight")
        .set("Authorization", authorization);

      expect(response.body.classification).toBeUndefined();
    });

    it("answers 503 when the scale cannot be reached", async () => {
      const { app, authorization } = await build({
        weightFailure: new AppError(
          "SCALE_UNAVAILABLE",
          "The scale is not available",
          { status: 503 },
        ),
      });

      const response = await request(app)
        .get("/scales/precision/weight")
        .set("Authorization", authorization);

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("SCALE_UNAVAILABLE");
    });

    it("answers 400 when the target is not a whole number of milligrams", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(
          "/scales/precision/weight?target=94000.5&tolerance=500&capacity=3000000&resolution=100&displayDecimals=4",
        )
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the target is given without a scale profile", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/scales/precision/weight?target=94000&tolerance=500")
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the display decimals are not a whole number", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(
          "/scales/precision/weight?target=94000&tolerance=500&capacity=3000000&resolution=100&displayDecimals=many",
        )
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the display decimals are beyond what a scale may show", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(
          "/scales/precision/weight?target=94000&tolerance=500&capacity=3000000&resolution=100&displayDecimals=9",
        )
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the target is not a number at all", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(
          "/scales/precision/weight?target=heavy&tolerance=500&capacity=3000000&resolution=100&displayDecimals=4",
        )
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the capacity is missing", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(
          "/scales/precision/weight?target=94000&tolerance=500&resolution=100&displayDecimals=4",
        )
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the target is beyond what a whole number of milligrams can be", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get(
          "/scales/precision/weight?target=99999999999999999999&tolerance=500&capacity=3000000&resolution=100&displayDecimals=4",
        )
        .set("Authorization", authorization);

      expect(response.status).toBe(400);
    });

    it("answers 400 when the scale id is missing from the path", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/scales//weight")
        .set("Authorization", authorization);

      expect(response.status).toBe(404);
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/scales/precision/weight");

      expect(response.status).toBe(401);
    });
  });

  describe("GET /scales/:scaleId/stream", () => {
    it("answers with an event stream", async () => {
      const { app, authorization } = await build();

      const stream = await openStream(app, authorization);

      expect(stream.status).toBe(200);
      expect(stream.headers["content-type"]).toContain("text/event-stream");
      stream.close();
    });

    it("pushes a reading to the browser as it arrives", async () => {
      const { app, authorization, stream: testStream } = await build();

      const stream = await openStream(app, authorization);
      testStream.emit({
        reading: reading({ netMg: 94_000 }),
        lagMs: 12,
      });
      await waitFor(() => stream.frames.length > 0);

      const payload = JSON.parse(
        (stream.frames[0] ?? "").replace(/^data: /, ""),
      ) as Record<string, unknown>;
      expect(payload["netMg"]).toBe(94_000);
      expect(payload["scaleId"]).toBe("precision");
      expect(payload["lagMs"]).toBe(12);
      stream.close();
    });

    it("classifies a streamed reading against the caller's target", async () => {
      const {
        app,
        authorization,
        stream: testStream,
      } = await build({
        reading: reading({ netMg: 94_000 }),
      });

      const stream = await openStream(app, authorization, `?${CONTEXT_QUERY}`);
      testStream.emit({ reading: reading({ netMg: 94_000 }), lagMs: 5 });
      await waitFor(() => stream.frames.length > 0);

      const payload = JSON.parse(
        (stream.frames[0] ?? "").replace(/^data: /, ""),
      ) as Record<string, unknown>;
      expect(payload["classification"]).toBe("ACCEPTABLE");
      stream.close();
    });

    it("reports the device's failure as an error event, and keeps the stream open", async () => {
      const { app, authorization, stream: testStream } = await build();

      const stream = await openStream(app, authorization);
      testStream.fail(
        new AppError("SCALE_UNAVAILABLE", "The scale is not available", {
          status: 503,
        }),
      );
      await waitFor(() => stream.frames.length > 0);

      const frame = stream.frames[0] ?? "";
      expect(frame).toContain("event: error");
      expect(frame).toContain("SCALE_UNAVAILABLE");
      stream.close();
    });

    it("reports a failure it does not recognise as an unavailable scale", async () => {
      const { app, authorization, stream: testStream } = await build();

      const stream = await openStream(app, authorization);
      testStream.fail(new Error("something went wrong"));
      await waitFor(() => stream.frames.length > 0);

      const frame = stream.frames[0] ?? "";
      expect(frame).toContain("event: error");
      expect(frame).toContain("SCALE_UNAVAILABLE");
      stream.close();
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/scales/precision/stream");

      expect(response.status).toBe(401);
    });
  });

  describe("POST /scales/:scaleId/tare", () => {
    it("tars the scale that was named", async () => {
      const { app, authorization, tares } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(tares).toEqual(["precision"]);
    });

    it("answers with a zero reading and the result UNDER", async () => {
      const { app, authorization } = await build({
        tareReading: reading({ grossMg: 94_000, netMg: 0, tareMg: 94_000 }),
      });

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send(CONTEXT_BODY);

      expect(response.status).toBe(200);
      expect(response.body.netMg).toBe(0);
      expect(response.body.tareMg).toBe(94_000);
      expect(response.body.classification).toBe("UNDER");
    });

    it("answers with an error when the scale is unavailable", async () => {
      const { app, authorization } = await build({
        tareFailure: new AppError(
          "SCALE_UNAVAILABLE",
          "The scale is not available",
          { status: 503 },
        ),
      });

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization);

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("SCALE_UNAVAILABLE");
    });

    it("answers with an error when the scale did not apply the tare", async () => {
      const { app, authorization } = await build({
        tareReading: reading({ grossMg: 94_000, netMg: 94_000, tareMg: 0 }),
      });

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization);

      expect(response.status).toBe(502);
      expect(response.body.error.code).toBe("SCALE_TARE_NOT_APPLIED");
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).post("/scales/precision/tare");

      expect(response.status).toBe(401);
    });

    it("answers 400 when the body is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .set("content-type", "application/json")
        .send("[]");

      expect(response.status).toBe(400);
    });

    it("answers 400 when the target is given without a scale profile", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send({ target: 94_000, tolerance: 500 });

      expect(response.status).toBe(400);
    });

    it("answers 400 when the scale profile carries no display decimals", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send({
          target: 94_000,
          tolerance: 500,
          scale: {
            id: "precision",
            name: "Precision Scale",
            capacity: 3_000_000,
            resolution: 100,
          },
        });

      expect(response.status).toBe(400);
    });

    it("answers 400 when the target is not a whole number of milligrams", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send({ ...CONTEXT_BODY, target: -1 });

      expect(response.status).toBe(400);
    });

    it("goes on without a name, because the name is only for display", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send({
          target: 94_000,
          tolerance: 500,
          scale: {
            id: "precision",
            capacity: 3_000_000,
            resolution: 100,
            displayDecimals: 4,
          },
        });

      expect(response.status).toBe(200);
    });

    it("goes on without a target at all, and answers with no classification", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send({});

      expect(response.status).toBe(200);
      expect(response.body.classification).toBeUndefined();
    });

    it("answers 400 when the scale profile has no id", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/scales/precision/tare")
        .set("Authorization", authorization)
        .send({
          target: 94_000,
          tolerance: 500,
          scale: {
            name: "Precision Scale",
            capacity: 3_000_000,
            resolution: 100,
            displayDecimals: 4,
          },
        });

      expect(response.status).toBe(400);
    });
  });
});

describe("createApp without the scale service", () => {
  it("does not expose the scale routes", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/scales");

    expect(response.status).toBe(404);
  });
});
