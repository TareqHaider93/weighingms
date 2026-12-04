import {
  AppError,
  isAppError,
  quantityFromMilligrams,
  type Quantity,
} from "@weighingms/shared";
import type { Logger } from "pino";

import type { AuditService } from "../audit/audit-service";
import type { PrinterPort } from "../printer/printer-port";
import type { PrinterTicket } from "../printer/printer-types";
import {
  printIdempotencyKeyFor,
  reprintIdempotencyKeyFor,
} from "../writeback/idempotency-key";
import type { PrintJobRepository } from "./print-job-repository";
import { buildReprint, buildTicket } from "./ticket-builder";
import type { PrintJob, Ticket, TicketSummary } from "./ticket-types";

/**
 * The station's side of the printer boundary: it prints a ticket, keeps the printer's answer with the
 * batch, and replaces a lost ticket.
 *
 * The rule that shapes everything here: **a printer fault never blocks a completed batch.** The batch
 * is weighed whatever the printer does. A failed print is a failed *print* — recorded, reported and
 * retried by the operator — and never a failed batch.
 */

export interface PrintJobService {
  /**
   * Builds the ticket of a batch and prints it.
   *
   * The ticket is built from the plain summary, so the caller does not have to know how a ticket is
   * put together. A printer failure is reported as a FAILED job, not raised: the operator's batch is
   * already weighed.
   */
  print(summary: TicketSummary, sessionId: string): Promise<PrintResult>;
  /**
   * Prints the ticket of a batch again, under the same key.
   *
   * A retry of a batch that already printed successfully returns the job it printed and does not
   * print again: that is what makes a double press one print job.
   */
  retry(batchId: string, sessionId: string): Promise<PrintResult>;
  /**
   * Prints a replacement for a ticket that was lost.
   *
   * The replacement carries the reprint marker, and a REPRINT audit event is stored when it
   * completes.
   */
  reprint(batchId: string, sessionId: string): Promise<PrintResult>;
  /** The ticket of a batch, built but not printed. */
  build(summary: TicketSummary): Ticket;
  /** The print jobs of a batch, oldest first. */
  listJobs(batchId: string): Promise<PrintJob[]>;
}

/** The outcome of a print attempt, as the operator sees it. */
export interface PrintResult {
  batchId: string;
  /** The state of the print job. */
  state: "PRINTED" | "FAILED";
  /** The key the job was made under. Safe to show: it carries nothing but a digest. */
  idempotencyKey: string;
  /** Whether this job was a reprint. */
  isReprint: boolean;
  /** The printer's own id for the job, when the printer answered. */
  printerJobId?: string;
  /** The time the printer printed, when it did. */
  printedAt?: Date;
  /** Why the print failed, when it did. Enough to diagnose without access to the printer. */
  failureReason?: string;
  /** The ticket as it was sent, so the panel can show what was printed. */
  ticket: Ticket;
}

export interface PrintJobServiceDependencies {
  printer: PrinterPort;
  jobs: PrintJobRepository;
  /** The audit service the reprint writes its event through. */
  audit: AuditService;
  logger: Logger;
  clock: { now(): Date };
}

