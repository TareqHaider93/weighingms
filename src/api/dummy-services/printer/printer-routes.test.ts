import request from "supertest";
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/logging/logger";
import { createDummyApp } from "../app";
import { createDummyState } from "../state";

function build() {
  const state = createDummyState({
    now: () => new Date("2026-12-01T08:00:00.000Z"),
  });
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return createDummyApp({ logger, state });
}

function ticket() {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    shade: "Teal 4C",
    date: "2026-08-04 07:48",
    operator: "R. Karim",
    statusLine: "ALL WITHIN TOLERANCE",
    components: [
      {
        name: "Blue RSPL",
        target: { value: "1240.0", unit: "g" },
        actual: { value: "1241.5", unit: "g" },
      },
      {
        name: "Na2SO4",
        target: { value: "24.000", unit: "kg" },
        actual: { value: "23.980", unit: "kg" },
      },
    ],
  };
}

describe("POST /api/tickets", () => {
  it("returns the rendered ticket and a PRINTED status", async () => {
    const response = await request(build()).post("/api/tickets").send(ticket());

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("PRINTED");
    expect(response.body.batchId).toBe("B-24187");
    expect(response.body.jobId).toBe("PRINT-0001");
    expect(response.body.printedAt).toBe("2026-12-01T08:00:00.000Z");
    expect(response.body.ticket).toContain("FCI DYEING - WEIGHING TICKET");
    expect(response.body.ticket).toContain("BATCH   B-24187");
    expect(response.body.ticket).toContain(
      "Blue RSPL       1240.0 g    1241.5 g",
    );
    expect(response.body.ticket).toContain("ALL WITHIN TOLERANCE");
  });

  it("prints nothing when the ticket has a missing field", async () => {
    const app = build();
    const body = ticket() as Record<string, unknown>;
    delete body["batchId"];

    const response = await request(app).post("/api/tickets").send(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      httpStatus: 400,
      errorCode: "INVALID_TICKET",
      errorMessage: "The ticket needs a batch id",
    });
    const jobs = await request(app).get("/api/tickets");
    expect(jobs.body.jobs).toEqual([]);
  });

  it("refuses a ticket without components with 400", async () => {
    const body = ticket() as Record<string, unknown>;
    delete body["components"];

    const response = await request(build()).post("/api/tickets").send(body);

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_TICKET");
  });

  it("refuses a request without a body with 400", async () => {
    const response = await request(build()).post("/api/tickets");

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_TICKET");
  });
});

describe("GET /api/tickets", () => {
  it("returns the printed jobs", async () => {
    const app = build();
    await request(app).post("/api/tickets").send(ticket());

    const response = await request(app).get("/api/tickets");

    expect(response.status).toBe(200);
    expect(response.body.jobs).toHaveLength(1);
    expect(response.body.jobs[0].jobId).toBe("PRINT-0001");
    expect(response.body.jobs[0].status).toBe("PRINTED");
  });

  it("returns an empty list when nothing was printed", async () => {
    const response = await request(build()).get("/api/tickets");

    expect(response.status).toBe(200);
    expect(response.body.jobs).toEqual([]);
  });
});

describe("GET /api/tickets/:jobId", () => {
  it("returns one printed job", async () => {
    const app = build();
    await request(app).post("/api/tickets").send(ticket());

    const response = await request(app).get("/api/tickets/PRINT-0001");

    expect(response.status).toBe(200);
    expect(response.body.batchId).toBe("B-24187");
    expect(response.body.ticket).toContain("B-24187");
  });

  it("answers an unknown job with 404", async () => {
    const response = await request(build()).get("/api/tickets/PRINT-9999");

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("PRINT_JOB_NOT_FOUND");
  });
});
