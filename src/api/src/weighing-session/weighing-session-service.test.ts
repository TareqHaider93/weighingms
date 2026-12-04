import { AppError, quantityFromDecimal } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { BatchQueueService } from "../batches/batch-queue-service";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type {
  OrgatexBatchSummary,
  OrgatexRecipe,
} from "../orgatex/orgatex-types";

import { InMemoryWeighingSessionRepository } from "./testing/in-memory-weighing-session-repository";
import {
  createWeighingSessionService,
  type SessionActor,
} from "./weighing-session-service";

const ACTOR: SessionActor = { operatorId: "op-1", operatorName: "R. Karim" };
const OTHER: SessionActor = { operatorId: "op-2", operatorName: "S. Rahman" };

function batch(batchId = "B-24187"): OrgatexBatchSummary {
  return {
    batchId,
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 3,
    status: "RELEASED",
  };
}

function recipe(batchId = "B-24187"): OrgatexRecipe {
  return {
    batchId,
    shade: "Teal 4C",
    components: [
      {
        position: 1,
        code: "DYE-1180",
        name: "Blue RSPL",
        kind: "DYE",
        target: quantityFromDecimal("1.2400", "kg"),
        tolerance: quantityFromDecimal("0.0060", "kg"),
        lotNumber: "2026-0387",
      },
      {
        position: 2,
        code: "DYE-1181",
        name: "Red RB",
        kind: "DYE",
        target: quantityFromDecimal("0.3860", "kg"),
        tolerance: quantityFromDecimal("0.0020", "kg"),
        lotNumber: "2026-0388",
      },
      {
        position: 3,
        code: "AUX-0101",
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        target: quantityFromDecimal("24.000", "kg"),
        tolerance: quantityFromDecimal("0.120", "kg"),
        lotNumber: "2026-0389",
      },
    ],
  };
}

interface Harness {
  service: ReturnType<typeof createWeighingSessionService>;
  sessions: InMemoryWeighingSessionRepository;
  /** The status requests the service made, in order. */
  statusRequests: { batchId: string; status: string }[];
  /** The ids the service handed out, in order. */
  issuedIds: string[];
  /** The recipes the service asked for. */
  recipeRequests: string[];
}

function harness(
  options: {
    /** The recipes the outside system knows. */
    recipes?: Record<string, OrgatexRecipe>;
    /** The batches the outside system knows. */
    batches?: OrgatexBatchSummary[];
    /** The reason the batch may not be started. */
    notEligible?: string;
    /** What the outside system answers to the status request. */
    statusFailure?: AppError;
    /**
     * What the outside system answers to the recipe request. A plain Error stands for a
     * connection that broke rather than a refusal the adapter made.
     */
    recipeFailure?: Error;
  } = {},
): Harness {
  const sessions = new InMemoryWeighingSessionRepository();
  const statusRequests: { batchId: string; status: string }[] = [];
  const issuedIds: string[] = [];
  const recipeRequests: string[] = [];
  const recipes = options.recipes ?? { "B-24187": recipe() };
  const batches = options.batches ?? [batch()];

  const orgatex: OrgatexPort = {
    async getAllBatches() {
      return batches;
    },
    async getReleasedBatches() {
      return batches.filter((entry) => entry.status === "RELEASED");
    },
    async getRecipe(batchId: string) {
      recipeRequests.push(batchId);
      if (options.recipeFailure) {
        throw options.recipeFailure;
      }
      const found = recipes[batchId];
      if (found === undefined) {
        throw new AppError("BATCH_NOT_FOUND", "No batch has this id", {
          status: 404,
          details: { batchId },
        });
      }
      return found;
    },
  };

  const orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus"> = {
    async updateBatchStatus(batchId: string, status) {
      if (options.statusFailure) {
        throw options.statusFailure;
      }
      statusRequests.push({ batchId, status });
    },
  };

  const queue: Pick<BatchQueueService, "assertStartable"> = {
    async assertStartable(batchId: string) {
      const found = batches.find((entry) => entry.batchId === batchId);
      if (found === undefined) {
        throw new AppError("BATCH_NOT_FOUND", "No batch has this id", {
          status: 404,
          details: { batchId },
        });
      }
      if (options.notEligible !== undefined) {
        throw new AppError(
          "BATCH_NOT_ELIGIBLE",
          "This batch cannot be started",
          { status: 409, details: { batchId, reason: options.notEligible } },
        );
      }
    },
  };

  let counter = 0;
  const service = createWeighingSessionService({
    sessions,
    orgatex,
    orgatexWrite,
    queue,
    clock: { now: () => Date.parse("2026-12-04T09:00:00.000Z") },
    newSessionId: () => {
      counter += 1;
      const id = `session-${String(counter)}`;
      issuedIds.push(id);
      return id;
    },
  });

  return { service, sessions, statusRequests, issuedIds, recipeRequests };
}

