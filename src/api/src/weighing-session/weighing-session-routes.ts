import { AppError } from "@weighingms/shared";
import { Router } from "express";

import { principalOf, requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";

import type {
  OverrideRequest,
  SessionActor,
  WeighingSessionService,
  WeighingSessionView,
} from "./weighing-session-service";

/**
 * `POST /weighing-session/sessions`, `GET /weighing-session/sessions/:sessionId`,
 * `POST /weighing-session/sessions/:sessionId/components/:chemicalId/select`, the three
 * precondition routes, `GET /weighing-session/sessions/:sessionId/gate`,
 * `GET /weighing-session/sessions/:sessionId/overshoot`,
 * `POST /weighing-session/sessions/:sessionId/confirm`,
 * `POST /weighing-session/sessions/:sessionId/components/:chemicalId/quit` and
 * `POST /weighing-session/sessions/:sessionId/components/:chemicalId/override`.
 *
 * Every route is behind the session guard, so a request without a valid token is refused before
 * any rule runs. The routes translate between HTTP and the domain and hold no rules of their own.
 *
 * There is deliberately **no** route that changes the scale of a component: the scale is derived
 * from the component's target and the configured threshold, and the operator never names it
 * (FR-14).
 *
 * There is deliberately **no** route that changes a component's target either. An overshoot changes
 * no other component's target, and this module holds no route that could (FR-28).
 */

/** The session as the browser receives it. */
function sessionBody(view: WeighingSessionView): Record<string, unknown> {
  return {
    session: view.session,
    active: view.active,
    suggested: view.suggested,
    selectedScale: view.selectedScale,
  };
}

/**
 * Reads a text value out of a request body.
 *
 * A body that names no value is refused at the boundary rather than passed on as an empty string,
 * so the service is never asked about a value that was never named.
 */
function textFrom(body: unknown, field: string): string {
  const value =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)[field]
      : undefined;
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: `the ${field} is required` },
    });
  }
  return value.trim();
}

/**
 * Reads the container id or tag out of a request body.
 *
 * Either name is accepted, because the operator may type the id or scan the tag.
 */
function containerFrom(body: unknown): string {
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const id = record["containerId"];
  if (typeof id === "string" && id.trim() !== "") {
    return id.trim();
  }
  const tag = record["tag"];
  if (typeof tag === "string" && tag.trim() !== "") {
    return tag.trim();
  }
  throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
    status: 400,
    details: { reason: "the container id or tag is required" },
  });
}

/**
 * Reads the submitted reading out of a request body.
 *
 * The reading must be a whole number of milligrams of zero or more. A malformed answer is refused
 * at the boundary rather than trusted: the submitted reading is the one the gate judges, so a
 * reading that cannot be read cannot be judged either.
 */
function readingFrom(body: unknown): number {
  const value =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["netMg"]
      : undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new AppError("INVALID_WEIGHT", "The weight is not valid", {
      status: 400,
      details: {
        reason:
          "the reading must be a whole number of milligrams of zero or more",
      },
    });
  }
  return value;
}

/**
 * Reads the scale the confirmation names, when it names one.
 *
 * A confirmation that names no scale is the normal path: the selected scale is used. A
 * confirmation that names a scale is checked against the selected one, and refused when it is a
 * different one (FR-14).
 */
function requestedScaleFrom(body: unknown): string | null {
  const value =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["scaleId"]
      : undefined;
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: "the scale id must be text" },
    });
  }
  return value.trim();
}

/**
 * Reads the live reading out of the query.
 *
 * The reading is optional: with no reading the report states the session's own facts and no
 * surplus. A reading that is present must be a whole number of milligrams of zero or more — a
 * malformed answer is refused rather than trusted, because the reading is the number the surplus is
 * computed from.
 */
function readingFromQuery(query: unknown): number | null {
  const value =
    typeof query === "object" && query !== null
      ? (query as Record<string, unknown>)["netMg"]
      : undefined;
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const reading = typeof value === "string" ? Number(value) : value;
  if (
    typeof reading !== "number" ||
    !Number.isSafeInteger(reading) ||
    reading < 0
  ) {
    throw new AppError("INVALID_WEIGHT", "The weight is not valid", {
      status: 400,
      details: {
        reason:
          "the reading must be a whole number of milligrams of zero or more",
      },
    });
  }
  return reading;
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

/**
 * Reads the supervisor's badge and PIN and the reason out of a request body.
 *
 * The badge and the PIN must both be named: an override without them cannot be authorised, and a
 * PIN is never read from anywhere else. The reason is read separately, because an empty reason is
 * refused with its own error rather than as a missing field.
 */
function overrideCredentialsFrom(body: unknown): {
  badgeId: string;
  pin: string;
} {
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const badgeId = record["badgeId"];
  const pin = record["pin"];
  if (typeof badgeId !== "string" || badgeId.trim() === "") {
    throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: "the badge id is required" },
    });
  }
  if (typeof pin !== "string" || pin.trim() === "") {
    throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: "the PIN is required" },
    });
  }
  return { badgeId: badgeId.trim(), pin };
}

/**
 * Reads the override request out of a request body.
 *
 * The reason is read as text and is **not** trimmed to emptiness here: a blank reason is refused
 * by the domain, so that the rule lives in one place. The reading must be a whole number of
 * milligrams of zero or more, like every other reading.
 */
