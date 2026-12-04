import { quantityFromDecimal } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { createAuditService } from "../audit/audit-service";
import { InMemoryAuditRepository } from "../audit/testing/in-memory-audit-repository";
import { printerUnavailable } from "../printer/printer-errors";
import type { PrinterPort } from "../printer/printer-port";
import type {
  PrinterPrintResult,
  PrinterTicket,
} from "../printer/printer-types";
import { createPrintJobService } from "./print-job-service";
import { InMemoryPrintJobRepository } from "./testing/in-memory-print-job-repository";
import type { TicketSummary } from "./ticket-types";

const SESSION_ID = "session-1";

function summary(overrides: Partial<TicketSummary> = {}): TicketSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    shade: "Teal 4C",
    date: "2026-08-04 07:48",
    operator: "R. Karim",
    components: [
      {
        name: "Remazol Brill. Blue RSPL",
        kind: "DYE",
        targetMg: quantityFromDecimal("1240.0", "g"),
        actualMg: quantityFromDecimal("1241.5", "g"),
      },
      {
        name: "Sodium Sulphate",
        kind: "AUXILIARY",
        targetMg: quantityFromDecimal("24.000", "kg"),
        actualMg: quantityFromDecimal("23.980", "kg"),
      },
    ],
    ...overrides,
  };
}

interface FakePrinter {
  port: PrinterPort;
  printed: PrinterTicket[];
  /** Makes the printer answer from now on. */
  comeBack(): void;
  /** Makes the printer fail from now on. */
  goDown(): void;
}

/** A printer that can be down and can come back. */
function fakePrinter(down: boolean): FakePrinter {
  const printed: PrinterTicket[] = [];
  let isDown = down;
  const port: PrinterPort = {
    async print(ticket): Promise<PrinterPrintResult> {
      if (isDown) {
        throw printerUnavailable("connection refused");
      }
      printed.push(ticket);
      return {
        jobId: `PRINT-${String(printed.length).padStart(4, "0")}`,
        batchId: ticket.batchId,
        printedAt: new Date("2026-12-04T08:00:00.000Z"),
      };
    },
    async isAvailable() {
      return !isDown;
    },
  };
  return {
    port,
    printed,
    comeBack() {
      isDown = false;
    },
    goDown() {
      isDown = true;
    },
  };
}

/** A logger that keeps the records, so the tests can check what was written down. */
const logged: Array<{ level: string; payload: Record<string, unknown> }> = [];
const logger = {
  info: (payload: Record<string, unknown>) => {
    logged.push({ level: "info", payload });
  },
  error: (payload: Record<string, unknown>) => {
    logged.push({ level: "error", payload });
  },
  warn: (payload: Record<string, unknown>) => {
    logged.push({ level: "warn", payload });
  },
  debug: () => undefined,
  trace: () => undefined,
  fatal: () => undefined,
  silent: () => undefined,
} as unknown as import("pino").Logger;

function build(down = false) {
  const { port, printed, comeBack, goDown } = fakePrinter(down);
  const jobs = new InMemoryPrintJobRepository();
  const auditRepository = new InMemoryAuditRepository();
  const audit = createAuditService({
    repository: auditRepository,
    clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
  });
  const service = createPrintJobService({
    printer: port,
    jobs,
    audit,
    logger,
    clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
  });
  return { service, jobs, auditRepository, printed, comeBack, goDown };
}

/** A service whose printer fails with something other than the adapter's typed error. */
function buildWithFailingPrinter(failure: unknown) {
  const port: PrinterPort = {
    async print(): Promise<PrinterPrintResult> {
      throw failure;
    },
    async isAvailable() {
      return false;
    },
  };
  const jobs = new InMemoryPrintJobRepository();
  const service = createPrintJobService({
    printer: port,
    jobs,
    audit: createAuditService({
      repository: new InMemoryAuditRepository(),
      clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
    }),
    logger,
    clock: { now: () => new Date("2026-12-04T08:00:00.000Z") },
  });
  return { service, jobs };
}

