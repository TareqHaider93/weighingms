import { describe, expect, it } from "vitest";

import { createPrintStore } from "./print-store";
import type { TicketRequest } from "./ticket-request";

function ticket(): TicketRequest {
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
    ],
  };
}

describe("createPrintStore", () => {
  it("records a printed job with the rendered ticket", () => {
    const store = createPrintStore({
      now: () => new Date("2026-12-01T08:00:00.000Z"),
    });

    const job = store.print(ticket(), "PRINTED TEXT");

    expect(job).toEqual({
      jobId: "PRINT-0001",
      status: "PRINTED",
      batchId: "B-24187",
      ticket: "PRINTED TEXT",
      printedAt: "2026-12-01T08:00:00.000Z",
    });
  });

  it("keeps the jobs in the order they were printed", () => {
    const store = createPrintStore({ now: () => new Date() });

    store.print(ticket(), "FIRST");
    store.print({ ...ticket(), batchId: "B-24188" }, "SECOND");

    expect(store.list().map((job) => job.ticket)).toEqual(["FIRST", "SECOND"]);
  });

  it("finds a job by its id", () => {
    const store = createPrintStore({ now: () => new Date() });
    store.print(ticket(), "FIRST");

    expect(store.find("PRINT-0001")?.ticket).toBe("FIRST");
    expect(store.find("PRINT-9999")).toBeUndefined();
  });

  it("forgets every job on reset", () => {
    const store = createPrintStore({ now: () => new Date() });
    store.print(ticket(), "FIRST");

    store.reset();

    expect(store.list()).toEqual([]);
  });
});
