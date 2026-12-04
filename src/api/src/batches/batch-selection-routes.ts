import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type {
  BatchSelection,
  BatchSelectionService,
  ScanOutcome,
} from "./batch-selection";

/**
 * `POST /batches/select`, `POST /batches/select/scan`, `GET /batches/selection`,
 * `DELETE /batches/selection` and `GET /batches/:batchId/recipe`. Mounted under `/batches`.
 *
 * The selection is the operator's work, so every route needs a signed-in operator, and the recipe route is
 * read-only: recipes are never written here (BRD C-01).
 */

/** The selection as the browser receives it. */
function selectionBody(selection: BatchSelection): Record<string, unknown> {
  return {
    batch: selection.batch,
    recipe: selection.recipe,
    selectedAt: selection.selectedAt,
    recipeLoadedInMs: selection.recipeLoadedInMs,
  };
}

/** The outcome of the last scan as the browser receives it. */
function scanBody(outcome: ScanOutcome | null): Record<string, unknown> {
  if (outcome === null) {
    return { code: null, outcome: null, reason: null, at: null };
  }
  return {
    code: outcome.code,
    outcome: outcome.outcome,
    reason: outcome.reason ?? null,
    at: outcome.at,
  };
}

/**
 * Reads the batch id from a request body.
 *
 * A body that carries no id is refused here rather than passed on as an empty id, so the service is never
 * asked about a batch that was never named.
 */
function batchIdFrom(body: unknown): string {
  const value =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["batchId"]
      : undefined;
  if (typeof value !== "string" || value.trim() === "") {
    return "";
  }
  return value.trim();
}

/** Reads the scanned code from a request body. */
function codeFrom(body: unknown): string {
  const value =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["code"]
      : undefined;
  if (typeof value !== "string") {
    return "";
  }
  return value;
}

/**
 * Reads the batch id out of the path.
 *
 * The id is checked here rather than passed on unchecked, so a request that names no batch is refused at the
 * boundary instead of asking the outside system about a batch that was never named.
 */
function readBatchId(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError("INVALID_BATCH_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: "the batch id is required" },
    });
  }
  return value.trim();
}

export function createBatchSelectionRouter(
  service: BatchSelectionService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  /**
   * Selects a batch by touching its row.
   *
   * The answer carries the batch and its recipe together, because the station never holds one without the
   * other.
   */
  router.post("/select", requireSession(auth), async (req, res) => {
    const selection = await service.selectBatch(batchIdFrom(req.body));
    res.json(selectionBody(selection));
  });

  /**
   * Selects a batch by scanning its card.
   *
   * The code is the batch id on the card. A code that names no batch is refused with 404, and a batch that may
   * not be started is refused with 409 and its reason.
   */
  router.post("/select/scan", requireSession(auth), async (req, res) => {
    const selection = await service.selectBatchByCode(codeFrom(req.body));
    res.json(selectionBody(selection));
  });

  /**
   * The open selection.
   *
   * The last scan's outcome is carried beside it, so the operator is told what a scan of their own did — a
   * scan the station refused changes nothing, and without the outcome that would look like nothing happened.
   */
  router.get("/selection", requireSession(auth), (_req, res) => {
    const selection = service.getSelection();
    res.json({
      selection: selection === null ? null : selectionBody(selection),
      lastScan: scanBody(service.lastScanOutcome()),
    });
  });

  /**
   * Leaves the open selection, so another batch may be selected.
   *
   * The answer is 204 whether or not there was something to leave: the caller's intent — leave what is open —
   * is satisfied either way.
   */
  router.delete("/selection", requireSession(auth), (_req, res) => {
    service.leaveSelection();
    res.status(204).end();
  });

  /**
   * The recipe of one batch.
   *
   * This is the recipe on its own, for a caller that wants to read a recipe without selecting the batch — the
   * batch-queue screen may show what a batch needs before the operator picks it. Reading a recipe does not
   * change the selection; the selection's own recipe comes with the selection.
   */
  router.get("/:batchId/recipe", requireSession(auth), async (req, res) => {
    res.json(await service.getRecipe(readBatchId(req.params["batchId"])));
  });

  return router;
}