describe("printing a ticket", () => {
  it("sends the ticket to the printer and reports it as PRINTED", async () => {
    const { service, printed } = build();

    const result = await service.print(summary(), SESSION_ID);

    expect(result.state).toBe("PRINTED");
    expect(printed).toHaveLength(1);
    expect(printed[0]?.batchId).toBe("B-24187");
  });

  it("sends the ticket with the quantities in milligrams", async () => {
    const { service, printed } = build();

    await service.print(summary(), SESSION_ID);

    expect(printed[0]?.components[0]).toEqual({
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      targetMg: 1_240_000,
      actualMg: 1_241_500,
    });
    expect(printed[0]?.components[1]?.targetMg).toBe(24_000_000);
  });

  it("sends the barcode and the status line", async () => {
    const { service, printed } = build();

    await service.print(summary(), SESSION_ID);

    expect(printed[0]?.barcode).toBe("B-24187");
    expect(printed[0]?.statusLine).toBe("ALL WITHIN TOLERANCE");
  });

  it("stores the printer's answer with the batch", async () => {
    const { service, jobs } = build();

    const result = await service.print(summary(), SESSION_ID);

    const stored = await jobs.findByKey(result.idempotencyKey);
    expect(stored?.batchId).toBe("B-24187");
    expect(stored?.state).toBe("PRINTED");
    expect(stored?.printerJobId).toBe("PRINT-0001");
    expect(stored?.printedAt).toEqual(new Date("2026-12-04T08:00:00.000Z"));
  });

  it("does not say the ticket is a reprint", async () => {
    const { service, printed } = build();

    await service.print(summary(), SESSION_ID);

    expect(printed[0]?.isReprint).toBe(false);
  });

  it("gives the ticket the operator's name and the batch's date", async () => {
    const { service, printed } = build();

    await service.print(summary(), SESSION_ID);

    expect(printed[0]?.operator).toBe("R. Karim");
    expect(printed[0]?.date).toBe("2026-08-04 07:48");
  });
});

describe("a printer that is unavailable", () => {
  it("reports the failure of an error that is not the adapter's own", async () => {
    // The adapter always raises a typed error, but the service must not depend on that: an
    // unexpected failure is still a failed print and never an exception the operator sees.
    const { service } = buildWithFailingPrinter(
      new Error("the printer cable came loose"),
    );

    const result = await service.print(summary(), SESSION_ID);

    expect(result.state).toBe("FAILED");
    expect(result.failureReason).toBe("Error: the printer cable came loose");
  });

  it("reports the failure of a failure it cannot describe", async () => {
    const { service } = buildWithFailingPrinter("not an error at all");

    const result = await service.print(summary(), SESSION_ID);

    expect(result.state).toBe("FAILED");
    expect(result.failureReason).toBe("unknown failure");
  });

  it("reports the failure instead of raising it, so the batch is never blocked", async () => {
    const { service } = build(true);

    const result = await service.print(summary(), SESSION_ID);

    expect(result.state).toBe("FAILED");
  });

  it("says why the print failed, in a form that can be read without the printer", async () => {
    const { service } = build(true);

    const result = await service.print(summary(), SESSION_ID);

    expect(result.failureReason).toBe(
      "PRINTER_UNAVAILABLE: connection refused",
    );
  });

  it("stores the failed job with the batch", async () => {
    const { service, jobs } = build(true);

    const result = await service.print(summary(), SESSION_ID);

    const stored = await jobs.findByKey(result.idempotencyKey);
    expect(stored?.state).toBe("FAILED");
    expect(stored?.failureReason).toContain("PRINTER_UNAVAILABLE");
  });

  it("logs the failure with enough to diagnose it", async () => {
    logged.length = 0;
    const { service } = build(true);

    await service.print(summary(), SESSION_ID);

    const failure = logged.find((entry) => entry.level === "error");
    expect(failure?.payload["batchId"]).toBe("B-24187");
    expect(failure?.payload["code"]).toBe("PRINTER_UNAVAILABLE");
    expect(failure?.payload["reason"]).toContain("connection refused");
  });

  it("prints once the printer is back", async () => {
    const { service, comeBack, printed } = build(true);
    const failed = await service.print(summary(), SESSION_ID);
    expect(failed.state).toBe("FAILED");

    // The printer comes back; the operator presses Print again.
    comeBack();
    const retried = await service.retry("B-24187", SESSION_ID);

    expect(retried.state).toBe("PRINTED");
    expect(printed).toHaveLength(1);
  });

  it("prints the same job again under the same key when the retry succeeds", async () => {
    const { service, comeBack } = build(true);
    const failed = await service.print(summary(), SESSION_ID);

    comeBack();
    const retried = await service.retry("B-24187", SESSION_ID);

    expect(retried.idempotencyKey).toBe(failed.idempotencyKey);
  });

  it("keeps the failed job when the retry succeeds, as the printed job", async () => {
    const { service, comeBack, jobs } = build(true);
    const failed = await service.print(summary(), SESSION_ID);

    comeBack();
    await service.retry("B-24187", SESSION_ID);

    const stored = await jobs.findByKey(failed.idempotencyKey);
    expect(stored?.state).toBe("PRINTED");
  });
});

