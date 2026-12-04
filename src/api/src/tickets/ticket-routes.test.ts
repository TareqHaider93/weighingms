import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuditService } from "../audit/audit-service";
import { InMemoryAuditRepository } from "../audit/testing/in-memory-audit-repository";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";
import { printerUnavailable } from "../printer/printer-errors";
import type { PrinterPort } from "../printer/printer-port";
import type {
  PrinterPrintResult,
  PrinterTicket,
} from "../printer/printer-types";
import { createPrintJobService } from "./print-job-service";
import { InMemoryPrintJobRepository } from "./testing/in-memory-print-job-repository";

const UNAVAILABLE = printerUnavailable("connection refused");

const SUMMARY_BODY = {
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
      targetMg: 1_240_000,
      actualMg: 1_241_500,
    },
    {
      name: "Sodium Sulphate",
      kind: "AUXILIARY",
      targetMg: 24_000_000,
      actualMg: 23_980_000,
    },
  ],
};

async function build(down = false) {
  const printed: PrinterTicket[] = [];
  let isDown = down;
  const port: PrinterPort = {
    async print(ticket): Promise<PrinterPrintResult> {
      if (isDown) {
        throw UNAVAILABLE;
      }
      printed.push(ticket);
      return {
        jobId: `PRINT-${String(printed.length).padStart(4, "0")}`,
        batchId: ticket.batchId,
        printedAt: new Date("2026-12-04T08:30:00.000Z"),
      };
    },
    async isAvailable() {
      return !isDown;
    },
  };

  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-04T08:30:00.000Z")),
    sessionTtlMinutes: 480,
  });

  const jobs = new InMemoryPrintJobRepository();
  const auditRepository = new InMemoryAuditRepository();
  const audit = createAuditService({
    repository: auditRepository,
    clock: { now: () => new Date("2026-12-04T08:30:00.000Z") },
  });

  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    audit,
    tickets: createPrintJobService({
      printer: port,
      jobs,
      audit,
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      clock: { now: () => new Date("2026-12-04T08:30:00.000Z") },
    }),
  });

  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;

  return {
    app,
    authorization: `Bearer ${token}`,
    printed,
    jobs,
    auditRepository,
    comeBack() {
      isDown = false;
    },
  };
}

