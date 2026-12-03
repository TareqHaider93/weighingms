import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import type { BatchQueueService } from "./batch-queue-service";

/**
 * `GET /batches` for any signed-in operator. Mounted under `/batches`.
 *
 * The queue is the operator's work list, so it needs a signed-in operator, and it is read-only: it changes
 * nothing in OrgaTEX and nothing in the database.
 */
export function createBatchQueueRouter(
  service: BatchQueueService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  router.get("/", requireSession(auth), async (_req, res) => {
    const queue = await service.listBatches();
    res.json(queue);
  });

  return router;
}
