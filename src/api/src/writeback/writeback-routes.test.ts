import { AppError, quantityFromDecimal } from "@weighingms/shared";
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
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type {
  OrgatexBatchState,
  OrgatexConsumption,
} from "../orgatex/orgatex-write-types";
import { InMemoryPendingWritebackRepository } from "./testing/in-memory-pending-writeback-repository";
import { InMemoryWritebackConfirmationRepository } from "./testing/in-memory-writeback-confirmation-repository";
import { createWritebackService } from "./writeback-service";

const FIVE_COMPONENTS = [
  {
    code: "DYE-1180",
    kind: "DYE" as const,
    actualMg: quantityFromDecimal("1240.0", "g"),
  },
  {
    code: "DYE-2204",
    kind: "DYE" as const,
    actualMg: quantityFromDecimal("386.0", "g"),
  },
  {
    code: "DYE-4471",
    kind: "DYE" as const,
    actualMg: quantityFromDecimal("94.0", "g"),
  },
  {
    code: "AUX-0101",
    kind: "AUXILIARY" as const,
    actualMg: quantityFromDecimal("24.000", "kg"),
  },
  {
    code: "AUX-0107",
    kind: "AUXILIARY" as const,
    actualMg: quantityFromDecimal("9.600", "kg"),
  },
];

const UNAVAILABLE = new AppError(
  "ORGTEX_UNAVAILABLE",
  "The OrgaTEX system is not available",
  { status: 503, details: { reason: "connection refused" } },
);

interface FakeOptions {
  consumptionFailure?: AppError;
  statusFailure?: AppError;
}

function fakeAdapter(options: FakeOptions = {}) {
  const consumptions: OrgatexConsumption[] = [];
  const statusUpdates: { batchId: string; status: OrgatexBatchState }[] = [];
  const port: OrgatexWritePort = {
    async getAllBatches() {
      return [];
    },
    async getReleasedBatches() {
      return [];
    },
    async getRecipe() {
      throw new Error("not used here");
    },
    async postConsumption(consumption) {
      consumptions.push(consumption);
      if (options.consumptionFailure) {
        throw options.consumptionFailure;
      }
      return { consumptionId: "CONS-0001", isReplay: false };
    },
    async updateBatchStatus(batchId, status) {
      statusUpdates.push({ batchId, status });
      if (options.statusFailure) {
        throw options.statusFailure;
      }
    },
  };
  return { port, consumptions, statusUpdates };
}

async function build(options: FakeOptions = {}) {
  const { port, consumptions, statusUpdates } = fakeAdapter(options);
  const pending = new InMemoryPendingWritebackRepository();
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
    writeback: createWritebackService({
      orgatex: port,
      pending,
      confirmations: new InMemoryWritebackConfirmationRepository(),
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      clock: { now: () => new Date("2026-12-04T08:30:00.000Z") },
    }),
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return {
    app,
    authorization: `Bearer ${token}`,
    consumptions,
    statusUpdates,
    pending,
  };
}

