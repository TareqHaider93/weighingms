import { AppError, quantityFromMilligrams } from "@weighingms/shared";
import { Router } from "express";

import { principalOf, requireSession } from "../auth/auth-middleware";
import type { AuthService } from "../auth/auth-service";
import type { PrintJobService } from "./print-job-service";
import type { TicketSummary, TicketSummaryComponent } from "./ticket-types";

/**
 * `POST /tickets/print`, `POST /tickets/:batchId/retry`, `POST /tickets/:batchId/reprint` and
 * `GET /tickets/:batchId`.
 *
 * These are the routes the operator's UI drives (unit 011): it prints the ticket when the batch
 * completes, it presses Print again when the printer was down, and it asks for a replacement when the
 * ticket was lost. Every route needs a signed-in operator, because the session is what the print's
 * idempotency key is derived from.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function badRequest(reason: string): AppError {
  return new AppError("INVALID_TICKET_REQUEST", "The request is not valid", {
    status: 400,
    details: { reason },
  });
}

function readText(
  source: Record<string, unknown>,
  field: string,
  label: string,
): string {
  const value = source[field];
  if (typeof value !== "string" || value.trim() === "") {
    throw badRequest(`the ${label} is required`);
  }
  return value;
}

/** Reads one component of the summary out of the request body. */
function readComponent(entry: unknown, index: number): TicketSummaryComponent {
  const label = `component ${String(index + 1)}`;
  if (!isRecord(entry)) {
    throw badRequest(`${label} must be an object`);
  }
  const kind = entry["kind"];
  if (kind !== "DYE" && kind !== "AUXILIARY") {
    throw badRequest(`${label} needs a kind of DYE or AUXILIARY`);
  }
  const targetMg = entry["targetMg"];
  const actualMg = entry["actualMg"];
  if (!Number.isSafeInteger(targetMg) || (targetMg as number) < 0) {
    throw badRequest(`${label} needs a target weight in whole milligrams`);
  }
  if (!Number.isSafeInteger(actualMg) || (actualMg as number) < 0) {
    throw badRequest(`${label} needs an actual weight in whole milligrams`);
  }
  return {
    name: readText(entry, "name", `${label} name`),
    kind,
    targetMg: quantityFromMilligrams(targetMg as number),
    actualMg: quantityFromMilligrams(actualMg as number),
  };
}

/**
 * Reads the plain summary out of the request body.
 *
 * The summary is the ticket's only input, so the route reads it and hands it to the builder. The
 * override is optional; when it is there, it must say who authorised it.
 */
function readSummary(body: unknown): TicketSummary {
  if (!isRecord(body)) {
    throw badRequest("the body must be an object");
  }

  const entries = body["components"];
  if (!Array.isArray(entries) || entries.length === 0) {
    throw badRequest("the components are required");
  }

  const overrideEntry = body["override"];
  let override: TicketSummary["override"];
  if (overrideEntry !== undefined) {
    if (!isRecord(overrideEntry)) {
      throw badRequest("the override must be an object");
    }
    override = {
      reason: readText(overrideEntry, "reason", "override reason"),
      authorizedBy: readText(
        overrideEntry,
        "authorizedBy",
        "override authoriser",
      ),
    };
  }

  const batchStatus = body["batchStatus"];
  if (
    batchStatus !== undefined &&
    (typeof batchStatus !== "string" || batchStatus.trim() === "")
  ) {
    throw badRequest("the batch status must be text when it is given");
  }

  return {
    batchId: readText(body, "batchId", "batch id"),
    orderNumber: readText(body, "orderNumber", "order number"),
    machine: readText(body, "machine", "machine"),
    shade: readText(body, "shade", "shade"),
    date: readText(body, "date", "date"),
    operator: readText(body, "operator", "operator"),
    ...(batchStatus === undefined
      ? {}
      : { batchStatus: batchStatus as string }),
    components: entries.map(readComponent),
    ...(override === undefined ? {} : { override }),
  };
}

/** Reads the batch id out of the path. */
function readBatchId(value: unknown): string {
  if (typeof value !== "string" || value === "") {
    throw badRequest("the batch id is required");
  }
  return value;
}

export function createTicketRouter(
  service: PrintJobService,
  auth: Pick<AuthService, "authenticate">,
): Router {
  const router = Router();

  router.post("/print", requireSession(auth), async (req, res) => {
    const principal = principalOf(res);
    const summary = readSummary(req.body);
    const result = await service.print(summary, principal.sessionId);
    res.json(result);
  });

  router.post("/:batchId/retry", requireSession(auth), async (req, res) => {
    const principal = principalOf(res);
    const batchId = readBatchId(req.params["batchId"]);
    // The service raises the typed error when the batch has no print job.
    const result = await service.retry(batchId, principal.sessionId);
    res.json(result);
  });

  router.post("/:batchId/reprint", requireSession(auth), async (req, res) => {
    const principal = principalOf(res);
    const batchId = readBatchId(req.params["batchId"]);
    // The service raises the typed error when there is no printed ticket to replace.
    const result = await service.reprint(batchId, principal.sessionId);
    res.json(result);
  });

  router.get("/:batchId", requireSession(auth), async (req, res) => {
    const batchId = readBatchId(req.params["batchId"]);
    const printJobs = await service.listJobs(batchId);
    res.json({ batchId, printJobs });
  });

  return router;
}
