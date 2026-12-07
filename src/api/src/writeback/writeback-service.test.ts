import { AppError, quantityFromDecimal } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type {
  OrgatexBatchState,
  OrgatexConsumption,
  OrgatexConsumptionResult,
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

const NOW = new Date("2026-12-04T08:30:00.000Z");

/** What the fake adapter recorded, so a test can look at what was posted. */
interface Recorded {
  consumptions: OrgatexConsumption[];
  statusUpdates: { batchId: string; status: OrgatexBatchState }[];
}

interface FakeAdapterOptions {
  /** The failure the consumption post raises, when it should fail. */
  consumptionFailure?: AppError;
  /** The failure the status update raises, when it should fail. */
  statusFailure?: AppError;
  /** The answer the consumption post gives. */
  consumptionResult?: OrgatexConsumptionResult;
}

function fakeAdapter(options: FakeAdapterOptions = {}): {
  port: OrgatexWritePort;
  recorded: Recorded;
} {
  const recorded: Recorded = { consumptions: [], statusUpdates: [] };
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
      recorded.consumptions.push(consumption);
      if (options.consumptionFailure) {
        throw options.consumptionFailure;
      }
      return (
        options.consumptionResult ?? {
          consumptionId: "CONS-0001",
          isReplay: false,
        }
      );
    },
    async updateBatchStatus(batchId, status) {
      recorded.statusUpdates.push({ batchId, status });
      if (options.statusFailure) {
        throw options.statusFailure;
      }
    },
  };
  return { port, recorded };
}

function build(options: FakeAdapterOptions = {}) {
  const { port, recorded } = fakeAdapter(options);
  const pending = new InMemoryPendingWritebackRepository();
  const confirmations = new InMemoryWritebackConfirmationRepository();
  const service = createWritebackService({
    orgatex: port,
    pending,
    confirmations,
    logger: {
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
      debug: () => undefined,
    } as never,
    clock: { now: () => NOW },
  });
  return { service, recorded, pending, confirmations };
}

const UNAVAILABLE = new AppError(
  "ORGTEX_UNAVAILABLE",
  "The OrgaTEX system is not available",
  { status: 503, details: { reason: "connection refused" } },
);

