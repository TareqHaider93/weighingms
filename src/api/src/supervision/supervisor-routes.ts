import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { requireRole, requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type { SupervisorService } from "./supervisor-service";

/**
 * `GET /supervisor/progress` and `GET /supervisor/report`.
 *
 * These are the two supervisor-only views (FR-45, FR-46). They are **read-only**: there is no
 * route in this module that writes anything, weighs anything, or changes a batch.
 *
 * The guard is the audit route's guard, exactly: `requireSession` first, so a request without a
 * valid token is refused before any rule runs, and `requireRole("SUPERVISOR")` second, so an
 * **operator's** session is refused with 403 and never reaches the service. FR-42 says it: only
 * SUPERVISOR users can view supervisor screens.
 *
 * The operator's refusal is 403 and not 401 on purpose. The person is signed in at the station;
 * the screen must not treat a refused view as an expired session and send them back to the
 * sign-in.
 */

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

/** A required text value from the query string. */
function requiredTextParameter(value: unknown, name: string): string {
  const text = textParameter(value, name);
  if (text === undefined || text.trim() === "") {
    throw new AppError("VALIDATION_ERROR", `${name} is required`, {
      status: 400,
      details: { reason: `the ${name} is required` },
    });
  }
  return text.trim();
}

export function createSupervisorRouter(
  service: Pick<SupervisorService, "readProgress" | "readReport">,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  /**
   * The progress view: the batches in progress and the batches done, each with "n of N" and the
   * write-back's state.
   *
   * A station with no batch in progress answers with an empty list.
   */
  router.get(
    "/progress",
    requireSession(auth),
    requireRole("SUPERVISOR"),
    async (_req, res) => {
      const progress = await service.readProgress();
      res.json(progress);
    },
  );

  /**
   * The period report: the tolerance failures and the overrides of a date range.
   *
   * The two dates are required and are **inclusive local dates**: a range from the 1st to the 3rd
   * covers the whole of the 3rd, in the station's own time.
   */
  router.get(
    "/report",
    requireSession(auth),
    requireRole("SUPERVISOR"),
    async (req, res) => {
      const from = requiredTextParameter(req.query["from"], "from");
      const to = requiredTextParameter(req.query["to"], "to");

      const report = await service.readReport({ from, to });
      res.json(report);
    },
  );

  return router;
}
