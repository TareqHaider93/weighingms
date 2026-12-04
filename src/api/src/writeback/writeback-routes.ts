import { AppError, quantityFromMilligrams } from "@weighingms/shared";
import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import { principalOf } from "../auth/auth-middleware";
import type { OrgatexBatchState } from "../orgatex/orgatex-write-types";
import type { OrgatexComponentKind } from "../orgatex/orgatex-types";
import type { WritebackService } from "./writeback-service";
import type { WeighedComponent } from "./writeback-types";

/**
 * `POST /writeback/consumption`, `POST /writeback/batches/:batchId/retry`,
 * `GET /writeback/pending` and `PATCH /writeback/batches/:batchId/status`.
 *
 * These are the routes the operator's UI drives (unit 011): it posts the weighing when the batch
 * completes, it asks what the write-back's state is, and it presses Retry when the write-back is
 * pending. Every route needs a signed-in operator, because the session is what the idempotency
 * key is derived from.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function badRequest(reason: string): AppError {
  return new AppError("INVALID_WRITEBACK_REQUEST", "The request is not valid", {
    status: 400,
    details: { reason },
  });
}

/** Reads the batch id and the components of a consumption posting out of the request body. */
function readPosting(body: unknown): {
  batchId: string;
  components: WeighedComponent[];
} {
  if (!isRecord(body)) {
    throw badRequest("the body must be an object");
  }
  const batchId = body["batchId"];
  if (typeof batchId !== "string" || batchId === "") {
    throw badRequest("the batchId is required");
  }
  const entries = body["components"];
  if (!Array.isArray(entries) || entries.length === 0) {
    throw badRequest("the components are required");
  }

  const components = entries.map((entry: unknown, index: number) => {
    const label = `component ${String(index + 1)}`;
    if (!isRecord(entry)) {
      throw badRequest(`${label} must be an object`);
    }
    const code = entry["code"];
    if (typeof code !== "string" || code === "") {
      throw badRequest(`${label} needs a code`);
    }
    const kind = entry["kind"];
    if (kind !== "DYE" && kind !== "AUXILIARY") {
      throw badRequest(`${label} needs a kind of DYE or AUXILIARY`);
    }
    const componentKind: OrgatexComponentKind = kind;
    const actualMg = entry["actualMg"];
    if (!Number.isSafeInteger(actualMg) || (actualMg as number) < 0) {
      throw badRequest(`${label} needs an actual weight in whole milligrams`);
    }
    return {
      code,
      kind: componentKind,
      actualMg: quantityFromMilligrams(actualMg as number),
    };
  });

  return { batchId, components };
}

/** Reads the status the station writes. The outside system owns every other state. */
function readStatus(body: unknown): OrgatexBatchState {
  if (!isRecord(body)) {
    throw badRequest("the body must be an object");
  }
  const status = body["status"];
  if (status !== "WEIGHING" && status !== "WEIGHED") {
    throw badRequest("the status must be WEIGHING or WEIGHED");
  }
  return status;
}

/** Reads the batch id out of the path. */
function readBatchId(value: unknown): string {
  if (typeof value !== "string" || value === "") {
    throw badRequest("the batch id is required");
  }
  return value;
}

export function createWritebackRouter(
  service: WritebackService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  router.post("/consumption", requireSession(auth), async (req, res) => {
    const principal = principalOf(res);
    const posting = readPosting(req.body);
    const result = await service.postConsumption(principal.sessionId, posting);
    res.json(result);
  });

  router.post(
    "/batches/:batchId/retry",
    requireSession(auth),
    async (req, res) => {
      const batchId = readBatchId(req.params["batchId"]);
      // The service raises the typed error when the batch has no pending write-back.
      const result = await service.retryPending(batchId);
      res.json(result);
    },
  );

  router.get("/pending", requireSession(auth), async (_req, res) => {
    const pending = await service.listPending();
    res.json({ pending });
  });

  router.patch(
    "/batches/:batchId/status",
    requireSession(auth),
    async (req, res) => {
      const batchId = readBatchId(req.params["batchId"]);
      const status = readStatus(req.body);
      await service.updateBatchStatus(batchId, status);
      res.json({ batchId, status });
    },
  );

  return router;
}