/** The reason a failure is written down with, in a form that can be read without printer access. */
function describeFailure(error: unknown): string {
  if (isAppError(error)) {
    const reason = error.details["reason"];
    const detail = typeof reason === "string" ? `: ${reason}` : "";
    return `${error.code}${detail}`;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return "unknown failure";
}

/**
 * Reads a printed quantity back into whole milligrams.
 *
 * The ticket's quantities are exact decimal text, so the value is parsed and rounded once, rather
 * than carried as a float through the boundary: the adapter gets the same milligrams the weighing
 * produced.
 */
function toMilligrams(
  quantity: { value: string; unit: string },
  kind: "DYE" | "AUXILIARY",
): Quantity {
  const factor = kind === "DYE" ? 1_000 : 1_000_000;
  return quantityFromMilligrams(Math.round(Number(quantity.value) * factor));
}

/** The ticket as the adapter is given it: the same quantities, in milligrams. */
function toPrinterTicket(ticket: Ticket): PrinterTicket {
  return {
    batchId: ticket.batchId,
    orderNumber: ticket.orderNumber,
    machine: ticket.machine,
    shade: ticket.shade,
    date: ticket.date,
    operator: ticket.operator,
    statusLine: ticket.statusLine,
    barcode: ticket.barcode,
    isReprint: ticket.isReprint,
    components: ticket.components.map((component, index) => ({
      name: ticket.fullNames[index] ?? component.name,
      kind: component.kind,
      targetMg: toMilligrams(component.target, component.kind),
      actualMg: toMilligrams(component.actual, component.kind),
    })),
  };
}

export function createPrintJobService({
  printer,
  jobs,
  audit,
  logger,
  clock,
}: PrintJobServiceDependencies): PrintJobService {
  /**
   * Sends a ticket to the printer and records the attempt.
   *
   * The failure is caught here, not passed on: the batch is already weighed, and a printer that
   * cannot be reached right now is a failed print job, not a failed batch.
   */
  async function send(
    ticket: Ticket,
    summary: TicketSummary,
    idempotencyKey: string,
    isReprint: boolean,
  ): Promise<PrintResult> {
    const createdAt = clock.now();

    try {
      const answer = await printer.print(toPrinterTicket(ticket));
      const job: PrintJob = {
        idempotencyKey,
        batchId: ticket.batchId,
        state: "PRINTED",
        isReprint,
        printerJobId: answer.jobId,
        printedAt: answer.printedAt,
        createdAt,
        summary,
      };
      await jobs.save(job);
      logger.info(
        {
          batchId: ticket.batchId,
          idempotencyKey,
          printerJobId: answer.jobId,
          isReprint,
        },
        "the ticket was printed",
      );
      return {
        batchId: ticket.batchId,
        state: "PRINTED",
        idempotencyKey,
        isReprint,
        printerJobId: answer.jobId,
        printedAt: answer.printedAt,
        ticket,
      };
    } catch (error) {
      const failureReason = describeFailure(error);
      const job: PrintJob = {
        idempotencyKey,
        batchId: ticket.batchId,
        state: "FAILED",
        isReprint,
        failureReason,
        createdAt,
        summary,
      };
      await jobs.save(job);
      // The log has to carry enough to diagnose the failure without access to the printer: the
      // batch, the key, the code and the reason the adapter gave.
      logger.error(
        {
          err: error,
          batchId: ticket.batchId,
          idempotencyKey,
          code: isAppError(error) ? error.code : undefined,
          reason: failureReason,
          isReprint,
        },
        "the ticket could not be printed",
      );
      return {
        batchId: ticket.batchId,
        state: "FAILED",
        idempotencyKey,
        isReprint,
        failureReason,
        ticket,
      };
    }
  }

  /** The result of a job that already printed, rebuilt from the job itself. */
  function resultOf(job: PrintJob, ticket: Ticket): PrintResult {
    return {
      batchId: job.batchId,
      state: job.state,
      idempotencyKey: job.idempotencyKey,
      isReprint: job.isReprint,
      ...(job.printerJobId === undefined
        ? {}
        : { printerJobId: job.printerJobId }),
      ...(job.printedAt === undefined ? {} : { printedAt: job.printedAt }),
      ...(job.failureReason === undefined
        ? {}
        : { failureReason: job.failureReason }),
      ticket,
    };
  }

  /**
   * Prints a batch's ticket, or returns the job it already has.
   *
   * The idempotency key is the job's identity. A job that already printed is returned as it is, so a
   * double press of Print is one print job and not two. A job that failed is printed again under the
   * same key, because that is the retry.
   */
  async function printOnce(
    ticket: Ticket,
    summary: TicketSummary,
    sessionId: string,
  ): Promise<PrintResult> {
    const idempotencyKey = printIdempotencyKeyFor(sessionId, ticket.batchId);
    const existing = await jobs.findByKey(idempotencyKey);

    if (existing?.state === "PRINTED") {
      logger.info(
        { batchId: ticket.batchId, idempotencyKey },
        "the ticket was already printed; nothing was printed again",
      );
      return resultOf(existing, ticket);
    }

    return send(ticket, summary, idempotencyKey, false);
  }

  return {
    async print(summary, sessionId) {
      return printOnce(buildTicket(summary), summary, sessionId);
    },

    async retry(batchId, sessionId) {
      const idempotencyKey = printIdempotencyKeyFor(sessionId, batchId);
      const existing = await jobs.findByKey(idempotencyKey);
      if (existing === null) {
        // There is nothing to retry: this is a failure of the request, not an outcome, so it is a
        // typed error.
        throw new AppError(
          "PRINT_JOB_NOT_FOUND",
          "This batch has no print job",
          { status: 404, details: { batchId } },
        );
      }
      // A retry of a job that already printed does not print again; that is the double press rule.
      if (existing.state === "PRINTED") {
        return resultOf(existing, buildTicket(existing.summary));
      }
      // A failed job is printed again under the same key, so the retry is the same print attempt
      // and never a second job.
      return printOnce(
        buildTicket(existing.summary),
        existing.summary,
        sessionId,
      );
    },

    async reprint(batchId, sessionId) {
      const first = await jobs.findByKey(
        printIdempotencyKeyFor(sessionId, batchId),
      );
      if (first === null) {
        // There is no ticket to replace: a reprint follows a print, so this is a failure of the
        // request, not an outcome.
        throw new AppError(
          "PRINT_JOB_NOT_FOUND",
          "This batch has no printed ticket to reprint",
          { status: 404, details: { batchId } },
        );
      }

      const summary = first.summary;
      const reprint = buildReprint(buildTicket(summary));
      // Every reprint is its own job, so the count of the earlier ones gives it its own key.
      const attempt = (await jobs.listByBatch(batchId)).filter(
        (job) => job.isReprint,
      ).length;
      const idempotencyKey = reprintIdempotencyKeyFor(
        sessionId,
        batchId,
        attempt,
      );

      const result = await send(reprint, summary, idempotencyKey, true);

      // The audit event is written only when the reprint actually printed. A reprint that failed has
      // nothing to account for yet, and the failed job is the record of the attempt.
      if (result.state === "PRINTED") {
        await audit.record({
          type: "REPRINT",
          actorId: sessionId,
          sessionId,
          detail: {
            batchId,
            idempotencyKey,
            printerJobId: result.printerJobId ?? null,
          },
        });
        logger.info(
          { batchId, idempotencyKey },
          "the reprinted ticket was recorded in the audit trail",
        );
      }

      return result;
    },

    build(summary) {
      return buildTicket(summary);
    },

    async listJobs(batchId) {
      return jobs.listByBatch(batchId);
    },
  };
}
