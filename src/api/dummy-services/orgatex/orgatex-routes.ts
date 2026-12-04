import { Router } from "express";

import { DummyError } from "../dummy-error";
import type { OrgatexState } from "../state";
import type { StatusTarget } from "./batch-store";
import { parseConsumptionRequest } from "./consumption-request";
import type { OrgatexBatch } from "./seed-data";

function toBatchSummary(batch: OrgatexBatch) {
  return {
    batchId: batch.batchId,
    orderNumber: batch.orderNumber,
    machine: batch.machine,
    fabric: batch.fabric,
    shade: batch.shade,
    componentCount: batch.components.length,
    status: batch.status,
  };
}

function parseStatusTarget(body: unknown): StatusTarget {
  const status =
    typeof body === "object" && body !== null && "status" in body
      ? body.status
      : undefined;
  if (status !== "WEIGHING" && status !== "WEIGHED") {
    throw new DummyError(
      400,
      "INVALID_STATUS",
      "The status must be WEIGHING or WEIGHED",
    );
  }
  return status;
}

/**
 * The training contract of the dummy OrgaTEX, mounted under `/api`. The status update and the consumption read-back
 * are proposed contracts (UQ-9), added so the write-back can be demonstrated.
 */
export function createOrgatexRouter({
  batches,
  consumptions,
}: OrgatexState): Router {
  const router = Router();

  /**
   * A faulted dummy OrgaTEX answers with a failure on every path that touches it. Serving the
   * stale batches would let the station keep working on data it can no longer trust.
   */
  function requireAvailable(): void {
    if (!batches.isAvailable()) {
      throw new DummyError(
        503,
        "ORGTEX_UNAVAILABLE",
        "The OrgaTEX is unavailable",
      );
    }
  }

  function requireBatch(batchId: string): OrgatexBatch {
    const batch = batches.find(batchId);
    if (batch === undefined) {
      throw new DummyError(
        404,
        "BATCH_NOT_FOUND",
        `Batch ${batchId} does not exist`,
      );
    }
    return batch;
  }

  router.get("/batches", (_req, res) => {
    requireAvailable();
    res.json({ batches: batches.list().map(toBatchSummary) });
  });

  router.get("/batches/:batchId", (req, res) => {
    requireAvailable();
    res.json(toBatchSummary(requireBatch(req.params.batchId)));
  });

  router.get("/batches/:batchId/recipe", (req, res) => {
    requireAvailable();
    const batch = requireBatch(req.params.batchId);
    res.json({
      batchId: batch.batchId,
      shade: batch.shade,
      components: batch.components,
    });
  });

  router.post("/batches/:batchId/consumption", (req, res) => {
    requireAvailable();
    const batch = requireBatch(req.params.batchId);
    const idempotencyKey = req.header("Idempotency-Key")?.trim() ?? "";
    if (idempotencyKey === "") {
      throw new DummyError(
        400,
        "IDEMPOTENCY_KEY_REQUIRED",
        "The Idempotency-Key header is required",
      );
    }
    const components = parseConsumptionRequest(
      req.body,
      batch.components.map((component) => component.code),
    );

    const result = consumptions.save({
      batchId: batch.batchId,
      idempotencyKey,
      components,
    });
    if (result.outcome === "conflict") {
      throw new DummyError(
        409,
        "CONSUMPTION_ALREADY_RECORDED",
        `Batch ${batch.batchId} already has consumption recorded under another idempotency key`,
      );
    }

    const isReplay = result.outcome === "replayed";
    res.setHeader("Idempotent-Replayed", String(isReplay));
    res.status(isReplay ? 200 : 201).json(result.record);
  });

  router.get("/batches/:batchId/consumption", (req, res) => {
    requireAvailable();
    const batch = requireBatch(req.params.batchId);
    const record = consumptions.find(batch.batchId);
    if (record === undefined) {
      throw new DummyError(
        404,
        "CONSUMPTION_NOT_FOUND",
        `Batch ${batch.batchId} has no consumption recorded`,
      );
    }
    res.json(record);
  });

  router.patch("/batches/:batchId/status", (req, res) => {
    requireAvailable();
    const batch = requireBatch(req.params.batchId);
    const target = parseStatusTarget(req.body);

    const change = batches.changeStatus(batch, target);
    if (change.outcome === "rejected") {
      throw new DummyError(
        409,
        "INVALID_STATUS_TRANSITION",
        `Batch ${batch.batchId} is ${change.previousStatus} and cannot move to ${target}`,
      );
    }
    res.json({
      batchId: batch.batchId,
      status: batch.status,
      previousStatus: change.previousStatus,
    });
  });

  return router;
}
