import {
  AppError,
  createScaleProfile,
  type WeightResult,
} from "@weighingms/shared";
import { Router } from "express";

import { principalOf, requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import type { ConfirmationGate } from "./confirmation-gate";
import type { ScaleService, WeighingContext } from "./scale-service";
import type { ScaleReading } from "./scale-types";

/**
 * `GET /scales`, `GET /scales/:scaleId/weight`, `GET /scales/:scaleId/stream`,
 * `POST /scales/:scaleId/tare`, `GET /scales/:scaleId/status`,
 * `GET /scales/:scaleId/confirmation-gate` and `POST /scales/:scaleId/confirmation-attempt`.
 * Mounted under `/scales`.
 *
 * These are the routes the operator's UI drives (unit 011): it lists the scales, it watches the live
 * weight of the selected one, it presses Re-tare, and it asks whether the weighing may be
 * confirmed. Every route needs a signed-in operator.
 *
 * The live weight travels as server-sent events. The stream is one-way — the scale pushes readings
 * and the browser never sends anything back on it — so the connection stays open and each reading
 * is written as it arrives, which is what keeps the displayed weight inside the 200 ms bound.
 */

const MAX_LENGTH = 128;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function badRequest(reason: string): AppError {
  return new AppError("INVALID_SCALE_REQUEST", "The request is not valid", {
    status: 400,
    details: { reason },
  });
}

/** Reads the scale id out of the path. */
function readScaleId(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_LENGTH
  ) {
    throw badRequest("the scale id is required");
  }
  return value;
}

/** Reads a whole number of milligrams out of a body field. */
function readMilligrams(value: unknown, field: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw badRequest(`${field} must be a whole number of milligrams`);
  }
  return value as number;
}

/**
 * Reads a whole number of milligrams out of a query parameter.
 *
 * A query value is always text, so it is parsed and then held to the same rule as a body field: a
 * whole number of milligrams, zero or more. A value that is not a whole number is refused rather
 * than rounded, because a rounded weight is a wrong weight.
 */
function readQueryMilligrams(value: unknown, field: string): number {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    throw badRequest(`${field} must be a whole number of milligrams`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw badRequest(`${field} must be a whole number of milligrams`);
  }
  return parsed;
}

/**
 * Reads the weighing context out of the request body: the target, the tolerance and the scale's
 * own profile, which the classifier needs for its resolution.
 *
 * The target is the caller's business — the weighing session owns it — so the adapter never sees
 * it. Without a context the station still answers with the reading, and the classification is
 * simply absent.
 *
 * The weighing context is read from the request body. A body is used for the POST routes; the GET
 * routes take theirs from the query string, because a GET with a body is not something every
 * client sends.
 */
function readContext(body: unknown): WeighingContext | undefined {
  if (body === undefined || body === null) {
    return undefined;
  }
  if (!isRecord(body)) {
    throw badRequest("the body must be an object");
  }
  const target = body["target"];
  const tolerance = body["tolerance"];
  const scale = body["scale"];
  if (target === undefined && tolerance === undefined) {
    return undefined;
  }
  if (!isRecord(scale)) {
    throw badRequest("the scale profile is required to classify a reading");
  }
  const displayDecimals = scale["displayDecimals"];
  if (
    !Number.isInteger(displayDecimals) ||
    (displayDecimals as number) < 0 ||
    (displayDecimals as number) > 6
  ) {
    throw badRequest("displayDecimals must be a whole number from 0 to 6");
  }
  const name = scale["name"];
  return {
    targetMg: readMilligrams(target, "target"),
    toleranceMg: readMilligrams(tolerance, "tolerance"),
    scale: createScaleProfile({
      id: readScaleId(scale["id"]),
      name: typeof name === "string" && name !== "" ? name : "Scale",
      capacityMg: readMilligrams(scale["capacity"], "capacity"),
      resolutionMg: readMilligrams(scale["resolution"], "resolution"),
      displayDecimals: displayDecimals as number,
    }),
  };
}

/**
 * Reads the weighing context out of the query string.
 *
 * The GET routes carry their target here, because the browser's `EventSource` cannot send a body
 * and a GET with a body is not something every client sends. The names are the same as in the body
 * — `target`, `tolerance` and the scale's own numbers — so the two routes read alike.
 */
function readQueryContext(
  query: unknown,
  scaleId: string,
): WeighingContext | undefined {
  if (!isRecord(query)) {
    return undefined;
  }
  const target = query["target"];
  const tolerance = query["tolerance"];
  if (target === undefined && tolerance === undefined) {
    return undefined;
  }
  const capacity = query["capacity"];
  const resolution = query["resolution"];
  const displayDecimals = query["displayDecimals"];
  if (
    typeof displayDecimals !== "string" ||
    !/^\d+$/.test(displayDecimals) ||
    Number(displayDecimals) > 6
  ) {
    throw badRequest("displayDecimals must be a whole number from 0 to 6");
  }
  return {
    targetMg: readQueryMilligrams(target, "target"),
    toleranceMg: readQueryMilligrams(tolerance, "tolerance"),
    scale: createScaleProfile({
      // The scale in the path is the scale the reading came from; the query's own scale id is not
      // consulted, so a caller cannot classify a reading against another scale's resolution.
      id: scaleId,
      name: "Scale",
      capacityMg: readQueryMilligrams(capacity, "capacity"),
      resolutionMg: readQueryMilligrams(resolution, "resolution"),
      displayDecimals: Number(displayDecimals),
    }),
  };
}