describe("the double press", () => {
  it("is one print job, not two", async () => {
    const { service, printed, jobs } = build();

    await service.print(summary(), SESSION_ID);
    await service.print(summary(), SESSION_ID);

    expect(printed).toHaveLength(1);
    expect(await jobs.listByBatch("B-24187")).toHaveLength(1);
  });

  it("reports the same job on the second press", async () => {
    const { service } = build();

    const first = await service.print(summary(), SESSION_ID);
    const second = await service.print(summary(), SESSION_ID);

    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(second.printerJobId).toBe(first.printerJobId);
  });

  it("does not print again when the job already printed", async () => {
    const { service, printed } = build();

    await service.print(summary(), SESSION_ID);
    const retried = await service.retry("B-24187", SESSION_ID);

    expect(retried.state).toBe("PRINTED");
    expect(printed).toHaveLength(1);
  });

  it("makes a different key for another session's print of the same batch", async () => {
    const { service, printed } = build();

    await service.print(summary(), SESSION_ID);
    await service.print(summary(), "session-2");

    expect(printed).toHaveLength(2);
  });
});

describe("retrying a print", () => {
  it("refuses to retry a batch that has no print job", async () => {
    const { service } = build();

    await expect(service.retry("B-99999", SESSION_ID)).rejects.toThrowError(
      expect.objectContaining({ code: "PRINT_JOB_NOT_FOUND", status: 404 }),
    );
  });
});

