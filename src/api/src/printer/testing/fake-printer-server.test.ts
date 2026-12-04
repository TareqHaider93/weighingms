import { afterEach, describe, expect, it } from "vitest";

import {
  startFakePrinterServer,
  wirePrintJob,
  type FakePrinterServer,
} from "./fake-printer-server";

describe("the fake printer", () => {
  let server: FakePrinterServer;

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  it("answers what the test hands it", async () => {
    server = await startFakePrinterServer(() => ({
      status: 201,
      body: wirePrintJob(),
    }));

    const response = await fetch(`${server.baseUrl}/api/tickets`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ batchId: "B-24187" }),
    });

    expect(response.status).toBe(201);
    expect((await response.json()) as { jobId: string }).toMatchObject({
      jobId: "PRINT-0001",
    });
  });

  it("keeps the bodies it was asked to print", async () => {
    server = await startFakePrinterServer(() => ({
      status: 201,
      body: wirePrintJob(),
    }));

    await fetch(`${server.baseUrl}/api/tickets`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ batchId: "B-24187" }),
    });

    expect(server.received()).toEqual([{ batchId: "B-24187" }]);
  });

  it("takes the body as it is when it is not JSON", async () => {
    server = await startFakePrinterServer(() => ({
      status: 201,
      body: wirePrintJob(),
    }));

    await fetch(`${server.baseUrl}/api/tickets`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "not json",
    });

    expect(server.received()).toEqual(["not json"]);
  });

  it("answers with the raw text the test hands it", async () => {
    server = await startFakePrinterServer(() => ({
      status: 400,
      raw: "not json",
    }));

    const response = await fetch(`${server.baseUrl}/api/tickets`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ batchId: "B-24187" }),
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("not json");
  });

  it("uses the handler the test replaces it with", async () => {
    server = await startFakePrinterServer(() => ({
      status: 201,
      body: wirePrintJob(),
    }));
    server.respondWith(() => ({ status: 503, body: { error: "down" } }));

    const response = await fetch(`${server.baseUrl}/api/tickets`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ batchId: "B-24187" }),
    });

    expect(response.status).toBe(503);
  });
});