/** The reading as the browser receives it, with its classification when there is a target. */
function readingBody(
  reading: ScaleReading,
  result: WeightResult | null,
  lagMs: number,
): Record<string, unknown> {
  return {
    scaleId: reading.scaleId,
    grossMg: reading.grossMg,
    netMg: reading.netMg,
    tareMg: reading.tareMg,
    isStable: reading.isStable,
    readAt: reading.readAt,
    lagMs,
    ...(result === null
      ? {}
      : {
          classification: result.classification,
          hints: result.hints,
          surplus: result.surplus,
        }),
  };
}

/**
 * The gate as the browser receives it.
 *
 * The reasons are the machine-readable part and the message is what the operator reads. The message
 * is empty when the confirmation may go ahead.
 */
function gateBody(gate: ConfirmationGate): Record<string, unknown> {
  return {
    scaleId: gate.scaleId,
    canConfirm: gate.canConfirm,
    reasons: gate.reasons,
    message: gate.message,
  };
}

export function createScaleRouter(
  service: ScaleService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  router.get("/", requireSession(auth), async (_req, res) => {
    const scales = await service.listScales();
    res.json({ scales });
  });

  router.get("/:scaleId/weight", requireSession(auth), async (req, res) => {
    const scaleId = readScaleId(req.params["scaleId"]);
    const context = readQueryContext(req.query, scaleId);
    const view = await service.getReading(scaleId, context);
    res.json(readingBody(view.reading, view.result, view.lagMs));
  });

  router.get("/:scaleId/stream", requireSession(auth), async (req, res) => {
    const scaleId = readScaleId(req.params["scaleId"]);
    const context = readQueryContext(req.query, scaleId);

    res.status(200);
    res.setHeader("content-type", "text/event-stream");
    res.setHeader("cache-control", "no-cache");
    res.setHeader("connection", "keep-alive");
    // The browser's EventSource reconnects on its own after a dropped connection; without this the
    // proxy in front of the station may hold the response instead of letting it through.
    res.flushHeaders?.();

    const unsubscribe = service.stream.subscribe(
      scaleId,
      (streamed) => {
        // The service is told what the stream saw, so the two-second availability rule can judge
        // the scale from the same stream the browser is watching.
        service.observeReading(scaleId, streamed.reading);
        // The classifier is the service's, so a streamed reading and a fetched reading are judged by
        // the same code against the same target.
        const result = service.classifyReading(streamed.reading, context);
        res.write(
          `data: ${JSON.stringify(readingBody(streamed.reading, result, streamed.lagMs))}\n\n`,
        );
      },
      (error) => {
        // The silence clock keeps running from the last good reading, so the scale becomes
        // unavailable two seconds after it stopped answering.
        service.observeFailure(scaleId);
        // The device's failure is reported as an event rather than a broken connection, so the
        // browser can show "scale unavailable" and keep the stream open.
        const code =
          error instanceof AppError ? error.code : "SCALE_UNAVAILABLE";
        res.write(`event: error\ndata: ${JSON.stringify({ code })}\n\n`);
      },
    );

    // The connection is closed when the browser goes away; the poll stops with it.
    req.on("close", () => {
      unsubscribe();
    });
  });

  router.post("/:scaleId/tare", requireSession(auth), async (req, res) => {
    const scaleId = readScaleId(req.params["scaleId"]);
    const context = readContext(req.body);
    const outcome = await service.tare(scaleId, context);
    res.json({
      scaleId: outcome.scaleId,
      grossMg: outcome.reading.grossMg,
      netMg: outcome.reading.netMg,
      tareMg: outcome.tareMg,
      isStable: outcome.reading.isStable,
      readAt: outcome.reading.readAt,
      ...(outcome.result === null
        ? {}
        : {
            classification: outcome.result.classification,
            hints: outcome.result.hints,
            surplus: outcome.result.surplus,
          }),
    });
  });

  router.get("/:scaleId/status", requireSession(auth), async (req, res) => {
    const scaleId = readScaleId(req.params["scaleId"]);
    const status = await service.getStatus(scaleId);
    res.json({ ...status });
  });

  router.get(
    "/:scaleId/confirmation-gate",
    requireSession(auth),
    async (req, res) => {
      const scaleId = readScaleId(req.params["scaleId"]);
      const context = readQueryContext(req.query, scaleId);
      const gate = await service.getConfirmationGate(scaleId, context);
      res.json(gateBody(gate));
    },
  );

  router.post(
    "/:scaleId/confirmation-attempt",
    requireSession(auth),
    async (req, res) => {
      const principal = principalOf(res);
      const scaleId = readScaleId(req.params["scaleId"]);
      const context = readContext(req.body);
      const gate = await service.attemptConfirmation(
        scaleId,
        { actorId: principal.operatorId, sessionId: principal.sessionId },
        context,
      );
      res.json(gateBody(gate));
    },
  );

  return router;
}