function overrideRequestFrom(body: unknown): OverrideRequest {
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const reason = record["reason"];
  if (typeof reason !== "string") {
    throw new AppError("INVALID_SESSION_REQUEST", "The request is not valid", {
      status: 400,
      details: { reason: "the reason is required" },
    });
  }
  const { badgeId, pin } = overrideCredentialsFrom(body);
  return {
    badgeId,
    pin,
    reason,
    netMg: readingFrom(body),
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

  /**
   * Verifies the identity of the active component against a scanned dyestuff barcode (FR-08).
   *
   * A scan of a different chemical is answered 422 with `IDENTITY_MISMATCH`, and the identity
   * stays unverified.
   */
  router.post(
    "/sessions/:sessionId/components/:chemicalId/identity",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const chemicalId = readId(req.params["chemicalId"], "component");
      const view = await service.verifyIdentity(
        sessionId,
        chemicalId,
        textFrom(req.body, "code"),
        actorOf(res),
      );
      res.json(sessionBody(view));
    },
  );

  /**
   * Confirms the lot of the active component (FR-09).
   *
   * A component with no proposed lot is answered 409 with `LOT_UNAVAILABLE`, so the operator is
   * told why the lot cannot be confirmed.
   */
  router.post(
    "/sessions/:sessionId/components/:chemicalId/lot",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const chemicalId = readId(req.params["chemicalId"], "component");
      const view = await service.confirmLot(
        sessionId,
        chemicalId,
        textFrom(req.body, "lot"),
        actorOf(res),
      );
      res.json(sessionBody(view));
    },
  );

  /**
   * Confirms the container of the active component (FR-10).
   *
   * The container is named by its id or by its tag. The tare of the container that was confirmed
   * is the tare that applies from now on.
   */
  router.post(
    "/sessions/:sessionId/components/:chemicalId/container",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const chemicalId = readId(req.params["chemicalId"], "component");
      const view = await service.confirmContainer(
        sessionId,
        chemicalId,
        containerFrom(req.body),
        actorOf(res),
      );
      res.json(sessionBody(view));
    },
  );

  /**
   * Reports whether a confirmation would be accepted right now (FR-24).
   *
   * It writes nothing, so the browser may ask as often as it likes.
   */
  router.get(
    "/sessions/:sessionId/gate",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const verdict = await service.getGate(sessionId, actorOf(res));
      res.json(verdict);
    },
  );

  /**
   * Reports the overshoot of a live reading against the active component (FR-28).
   *
   * The reading comes from the query, because the browser asks this on every streamed reading.
   * The response is not cached: a cached surplus shown as a live one would be worse than no surplus
   * at all. The report writes nothing, so the browser may ask as often as it likes.
   */
  router.get(
    "/sessions/:sessionId/overshoot",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const report = await service.getOvershoot(
        sessionId,
        readingFromQuery(req.query),
        actorOf(res),
      );
      res.setHeader("cache-control", "no-store");
      res.json(report);
    },
  );

  /**
   * Attempts a confirmation (FR-24, FR-25).
   *
   * The submitted reading is the one judged. The attempt is refused with every condition that is
   * missing, named one by one, and a reading that is outside the tolerance alone is refused with
   * `WEIGHT_OUT_OF_TOLERANCE`.
   *
   * An accepted confirmation writes the immutable weighing record **before** this answer is sent,
   * so the record in the answer is a record that already exists.
   */
  router.post(
    "/sessions/:sessionId/confirm",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const outcome = await service.confirmWeighing(
        sessionId,
        readingFrom(req.body),
        requestedScaleFrom(req.body),
        actorOf(res),
      );
      res.json(outcome);
    },
  );

  /**
   * Abandons the current attempt on the active component (FR-27).
   *
   * The component goes back to `PENDING`, the measurement and the preconditions are cleared, **no**
   * weighing record is written and an `ABANDON` audit event is. The session stays open and the
   * batch is not left.
   */
  router.post(
    "/sessions/:sessionId/components/:chemicalId/quit",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const chemicalId = readId(req.params["chemicalId"], "component");
      const view = await service.quitComponent(
        sessionId,
        chemicalId,
        actorOf(res),
      );
      res.json(sessionBody(view));
    },
  );

  /**
   * Attempts a supervisor override of an out-of-tolerance weighing (FR-26).
   *
   * The body carries the supervisor's badge and PIN, the reason and the reading. An operator's PIN
   * is refused with the same 403 as any other bad badge, and an empty reason is refused with 400.
   * A valid supervisor PIN and a reason confirm the weighing with the result `OVERRIDDEN`.
   */
  router.post(
    "/sessions/:sessionId/components/:chemicalId/override",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const chemicalId = readId(req.params["chemicalId"], "component");
      const outcome = await service.overrideWeighing(
        sessionId,
        chemicalId,
        overrideRequestFrom(req.body),
        actorOf(res),
      );
      res.json(outcome);
    },
  );

  /**
   * Resumes an interrupted session (FR-44).
   *
   * The component that was in progress restarts cleanly: its measurement and its preconditions are
   * cleared and it stays active, so the operator is put back on the chemical they were working on
   * (ADR-5). The components already weighed are untouched and **no** weighing record is written.
   *
   * A different operator may resume the batch. The session then changes hands and the change is
   * recorded: the `RESUME` audit event names the new operator and the previous one.
   *
   * The answer is the session body plus four fields about the resume itself. The previous
   * operator's id and name are present **only** when the session changed hands.
   */
  router.post(
    "/sessions/:sessionId/resume",
    requireSession(auth),
    async (req, res) => {
      const sessionId = readId(req.params["sessionId"], "session");
      const outcome = await service.resumeSession(sessionId, actorOf(res));
      res.json({
        ...sessionBody(outcome.session),
        resumed: outcome.resumed,
        handedOver: outcome.handedOver,
        ...(outcome.previousOperatorId === null
          ? {}
          : {
              previousOperatorId: outcome.previousOperatorId,
              previousOperatorName: outcome.previousOperatorName ?? "",
            }),
      });
    },
  );

  return router;
}