describe("the write-back routes", () => {
  describe("POST /writeback/consumption", () => {
    it("confirms the write-back and reports the time", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: FIVE_COMPONENTS.map((component) => ({
            code: component.code,
            kind: component.kind,
            actualMg: component.actualMg,
          })),
        });

      expect(response.status).toBe(200);
      expect(response.body.state).toBe("CONFIRMED");
      expect(response.body.batchId).toBe("B-24187");
      expect(response.body.confirmedAt).toBe("2026-12-04T08:30:00.000Z");
    });

    it("posts every component with its actual weight", async () => {
      const { app, authorization, consumptions } = await build();

      await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: FIVE_COMPONENTS.map((component) => ({
            code: component.code,
            kind: component.kind,
            actualMg: component.actualMg,
          })),
        });

      expect(consumptions).toHaveLength(1);
      expect(consumptions[0]?.components).toHaveLength(5);
      expect(consumptions[0]?.components[0]?.actual).toBe(1_240_000);
    });

    it("reports PENDING when OrgaTEX cannot be reached, without failing the batch", async () => {
      const { app, authorization } = await build({
        consumptionFailure: UNAVAILABLE,
      });

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: FIVE_COMPONENTS.map((component) => ({
            code: component.code,
            kind: component.kind,
            actualMg: component.actualMg,
          })),
        });

      expect(response.status).toBe(200);
      expect(response.body.state).toBe("PENDING");
      expect(response.body.confirmedAt).toBeNull();
      expect(response.body.failureReason).toContain("ORGTEX_UNAVAILABLE");
    });

    it("answers 400 when the batch id is missing", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({ components: [] });

      expect(response.status).toBe(400);
    });

    it("answers 400 when a component has no actual weight", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: [{ code: "DYE-1180", kind: "DYE" }],
        });

      expect(response.status).toBe(400);
    });

    it("answers 401 without a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .send({ batchId: "B-24187", components: [] });

      expect(response.status).toBe(401);
    });

    it("answers 400 when the body is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .set("content-type", "application/json")
        .send("[]");

      expect(response.status).toBe(400);
    });

    it("answers 400 when the components are empty", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({ batchId: "B-24187", components: [] });

      expect(response.status).toBe(400);
    });

    it("answers 400 when a component is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({ batchId: "B-24187", components: ["a string"] });

      expect(response.status).toBe(400);
    });

    it("answers 400 when a component has no code", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: [{ kind: "DYE", actualMg: 1_240_000 }],
        });

      expect(response.status).toBe(400);
    });

    it("answers 400 when a component has a kind the station does not know", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: [
            { code: "DYE-1180", kind: "PIGMENT", actualMg: 1_240_000 },
          ],
        });

      expect(response.status).toBe(400);
    });

    it("answers 400 when an actual weight is not a whole number of milligrams", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: [{ code: "DYE-1180", kind: "DYE", actualMg: 1.5 }],
        });

      expect(response.status).toBe(400);
    });
  });

  describe("POST /writeback/batches/:batchId/retry", () => {
    it("confirms the write-back when the retry succeeds", async () => {
      const { app, authorization, pending } = await build({
        consumptionFailure: UNAVAILABLE,
      });
      const body = {
        batchId: "B-24187",
        components: FIVE_COMPONENTS.map((component) => ({
          code: component.code,
          kind: component.kind,
          actualMg: component.actualMg,
        })),
      };
      await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send(body);
      expect(await pending.list()).toHaveLength(1);

      const response = await request(app)
        .post("/writeback/batches/B-24187/retry")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.state).toBe("PENDING");
      expect(await pending.list()).toHaveLength(1);
    });

    it("answers 404 when the batch has no pending write-back", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/writeback/batches/B-24187/retry")
        .set("Authorization", authorization);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("WRITEBACK_NOT_PENDING");
    });
  });

  describe("GET /writeback/pending", () => {
    it("lists the batches whose write-back is pending", async () => {
      const { app, authorization } = await build({
        consumptionFailure: UNAVAILABLE,
      });

      await request(app)
        .post("/writeback/consumption")
        .set("Authorization", authorization)
        .send({
          batchId: "B-24187",
          components: FIVE_COMPONENTS.map((component) => ({
            code: component.code,
            kind: component.kind,
            actualMg: component.actualMg,
          })),
        });

      const response = await request(app)
        .get("/writeback/pending")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.pending).toHaveLength(1);
      expect(response.body.pending[0].batchId).toBe("B-24187");
      expect(response.body.pending[0].state).toBe("PENDING");
    });

    it("returns an empty list when nothing is pending", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .get("/writeback/pending")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ pending: [] });
    });
  });

  describe("PATCH /writeback/batches/:batchId/status", () => {
    it("moves the batch on in OrgaTEX", async () => {
      const { app, authorization, statusUpdates } = await build();

      const response = await request(app)
        .patch("/writeback/batches/B-24187/status")
        .set("Authorization", authorization)
        .send({ status: "WEIGHING" });

      expect(response.status).toBe(200);
      expect(statusUpdates).toEqual([
        { batchId: "B-24187", status: "WEIGHING" },
      ]);
    });

    it("answers 503 when OrgaTEX cannot be reached", async () => {
      const { app, authorization } = await build({
        statusFailure: UNAVAILABLE,
      });

      const response = await request(app)
        .patch("/writeback/batches/B-24187/status")
        .set("Authorization", authorization)
        .send({ status: "WEIGHING" });

      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("ORGTEX_UNAVAILABLE");
    });

    it("answers 400 when the status is not one the station writes", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .patch("/writeback/batches/B-24187/status")
        .set("Authorization", authorization)
        .send({ status: "CANCELLED" });

      expect(response.status).toBe(400);
    });

    it("answers 400 when the body is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .patch("/writeback/batches/B-24187/status")
        .set("Authorization", authorization)
        .set("content-type", "application/json")
        .send("[]");

      expect(response.status).toBe(400);
    });
  });
});

describe("createApp without the write-back service", () => {
  it("does not expose the write-back routes", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    const response = await request(app).get("/writeback/pending");

    expect(response.status).toBe(404);
  });
});
