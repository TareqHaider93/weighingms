import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { requireRole, requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import type { AuditEventType } from "./audit-event";
import type { AuditService } from "./audit-service";

/** One optional text value from the query string. Repeated values (`a=1&a=2`) are not accepted. */
function textParameter(value: unknown, name: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new AppError("VALIDATION_ERROR", `${name} must be given once`, {
      status: 400,
    });
  }
  return value;
}

/**
 * `GET /` with `type`, `from`, `to` and `limit`. Mounted under `/audit`, supervisor only. There is deliberately no
 * route that changes or deletes an event. The service checks the values.
 */
export function createAuditRouter(
  auth: Pick<AuthService, "authenticate">,
  audit: Pick<AuditService, "query">,
): Router {
  const router = Router();

  router.get(
    "/",
    requireSession(auth),
    requireRole("SUPERVISOR"),
    async (req, res) => {
      const type = textParameter(req.query["type"], "type");
      const from = textParameter(req.query["from"], "from");
      const to = textParameter(req.query["to"], "to");
      const limit = textParameter(req.query["limit"], "limit");

      const events = await audit.query({
        ...(type === undefined ? {} : { type: type as AuditEventType }),
        ...(from === undefined ? {} : { from: new Date(from) }),
        ...(to === undefined ? {} : { to: new Date(to) }),
        ...(limit === undefined ? {} : { limit: Number(limit) }),
      });

      res.json({
        events: events.map(({ occurredAt, ...event }) => ({
          ...event,
          occurredAt: occurredAt.toISOString(),
        })),
      });
    },
  );

  return router;
}