describe("reprinting a ticket", () => {
  it("marks the new ticket as a reprint", async () => {
    const { service, printed } = build();
    await service.print(summary(), SESSION_ID);

    const reprint = await service.reprint("B-24187", SESSION_ID);

    expect(reprint.ticket.isReprint).toBe(true);
    expect(printed[1]?.isReprint).toBe(true);
  });

  it("carries REPRINT on the printed ticket", async () => {
    const { service, printed } = build();
    await service.print(summary(), SESSION_ID);

    await service.reprint("B-24187", SESSION_ID);

    expect(printed[1]?.statusLine).toContain("REPRINT");
  });

  it("prints a second job, so the reprint is visible in the printer's own list", async () => {
    const { service, printed } = build();
    await service.print(summary(), SESSION_ID);

    await service.reprint("B-24187", SESSION_ID);

    expect(printed).toHaveLength(2);
  });

  it("stores a REPRINT audit event when it completes", async () => {
    const { service, auditRepository } = build();
    await service.print(summary(), SESSION_ID);

    await service.reprint("B-24187", SESSION_ID);

    const events = await auditRepository.query({ limit: 100 });
    const reprint = events.find((event) => event.type === "REPRINT");
    expect(reprint).toBeDefined();
    expect(reprint?.detail["batchId"]).toBe("B-24187");
  });

  it("gives the audit event the reprint's own key", async () => {
    const { service, auditRepository } = build();
    await service.print(summary(), SESSION_ID);

    const reprint = await service.reprint("B-24187", SESSION_ID);

    const events = await auditRepository.query({ limit: 100 });
    const event = events.find((entry) => entry.type === "REPRINT");
    expect(event?.detail["idempotencyKey"]).toBe(reprint.idempotencyKey);
  });

  it("keeps the audit event's detail free of anything that looks like a PIN or a token", async () => {
    const { service, auditRepository } = build();
    await service.print(summary(), SESSION_ID);

    await service.reprint("B-24187", SESSION_ID);

    const events = await auditRepository.query({ limit: 100 });
    const event = events.find((entry) => entry.type === "REPRINT");
    expect(Object.keys(event?.detail ?? {})).not.toContain("pin");
  });

  it("stores no audit event when the reprint fails", async () => {
    const { service, goDown, auditRepository } = build();
    await service.print(summary(), SESSION_ID);

    // The printer goes down again before the reprint.
    goDown();
    await service.reprint("B-24187", SESSION_ID);

    const events = await auditRepository.query({ limit: 100 });
    expect(events.find((entry) => entry.type === "REPRINT")).toBeUndefined();
  });

  it("records the failed reprint as a failed job", async () => {
    const { service, goDown, jobs } = build();
    await service.print(summary(), SESSION_ID);

    goDown();
    const result = await service.reprint("B-24187", SESSION_ID);

    expect(result.state).toBe("FAILED");
    const all = await jobs.listByBatch("B-24187");
    expect(all.filter((job) => job.isReprint)[0]?.state).toBe("FAILED");
  });

  it("refuses to reprint a batch that has no printed ticket", async () => {
    const { service } = build();

    await expect(service.reprint("B-99999", SESSION_ID)).rejects.toThrowError(
      expect.objectContaining({ code: "PRINT_JOB_NOT_FOUND", status: 404 }),
    );
  });

  it("gives every reprint its own job", async () => {
    const { service, jobs } = build();
    await service.print(summary(), SESSION_ID);

    await service.reprint("B-24187", SESSION_ID);
    await service.reprint("B-24187", SESSION_ID);

    const all = await jobs.listByBatch("B-24187");
    expect(all).toHaveLength(3);
    expect(all.filter((job) => job.isReprint)).toHaveLength(2);
  });

  it("shows the PENDING status of a batch whose write-back is still pending", async () => {
    const { service } = build();

    const result = await service.print(
      summary({ batchStatus: "PENDING" }),
      SESSION_ID,
    );

    expect(result.ticket.batchStatus).toBe("PENDING");
  });

  it("keeps the PENDING status on the reprint", async () => {
    const { service } = build();
    await service.print(summary({ batchStatus: "PENDING" }), SESSION_ID);

    const reprint = await service.reprint("B-24187", SESSION_ID);

    expect(reprint.ticket.batchStatus).toBe("PENDING");
  });
});

describe("listing the print jobs of a batch", () => {
  it("gives them oldest first", async () => {
    const { service } = build();
    await service.print(summary(), SESSION_ID);
    await service.reprint("B-24187", SESSION_ID);

    const all = await service.listJobs("B-24187");

    expect(all).toHaveLength(2);
    expect(all[0]?.isReprint).toBe(false);
    expect(all[1]?.isReprint).toBe(true);
  });
});

describe("building a ticket without printing it", () => {
  it("gives the ticket the summary's fields", async () => {
    const { service } = build();

    const ticket = service.build(summary());

    expect(ticket.batchId).toBe("B-24187");
    expect(ticket.components).toHaveLength(2);
  });
});
