import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { createBatchQueueService } from "./batch-queue-service";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";

function batch(
  overrides: Partial<OrgatexBatchSummary> = {},
): OrgatexBatchSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
    ...overrides,
  };
}

function adapterWith(
  batches: OrgatexBatchSummary[],
  failure?: AppError,
): OrgatexPort {
  return {
    async getAllBatches() {
      if (failure) {
        throw failure;
      }
      return batches;
    },
    async getReleasedBatches() {
      if (failure) {
        throw failure;
      }
      return batches.filter((candidate) => candidate.status === "RELEASED");
    },
    async getRecipe() {
      throw new Error("not used here");
    },
  };
}

function serviceWith(batches: OrgatexBatchSummary[], failure?: AppError) {
  return createBatchQueueService({ orgatex: adapterWith(batches, failure) });
}

describe("the batch queue service", () => {
  describe("listing the queue", () => {
    it("returns every batch with all its fields", async () => {
      const service = serviceWith([
        batch({ batchId: "B-24187" }),
        batch({ batchId: "B-24188", status: "QUEUED" }),
      ]);

      const queue = await service.listBatches();

      expect(queue.batches).toHaveLength(2);
      expect(queue.batches[0]).toEqual({
        batchId: "B-24187",
        orderNumber: "SO-9931",
        machine: "JET-04",
        fabricDescription: "100% CTN knit",
        shade: "Teal 4C",
        componentCount: 5,
        status: "RELEASED",
        selectable: true,
      });
    });

    it("marks a queued batch as not selectable and says why", async () => {
      const service = serviceWith([batch({ status: "QUEUED" })]);

      const queue = await service.listBatches();

      expect(queue.batches[0]?.selectable).toBe(false);
      expect(queue.batches[0]?.reason).toBe("Not released");
    });

    it("leaves out the reason of a selectable batch", async () => {
      const service = serviceWith([batch({ status: "RELEASED" })]);

      const queue = await service.listBatches();

      expect(queue.batches[0]).not.toHaveProperty("reason");
    });

    it("marks a weighed batch as not selectable", async () => {
      const service = serviceWith([batch({ status: "WEIGHED" })]);

      const queue = await service.listBatches();

      expect(queue.batches[0]?.selectable).toBe(false);
      expect(queue.batches[0]?.reason).toBe("Already weighed");
    });

    it("lets a weighing batch be resumed", async () => {
      const service = serviceWith([batch({ status: "WEIGHING" })]);

      const queue = await service.listBatches();

      expect(queue.batches[0]?.selectable).toBe(true);
    });

    it("returns an empty list when the outside system has no batches", async () => {
      const service = serviceWith([]);

      expect(await service.listBatches()).toEqual({ batches: [] });
    });

    it("passes on the outside system's failure, so no stale list is shown", async () => {
      const failure = new AppError(
        "ORGTEX_UNAVAILABLE",
        "The OrgaTEX system is not available",
        { status: 503 },
      );
      const service = serviceWith([], failure);

      await expect(service.listBatches()).rejects.toThrow(failure);
    });
  });

  describe("the start check", () => {
    it("accepts a released batch", async () => {
      const service = serviceWith([batch({ status: "RELEASED" })]);

      await expect(service.assertStartable("B-24187")).resolves.toBeUndefined();
    });

    it("accepts a weighing batch", async () => {
      const service = serviceWith([batch({ status: "WEIGHING" })]);

      await expect(service.assertStartable("B-24187")).resolves.toBeUndefined();
    });

    it("refuses a queued batch with 409 and the reason", async () => {
      const service = serviceWith([batch({ status: "QUEUED" })]);

      const error = await service.assertStartable("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error).toBeInstanceOf(AppError);
      expect(error?.code).toBe("BATCH_NOT_ELIGIBLE");
      expect(error?.status).toBe(409);
      expect(error?.details["reason"]).toBe("Not released");
    });

    it("refuses a weighed batch with 409", async () => {
      const service = serviceWith([batch({ status: "WEIGHED" })]);

      const error = await service.assertStartable("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.status).toBe(409);
      expect(error?.details["reason"]).toBe("Already weighed");
    });

    it("refuses a cancelled batch with 409", async () => {
      const service = serviceWith([batch({ status: "CANCELLED" })]);

      const error = await service.assertStartable("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.status).toBe(409);
      expect(error?.details["reason"]).toBe("Cancelled");
    });

    it("answers 404 for a batch the outside system does not know", async () => {
      const service = serviceWith([batch({ batchId: "B-1" })]);

      const error = await service.assertStartable("B-99999").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_NOT_FOUND");
      expect(error?.status).toBe(404);
    });
  });
});