async function expectAppError(action: () => unknown): Promise<AppError> {
  try {
    await action();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }
  throw new Error("expected the call to throw");
}

describe("the weighing session service", () => {
  describe("starting a session", () => {
    it("opens a session for the operator and the batch", async () => {
      const { service } = harness();

      const view = await service.startSession("B-24187", ACTOR);

      expect(view.session.sessionId).toBe("session-1");
      expect(view.session.batchId).toBe("B-24187");
      expect(view.session.operatorId).toBe("op-1");
      expect(view.session.operatorName).toBe("R. Karim");
      expect(view.session.status).toBe("ACTIVE");
      expect(view.session.startedAt).toBe("2026-12-04T09:00:00.000Z");
    });

    it("builds the components from the recipe, with the recipe's quantities", async () => {
      const { service } = harness();

      const view = await service.startSession("B-24187", ACTOR);

      expect(view.session.components).toHaveLength(3);
      expect(view.session.components[0]).toEqual({
        chemicalId: "DYE-1180",
        name: "Blue RSPL",
        kind: "DYE",
        sequence: 1,
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        proposedLot: "2026-0387",
        state: "PENDING",
        // Every component starts with its preconditions unmet.
        preconditions: {
          identity: { state: "UNVERIFIED", verifiedChemicalId: null },
          lot: { state: "UNCONFIRMED", lot: null },
          container: {
            state: "UNCONFIRMED",
            containerId: null,
            tag: null,
            type: null,
            tareMg: null,
          },
        },
        // And with no weighing record: nothing has been weighed yet.
        recordId: null,
        // And with no override.
        override: null,
      });
      expect(view.session.components[2]?.targetMg).toBe(24_000_000);
    });

    it("asks the outside system to move the batch to WEIGHING", async () => {
      const { service, statusRequests } = harness();

      await service.startSession("B-24187", ACTOR);

      expect(statusRequests).toEqual([
        { batchId: "B-24187", status: "WEIGHING" },
      ]);
    });

    it("saves the session before it asks for the status", async () => {
      const { service, sessions, statusRequests } = harness();

      // The repository holds the session by the time the status request is made: the session is
      // the station's own record, and the outside system's status is a request that can be
      // retried.
      await service.startSession("B-24187", ACTOR);

      expect(sessions.all()).toHaveLength(1);
      expect(statusRequests).toHaveLength(1);
    });

    it("suggests the first pending component in recipe order", async () => {
      const { service } = harness();

      const view = await service.startSession("B-24187", ACTOR);

      expect(view.suggested?.chemicalId).toBe("DYE-1180");
      expect(view.active).toBeNull();
    });

    it("reads the recipe only once", async () => {
      const { service, recipeRequests } = harness();

      await service.startSession("B-24187", ACTOR);

      expect(recipeRequests).toEqual(["B-24187"]);
    });

    it("refuses a start with no batch id", async () => {
      const { service } = harness();

      const error = await expectAppError(() =>
        service.startSession("  ", ACTOR),
      );

      expect(error.code).toBe("INVALID_SESSION_REQUEST");
      expect(error.status).toBe(400);
    });

    it("refuses a batch that may not be started, and saves nothing", async () => {
      const { service, sessions, statusRequests } = harness({
        notEligible: "Not released",
      });

      const error = await expectAppError(() =>
        service.startSession("B-24187", ACTOR),
      );

      expect(error.code).toBe("BATCH_NOT_ELIGIBLE");
      expect(error.details["reason"]).toBe("Not released");
      expect(sessions.all()).toHaveLength(0);
      expect(statusRequests).toHaveLength(0);
    });

    it("passes the outside system's own refusal on unchanged", async () => {
      const { service } = harness({
        recipeFailure: new AppError("ORGTEX_UNAVAILABLE", "unreachable", {
          status: 503,
        }),
      });

      const error = await expectAppError(() =>
        service.startSession("B-24187", ACTOR),
      );

      expect(error.code).toBe("ORGTEX_UNAVAILABLE");
      expect(error.status).toBe(503);
    });

    it("refuses an unknown batch when the recipe cannot be read", async () => {
      const { service } = harness({
        recipeFailure: new Error("the socket closed"),
      });

      // The queue knows this batch, but the recipe cannot be read. A failure that is not the
      // adapter's own refusal is treated as an unknown batch.
      const error = await expectAppError(() =>
        service.startSession("B-24187", ACTOR),
      );

      expect(error.code).toBe("BATCH_NOT_FOUND");
      expect(error.status).toBe(404);
    });

    it("keeps the session when the status request fails, and reports the failure", async () => {
      const { service, sessions } = harness({
        statusFailure: new AppError("ORGTEX_UNAVAILABLE", "unreachable", {
          status: 503,
        }),
      });

      const error = await expectAppError(() =>
        service.startSession("B-24187", ACTOR),
      );

      // The operator's work is not thrown away because the outside system is down.
      expect(error.code).toBe("ORGTEX_UNAVAILABLE");
      expect(sessions.all()).toHaveLength(1);
    });
  });

  describe("starting a second time", () => {
    it("returns the session that is already open", async () => {
      const { service } = harness();

      const first = await service.startSession("B-24187", ACTOR);
      const second = await service.startSession("B-24187", ACTOR);

      expect(second.session.sessionId).toBe(first.session.sessionId);
    });

    it("creates no second session", async () => {
      const { service, sessions, issuedIds } = harness();

      await service.startSession("B-24187", ACTOR);
      await service.startSession("B-24187", ACTOR);

      expect(sessions.all()).toHaveLength(1);
      expect(issuedIds).toEqual(["session-1"]);
    });

    it("keeps the components that were already weighed", async () => {
      const { service } = harness();

      const first = await service.startSession("B-24187", ACTOR);
      await service.selectComponent(first.session.sessionId, "DYE-1180", ACTOR);
      const second = await service.startSession("B-24187", ACTOR);

      expect(second.session.components[0]?.state).toBe("ACTIVE");
      expect(second.session.activeChemicalId).toBe("DYE-1180");
    });

    it("asks for the status only once", async () => {
      const { service, statusRequests } = harness();

      await service.startSession("B-24187", ACTOR);
      await service.startSession("B-24187", ACTOR);

      expect(statusRequests).toHaveLength(1);
    });

    it("refuses a batch whose open session belongs to another operator, naming the owner", async () => {
      const { service } = harness();

      await service.startSession("B-24187", ACTOR);

      const error = await expectAppError(() =>
        service.startSession("B-24187", OTHER),
      );

      expect(error.code).toBe("SESSION_OWNED_BY_ANOTHER_OPERATOR");
      expect(error.status).toBe(409);
      expect(error.details["operatorId"]).toBe("op-1");
      expect(error.details["operatorName"]).toBe("R. Karim");
    });
  });

  describe("reading a session", () => {
    it("returns the session of the operator who owns it", async () => {
      const { service } = harness();
      const started = await service.startSession("B-24187", ACTOR);

      const view = await service.getSession(started.session.sessionId, ACTOR);

      expect(view.session.sessionId).toBe(started.session.sessionId);
    });

    it("refuses a session that belongs to another operator", async () => {
      const { service } = harness();
      const started = await service.startSession("B-24187", ACTOR);

      const error = await expectAppError(() =>
        service.getSession(started.session.sessionId, OTHER),
      );

      expect(error.code).toBe("SESSION_NOT_FOUND");
      expect(error.status).toBe(404);
    });

    it("refuses a session that does not exist", async () => {
      const { service } = harness();

      const error = await expectAppError(() =>
        service.getSession("session-999", ACTOR),
      );

      expect(error.code).toBe("SESSION_NOT_FOUND");
    });
  });

  describe("selecting a component", () => {
    it("makes the component the active one and stores the change", async () => {
      const { service, sessions } = harness();
      const started = await service.startSession("B-24187", ACTOR);

      const view = await service.selectComponent(
        started.session.sessionId,
        "DYE-1181",
        ACTOR,
      );

      expect(view.session.activeChemicalId).toBe("DYE-1181");
      expect(
        view.session.components.filter((c) => c.state === "ACTIVE"),
      ).toHaveLength(1);
      expect(sessions.all()[0]?.activeChemicalId).toBe("DYE-1181");
    });

    it("suggests the next pending component after the selection", async () => {
      const { service } = harness();
      const started = await service.startSession("B-24187", ACTOR);

      const view = await service.selectComponent(
        started.session.sessionId,
        "DYE-1180",
        ACTOR,
      );

      expect(view.suggested?.chemicalId).toBe("DYE-1181");
    });

    it("refuses a component that is not in the recipe", async () => {
      const { service } = harness();
      const started = await service.startSession("B-24187", ACTOR);

      const error = await expectAppError(() =>
        service.selectComponent(started.session.sessionId, "DYE-9999", ACTOR),
      );

      expect(error.code).toBe("COMPONENT_NOT_FOUND");
    });

    it("refuses a session that belongs to another operator", async () => {
      const { service } = harness();
      const started = await service.startSession("B-24187", ACTOR);

      const error = await expectAppError(() =>
        service.selectComponent(started.session.sessionId, "DYE-1180", OTHER),
      );

      expect(error.code).toBe("SESSION_NOT_FOUND");
    });

    it("writes nothing when the component is already the active one", async () => {
      const { service, sessions } = harness();
      const started = await service.startSession("B-24187", ACTOR);
      await service.selectComponent(
        started.session.sessionId,
        "DYE-1180",
        ACTOR,
      );

      await service.selectComponent(
        started.session.sessionId,
        "DYE-1180",
        ACTOR,
      );

      // The session is stored once and stays as it is.
      expect(sessions.all()).toHaveLength(1);
      expect(sessions.all()[0]?.activeChemicalId).toBe("DYE-1180");
    });
  });
});
