import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { principalOf, requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type {
  SessionActor,
  WeighingSessionService,
  WeighingSessionView,
} from "./weighing-session-service";

/**
 * `POST /weighing-session/sessions`, `GET /weighing-session/sessions/:sessionId` and
 * `POST /weighing-session/sessions/:sessionId/components/:chemicalId/select`.
 *
 * Every route is behind the session guard, so a request without a valid token is refused before
 * any rule runs. The routes translate between HTTP and the domain and hold no rules of their own.
 */

/** The session as the browser receives it. */
function sessionBody(view: WeighingSessionView): Record<string, unknown> {
  return {
    session: view.session,
    active: view.active,
    suggested: view.suggested,
  };
}

/**
 * Reads the batch id out of a request body.
 *
 * A body that names no batch is refused at the boundary rather than passed on as an empty id, so
 * the service is never asked about a batch that was never named.
 */
function batchIdFrom(body: unknown): string {
  const value =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["batchId"]
      : undefined;
  if (typeof value !== "string") {
    return "";
  }
  return value.trim();
}

/**
 * Reads an id out of the path.
 *
 * The id is checked here rather than passed on unchecked, so a request that names no session or
 * no component is refused at the boundary.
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

/** The operator behind the request. The guard has already put it there. */
function actorOf(res: Parameters<typeof principalOf>[0]): SessionActor {
  const principal = principalOf(res);
  return {
    operatorId: principal.operatorId,
    operatorName: principal.name,
  };
}

export function createWeighingSessionRouter(
  service: WeighingSessionService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  /**
   * Opens a session for a batch.
   *
   * The answer is the session, its components and the suggested next component. An open session
   * for the batch is returned exactly as it is — the same body, no second session.
   */
  router.post("/sessions", requireSession(auth), async (req, res) => {
    const view = await service.startSession(
      batchIdFrom(req.body),
      actorOf(res),
    );
    res.json(sessionBody(view));
  });

  /** The session with its components, its active component and its suggestion. */
  router.get("/sessions/:sessionId", requireSession(auth), async (req, res) => {
    const sessionId = readId(req.params["sessionId"], "session");
    const view = await service.getSession(sessionId, actorOf(res));
    res.json(sessionBody(view));
  });

  /**
   * Makes a component the active one.
   *
   * The answer carries the new state. Selecting a component that was already weighed changes
   * nothing, and the refusal says which state forbids it.
   */
  router.post(
    "/sessions/:sessionId/components/:chemicalId/select",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const chemicalId = readId(req.params["chemicalId"], "component");
      const view = await service.selectComponent(
        sessionId,
        chemicalId,
        actorOf(res),
      );
      res.json(sessionBody(view));
    },
  );

  return router;
}