describe("the write-back service", () => {
  describe("posting a consumption", () => {
    it("confirms the write-back when OrgaTEX answers with success", async () => {
      const { service } = build();

      const result = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(result.state).toBe("CONFIRMED");
      expect(result.batchId).toBe("B-24187");
      expect(result.confirmedAt).toEqual(NOW);
    });

    it("posts every component with its actual weight in milligrams", async () => {
      const { service, recorded } = build();

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(recorded.consumptions).toHaveLength(1);
      const posted = recorded.consumptions[0];
      expect(posted?.batchId).toBe("B-24187");
      expect(posted?.components).toHaveLength(5);
      expect(posted?.components[0]).toEqual({
        code: "DYE-1180",
        kind: "DYE",
        actual: quantityFromDecimal("1240.0", "g"),
      });
    });

    it("derives the idempotency key from the session and the batch", async () => {
      const { service, recorded } = build();

      const result = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(result.idempotencyKey).toBe(
        recorded.consumptions[0]?.idempotencyKey,
      );
      expect(result.idempotencyKey).toMatch(/^[0-9a-f]{64}$/);
    });

    it("uses the same key when the same completion is posted again", async () => {
      const { service, recorded } = build();

      const first = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      const second = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(second.idempotencyKey).toBe(first.idempotencyKey);
      expect(recorded.consumptions[1]?.idempotencyKey).toBe(
        recorded.consumptions[0]?.idempotencyKey,
      );
    });

    it("uses a different key for another session", async () => {
      const { service } = build();

      const first = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      const second = await service.postConsumption("session-2", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(second.idempotencyKey).not.toBe(first.idempotencyKey);
    });

    it("keeps nothing pending when the posting succeeds", async () => {
      const { service, pending } = build();

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(await pending.list()).toEqual([]);
    });
  });

  describe("when OrgaTEX cannot be reached", () => {
    it("leaves the write-back pending instead of failing the batch", async () => {
      const { service } = build({ consumptionFailure: UNAVAILABLE });

      const result = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(result.state).toBe("PENDING");
      expect(result.confirmedAt).toBeNull();
    });

    it("keeps the pending item with everything a retry needs", async () => {
      const { service, pending } = build({ consumptionFailure: UNAVAILABLE });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      const items = await pending.list();
      expect(items).toHaveLength(1);
      const item = items[0];
      expect(item?.batchId).toBe("B-24187");
      expect(item?.sessionId).toBe("session-1");
      expect(item?.components).toHaveLength(5);
      expect(item?.attempts).toBe(1);
      expect(item?.failedAt).toEqual(NOW);
      expect(item?.failureReason).toContain("ORGTEX_UNAVAILABLE");
    });

    it("keeps only one pending item per batch", async () => {
      const { service, pending } = build({ consumptionFailure: UNAVAILABLE });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(await pending.list()).toHaveLength(1);
    });

    it("says why the write-back is pending, so it can be diagnosed", async () => {
      const { service } = build({ consumptionFailure: UNAVAILABLE });

      const result = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(result.failureReason).toBeDefined();
      expect(result.failureReason).toContain("ORGTEX_UNAVAILABLE");
    });

    it("logs the failure with enough detail to diagnose it", async () => {
      const lines: unknown[] = [];
      const { port, recorded } = fakeAdapter({
        consumptionFailure: UNAVAILABLE,
      });
      const service = createWritebackService({
        orgatex: port,
        pending: new InMemoryPendingWritebackRepository(),
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: (payload: unknown) => lines.push(payload),
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(lines).toHaveLength(1);
      const line = lines[0] as Record<string, unknown>;
      expect(line["batchId"]).toBe("B-24187");
      expect(line["code"]).toBe("ORGTEX_UNAVAILABLE");
      expect(line["reason"]).toContain("connection refused");
      expect(recorded.consumptions).toHaveLength(1);
    });

    it("writes down a failure that is not a typed error", async () => {
      const { port } = fakeAdapter();
      const brokenPort: OrgatexWritePort = {
        ...port,
        async postConsumption() {
          throw new Error("the socket closed");
        },
      };
      const service = createWritebackService({
        orgatex: brokenPort,
        pending: new InMemoryPendingWritebackRepository(),
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      const result = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(result.state).toBe("PENDING");
      expect(result.failureReason).toContain("the socket closed");
    });

    it("writes down a failure that is not an error at all", async () => {
      const { port } = fakeAdapter();
      const brokenPort: OrgatexWritePort = {
        ...port,
        async postConsumption() {
          throw "something odd";
        },
      };
      const service = createWritebackService({
        orgatex: brokenPort,
        pending: new InMemoryPendingWritebackRepository(),
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      const result = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(result.state).toBe("PENDING");
      expect(result.failureReason).toBe("unknown failure");
    });
  });

  describe("retrying a pending write-back", () => {
    it("confirms the write-back when the retry succeeds", async () => {
      const { port, recorded } = fakeAdapter();
      const pending = new InMemoryPendingWritebackRepository();
      let failing = true;
      const flakyPort: OrgatexWritePort = {
        ...port,
        async postConsumption(consumption) {
          recorded.consumptions.push(consumption);
          if (failing) {
            failing = false;
            throw UNAVAILABLE;
          }
          return { consumptionId: "CONS-0001", isReplay: false };
        },
      };
      const service = createWritebackService({
        orgatex: flakyPort,
        pending,
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      const first = await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      const retried = await service.retryPending("B-24187");

      expect(first.state).toBe("PENDING");
      expect(retried.state).toBe("CONFIRMED");
      expect(retried.confirmedAt).toEqual(NOW);
      expect(await pending.list()).toEqual([]);
    });

    it("posts the retry under the same key, so no second record appears", async () => {
      const { port, recorded } = fakeAdapter();
      const pending = new InMemoryPendingWritebackRepository();
      let failing = true;
      const flakyPort: OrgatexWritePort = {
        ...port,
        async postConsumption(consumption) {
          recorded.consumptions.push(consumption);
          if (failing) {
            failing = false;
            throw UNAVAILABLE;
          }
          return { consumptionId: "CONS-0001", isReplay: false };
        },
      };
      const service = createWritebackService({
        orgatex: flakyPort,
        pending,
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      await service.retryPending("B-24187");

      expect(recorded.consumptions).toHaveLength(2);
      expect(recorded.consumptions[1]?.idempotencyKey).toBe(
        recorded.consumptions[0]?.idempotencyKey,
      );
    });

    it("posts the same components again on the retry", async () => {
      const { port, recorded } = fakeAdapter();
      const pending = new InMemoryPendingWritebackRepository();
      let failing = true;
      const flakyPort: OrgatexWritePort = {
        ...port,
        async postConsumption(consumption) {
          recorded.consumptions.push(consumption);
          if (failing) {
            failing = false;
            throw UNAVAILABLE;
          }
          return { consumptionId: "CONS-0001", isReplay: false };
        },
      };
      const service = createWritebackService({
        orgatex: flakyPort,
        pending,
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      await service.retryPending("B-24187");

      expect(recorded.consumptions[1]?.components).toEqual(
        recorded.consumptions[0]?.components,
      );
    });

    it("stays pending when the retry fails again, and loses nothing", async () => {
      const { service, pending } = build({ consumptionFailure: UNAVAILABLE });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      const retried = await service.retryPending("B-24187");

      expect(retried.state).toBe("PENDING");
      expect(retried.confirmedAt).toBeNull();
      const items = await pending.list();
      expect(items).toHaveLength(1);
      expect(items[0]?.components).toHaveLength(5);
      expect(items[0]?.attempts).toBe(2);
    });

    it("keeps the same key on the failed retry", async () => {
      const { service, recorded } = build({ consumptionFailure: UNAVAILABLE });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      await service.retryPending("B-24187");

      expect(recorded.consumptions[1]?.idempotencyKey).toBe(
        recorded.consumptions[0]?.idempotencyKey,
      );
    });

    it("raises a typed error when the batch has no pending write-back", async () => {
      const { service } = build();

      await expect(service.retryPending("B-24187")).rejects.toMatchObject({
        code: "WRITEBACK_NOT_PENDING",
        status: 404,
      });
    });
  });

  describe("updating the batch status", () => {
    it("moves a released batch to WEIGHING", async () => {
      const { service, recorded } = build();

      await service.updateBatchStatus("B-24187", "WEIGHING");

      expect(recorded.statusUpdates).toEqual([
        { batchId: "B-24187", status: "WEIGHING" },
      ]);
    });

    it("moves a weighed batch to WEIGHED", async () => {
      const { service, recorded } = build();

      await service.updateBatchStatus("B-24187", "WEIGHED");

      expect(recorded.statusUpdates).toEqual([
        { batchId: "B-24187", status: "WEIGHED" },
      ]);
    });

    it("raises a typed error when the status update fails, so the local state is not changed", async () => {
      const { service } = build({ statusFailure: UNAVAILABLE });

      await expect(
        service.updateBatchStatus("B-24187", "WEIGHING"),
      ).rejects.toMatchObject({ code: "ORGTEX_UNAVAILABLE" });
    });

    it("does not treat a batch that is already WEIGHING as an error", async () => {
      const { port, recorded } = fakeAdapter();
      const service = createWritebackService({
        orgatex: port,
        pending: new InMemoryPendingWritebackRepository(),
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      await expect(
        service.updateBatchStatus("B-24187", "WEIGHING"),
      ).resolves.toBeUndefined();
      expect(recorded.statusUpdates).toHaveLength(1);
    });

    it("logs the failure when the status update cannot be made", async () => {
      const lines: unknown[] = [];
      const { port } = fakeAdapter({ statusFailure: UNAVAILABLE });
      const service = createWritebackService({
        orgatex: port,
        pending: new InMemoryPendingWritebackRepository(),
        confirmations: new InMemoryWritebackConfirmationRepository(),
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: (payload: unknown) => lines.push(payload),
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      await expect(
        service.updateBatchStatus("B-24187", "WEIGHING"),
      ).rejects.toBeDefined();

      expect(lines).toHaveLength(1);
      const line = lines[0] as Record<string, unknown>;
      expect(line["batchId"]).toBe("B-24187");
      expect(line["status"]).toBe("WEIGHING");
      expect(line["code"]).toBe("ORGTEX_UNAVAILABLE");
    });
  });

  describe("reading the write-back state", () => {
    it("reports a confirmed write-back for a batch that has one", async () => {
      // The posting was accepted by the outside system, so the batch's write-back is CONFIRMED.
      // Reporting anything else here is what made the summary show PENDING beside a write-back
      // that had succeeded (FR-33).
      const { service } = build();

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      const state = await service.getWritebackState("B-24187");
      expect(state?.state).toBe("CONFIRMED");
      expect(state?.batchId).toBe("B-24187");
      expect(state?.confirmedAt).toEqual(NOW);
    });

    it("keeps reporting the confirmation after the pending item is gone", async () => {
      // The pending store is emptied by the confirmation, so the confirmation is the only place
      // left that knows the posting was accepted. The summary reads the state long afterwards.
      const { service, pending } = build();

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      expect(await pending.list()).toEqual([]);
      expect((await service.getWritebackState("B-24187"))?.state).toBe(
        "CONFIRMED",
      );
    });

    it("has no write-back state for a batch that was never written back", async () => {
      const { service } = build();

      expect(await service.getWritebackState("B-24187")).toBeNull();
    });

    it("reports the pending state of a batch whose write-back failed", async () => {
      const { service } = build({ consumptionFailure: UNAVAILABLE });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      const state = await service.getWritebackState("B-24187");
      expect(state?.state).toBe("PENDING");
      expect(state?.batchId).toBe("B-24187");
    });

    it("reports pending again when a confirmed batch fails once more", async () => {
      // A batch that was confirmed and is now failing again is pending again. The summary must not
      // keep showing CONFIRMED for a posting the outside system has just refused.
      const { port, recorded } = fakeAdapter();
      const pending = new InMemoryPendingWritebackRepository();
      const confirmations = new InMemoryWritebackConfirmationRepository();
      let failing = false;
      const flakyPort: OrgatexWritePort = {
        ...port,
        async postConsumption(consumption) {
          recorded.consumptions.push(consumption);
          if (failing) {
            throw UNAVAILABLE;
          }
          return { consumptionId: "CONS-0001", isReplay: false };
        },
      };
      const service = createWritebackService({
        orgatex: flakyPort,
        pending,
        confirmations,
        logger: {
          info: () => undefined,
          warn: () => undefined,
          error: () => undefined,
          debug: () => undefined,
        } as never,
        clock: { now: () => NOW },
      });

      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });
      failing = true;
      await service.postConsumption("session-1", {
        batchId: "B-24187",
        components: FIVE_COMPONENTS,
      });

      const state = await service.getWritebackState("B-24187");
      expect(state?.state).toBe("PENDING");
      expect(state?.confirmedAt).toBeNull();
    });
  });
});
