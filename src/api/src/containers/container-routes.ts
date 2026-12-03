import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import type { ContainerService } from "./container-service";

const MAX_LENGTH = 128;

/** `GET /:idOrTag` for any signed-in user. Mounted under `/containers`. */
export function createContainerRouter(
  service: ContainerService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  router.get("/:idOrTag", requireSession(auth), async (req, res) => {
    const idOrTag = req.params["idOrTag"];
    if (
      typeof idOrTag !== "string" ||
      idOrTag.length === 0 ||
      idOrTag.length > MAX_LENGTH
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "The container id or tag must be text of 1 to 128 characters",
        { status: 400 },
      );
    }
    const { containerId, type, tag, tareMg } = await service.lookup(idOrTag);
    res.json({ containerId, type, tag, tareMg });
  });

  return router;
}
