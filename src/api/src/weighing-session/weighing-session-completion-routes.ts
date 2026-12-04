import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type { WeighingSessionCompletionService } from "./weighing-session-completion-service";

/**
 * `POST /weighing-session/sessions/:sessionId/complete`,
 * `GET /weighing-session/sessions/:sessionId/summary` and
 * `GET /weighing-session/batches/:batchId/summary`.
 *
 * These are the routes of the completion and of the summary (FR-30, FR-31, FR-32). The completion
 * is a write; the two summaries are reads, and they read the **stored records**, so a finished
 * batch can be opened again long after the session was closed.
 *
 * Every route is behind the session guard, so a request without a valid token is refused before any
 * rule runs.
 *
 * There is deliberately **no** route here that weighs anything: the summary of a completed batch is
 * a read-only view, and nothing can be weighed from it.
 */

/**
 * Reads an id out of the path.
 *
 * The id is checked here rather than passed on unchecked, so a request that names no session or no
 * batch is refused at the boundary.
 */
function readId(value: unknown, what: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: `the ${what} id is required` },
    });
  }
  return value.trim();
}

export function createWeighingSessionCompletionRouter(
  service: WeighingSessionCompletionService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  /**
   * Completes the session.
   *
   * The session becomes `COMPLETED`, the consumption is posted, the batch's status is advanced to
   * `WEIGHED` and the ticket is printed. The answer carries the summary, the write-back's state
   * and the print's state, so the operator sees at once what happened and what is still pending.
   */
  router.post(
    "/sessions/:sessionId/complete",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const outcome = await service.completeSession(sessionId);
      res.json({
        session: outcome.session,
        summary: outcome.summary,
        writeback: outcome.writeback,
        print: outcome.print,
      });
    },
  );

  /**
   * The summary of a completed session.
   *
   * It is read from the stored records, so it is the same after a restart of the application.
   */
  router.get(
    "/sessions/:sessionId/summary",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const summary = await service.getSummary(sessionId);
      res.json(summary);
    },
  );

  /**
   * The summary of a completed batch.
   *
   * A `WEIGHED` batch opened from the queue opens this. The summary is found through the records
   * of the batch, so it works for a batch the reader has never opened a session for.
   */
  router.get(
    "/batches/:batchId/summary",
    requireSession(auth),
    async (req, res) => {
      const batchId = readId(req.params["batchId"], "batch");
      const summary = await service.getBatchSummary(batchId);
      res.json(summary);
    },
  );

  return router;
}
