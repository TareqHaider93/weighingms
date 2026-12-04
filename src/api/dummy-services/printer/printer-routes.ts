import { Router } from "express";

import { DummyError } from "../dummy-error";
import { renderTicket } from "./ticket-renderer";
import { parseTicketRequest } from "./ticket-request";
import type { PrintStore } from "./print-store";

/**
 * The training contract of the dummy printer, mounted under `/api`. `POST /api/tickets` is the
 * workbook's contract (DUM-4); the read-back of the printed jobs is a proposed addition (UQ-9),
 * added so the simulator panel can show what was printed.
 */
export function createPrinterRouter(printer: PrintStore): Router {
  const router = Router();

  /**
   * A faulted dummy printer answers with a failure on every path that touches it. Handing back the
   * jobs it has already printed would let the station believe the ticket reached the paper.
   */
  function requireAvailable(): void {
    if (!printer.isAvailable()) {
      throw new DummyError(
        503,
        "PRINTER_UNAVAILABLE",
        "The printer is unavailable",
      );
    }
  }

  router.post("/tickets", (req, res) => {
    requireAvailable();
    const ticket = parseTicketRequest(req.body);
    const rendered = renderTicket(ticket);
    const job = printer.print(ticket, rendered);

    res.status(201).json({
      status: job.status,
      jobId: job.jobId,
      batchId: job.batchId,
      printedAt: job.printedAt,
      ticket: job.ticket,
    });
  });

  router.get("/tickets", (_req, res) => {
    requireAvailable();
    res.json({ jobs: printer.list() });
  });

  router.get("/tickets/:jobId", (req, res) => {
    requireAvailable();
    const job = printer.find(req.params.jobId);
    if (job === undefined) {
      throw new DummyError(
        404,
        "PRINT_JOB_NOT_FOUND",
        `Print job ${req.params.jobId} does not exist`,
      );
    }
    res.json(job);
  });

  return router;
}