describe("the ticket routes", () => {
  describe("POST /tickets/print", () => {
    it("prints the ticket and reports it as PRINTED", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      expect(response.status).toBe(200);
      expect(response.body.state).toBe("PRINTED");
      expect(response.body.batchId).toBe("B-24187");
    });

    it("sends the ticket to the printer", async () => {
      const { app, authorization, printed } = await build();

      await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      expect(printed).toHaveLength(1);
      expect(printed[0]?.components).toHaveLength(2);
    });

    it("reports the barcode and the status line on the ticket", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      expect(response.body.ticket.barcode).toBe("B-24187");
      expect(response.body.ticket.statusLine).toBe("ALL WITHIN TOLERANCE");
    });

    it("does not claim ALL WITHIN TOLERANCE when there is an override", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({
          ...SUMMARY_BODY,
          override: {
            reason: "Scale drift",
            authorizedBy: "M. Ndlovu",
          },
        });

      expect(response.body.ticket.statusLine).not.toBe("ALL WITHIN TOLERANCE");
      expect(response.body.ticket.statusLine).toContain("Scale drift");
    });

    it("reports the failure instead of failing the batch when the printer is down", async () => {
      const { app, authorization } = await build(true);

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      expect(response.status).toBe(200);
      expect(response.body.state).toBe("FAILED");
      expect(response.body.failureReason).toContain("PRINTER_UNAVAILABLE");
    });

    it("is one print job when Print is pressed twice", async () => {
      const { app, authorization, printed } = await build();

      await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);
      await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      expect(printed).toHaveLength(1);
    });

    it("refuses a body that is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send("not an object");

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("INVALID_TICKET_REQUEST");
    });

    it("refuses a summary without a batch id", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, batchId: "" });

      expect(response.status).toBe(400);
    });

    it("refuses a summary without components", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, components: [] });

      expect(response.status).toBe(400);
    });

    it("refuses a component without a kind", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({
          ...SUMMARY_BODY,
          components: [{ name: "Blue RSPL", targetMg: 1, actualMg: 1 }],
        });

      expect(response.status).toBe(400);
    });

    it("refuses a component whose weight is not whole milligrams", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({
          ...SUMMARY_BODY,
          components: [
            {
              name: "Blue RSPL",
              kind: "DYE",
              targetMg: 1.5,
              actualMg: 1,
            },
          ],
        });

      expect(response.status).toBe(400);
    });

    it("refuses an override without an authoriser", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, override: { reason: "Scale drift" } });

      expect(response.status).toBe(400);
    });

    it("refuses an override that is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, override: "Scale drift" });

      expect(response.status).toBe(400);
    });

    it("refuses a batch status that is not text", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, batchStatus: 42 });

      expect(response.status).toBe(400);
    });

    it("refuses a blank batch status", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, batchStatus: "   " });

      expect(response.status).toBe(400);
    });

    it("refuses a component that is not an object", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({ ...SUMMARY_BODY, components: ["Blue RSPL"] });

      expect(response.status).toBe(400);
    });

    it("refuses a component without a name", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({
          ...SUMMARY_BODY,
          components: [{ kind: "DYE", targetMg: 1, actualMg: 1 }],
        });

      expect(response.status).toBe(400);
    });

    it("refuses a component without an actual weight", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({
          ...SUMMARY_BODY,
          components: [{ name: "Blue RSPL", kind: "DYE", targetMg: 1 }],
        });

      expect(response.status).toBe(400);
    });

    it("refuses a component with a negative weight", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send({
          ...SUMMARY_BODY,
          components: [
            { name: "Blue RSPL", kind: "DYE", targetMg: 1, actualMg: -1 },
          ],
        });

      expect(response.status).toBe(400);
    });

    it("needs a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app)
        .post("/tickets/print")
        .send(SUMMARY_BODY);

      expect(response.status).toBe(401);
    });
  });

  describe("POST /tickets/:batchId/retry", () => {
    it("prints the ticket again when the printer was down", async () => {
      const { app, authorization, comeBack, printed } = await build(true);
      const failed = await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);
      expect(failed.body.state).toBe("FAILED");

      // The printer comes back and the operator presses Print again.
      comeBack();
      const retried = await request(app)
        .post("/tickets/B-24187/retry")
        .set("Authorization", authorization);

      expect(retried.status).toBe(200);
      expect(retried.body.state).toBe("PRINTED");
      expect(printed).toHaveLength(1);
    });

    it("does not print again when the ticket already printed", async () => {
      const { app, authorization, printed } = await build();
      await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      const retried = await request(app)
        .post("/tickets/B-24187/retry")
        .set("Authorization", authorization);

      expect(retried.body.state).toBe("PRINTED");
      expect(printed).toHaveLength(1);
    });

    it("refuses to retry a batch that has no print job", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/B-99999/retry")
        .set("Authorization", authorization);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("PRINT_JOB_NOT_FOUND");
    });

    it("needs a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).post("/tickets/B-24187/retry");

      expect(response.status).toBe(401);
    });
  });

  describe("POST /tickets/:batchId/reprint", () => {
    it("prints a marked replacement and stores the audit event", async () => {
      const { app, authorization, printed, auditRepository } = await build();
      await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      const response = await request(app)
        .post("/tickets/B-24187/reprint")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.ticket.isReprint).toBe(true);
      expect(response.body.ticket.statusLine).toContain("REPRINT");
      expect(printed).toHaveLength(2);
      expect(printed[1]?.isReprint).toBe(true);

      const events = await auditRepository.query({ limit: 100 });
      expect(events.some((event) => event.type === "REPRINT")).toBe(true);
    });

    it("refuses to reprint a batch that has no printed ticket", async () => {
      const { app, authorization } = await build();

      const response = await request(app)
        .post("/tickets/B-99999/reprint")
        .set("Authorization", authorization);

      expect(response.status).toBe(404);
    });

    it("needs a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).post("/tickets/B-24187/reprint");

      expect(response.status).toBe(401);
    });
  });

  describe("GET /tickets/:batchId", () => {
    it("gives the print jobs of the batch", async () => {
      const { app, authorization } = await build();
      await request(app)
        .post("/tickets/print")
        .set("Authorization", authorization)
        .send(SUMMARY_BODY);

      const response = await request(app)
        .get("/tickets/B-24187")
        .set("Authorization", authorization);

      expect(response.status).toBe(200);
      expect(response.body.batchId).toBe("B-24187");
      expect(response.body.printJobs).toHaveLength(1);
      expect(response.body.printJobs[0].state).toBe("PRINTED");
    });

    it("needs a signed-in operator", async () => {
      const { app } = await build();

      const response = await request(app).get("/tickets/B-24187");

      expect(response.status).toBe(401);
    });
  });
});
