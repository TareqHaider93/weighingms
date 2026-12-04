import { describe, expect, it } from "vitest";

import { startFakeScaleServer } from "./fake-scale-server";

describe("the fake scale server", () => {
  it("answers with the body the test lined up", async () => {
    const server = await startFakeScaleServer(() => ({
      status: 200,
      body: { scaleId: "precision" },
    }));

    const response = await fetch(
      `${server.baseUrl}/api/scales/precision/weight`,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ scaleId: "precision" });
    await server.close();
  });

  it("answers with the raw text the test lined up", async () => {
    const server = await startFakeScaleServer(() => ({
      status: 200,
      raw: "not json at all",
    }));

    const response = await fetch(
      `${server.baseUrl}/api/scales/precision/weight`,
    );

    expect(await response.text()).toBe("not json at all");
    await server.close();
  });

  it("answers with the status the test lined up", async () => {
    const server = await startFakeScaleServer(() => ({ status: 503 }));

    const response = await fetch(
      `${server.baseUrl}/api/scales/precision/weight`,
    );

    expect(response.status).toBe(503);
    await server.close();
  });

  it("replaces the handler for the later requests", async () => {
    const server = await startFakeScaleServer(() => ({
      status: 200,
      body: { first: true },
    }));
    await fetch(`${server.baseUrl}/api/scales/precision/weight`);
    server.respondWith(() => ({ status: 200, body: { second: true } }));

    const response = await fetch(
      `${server.baseUrl}/api/scales/precision/weight`,
    );

    expect(await response.json()).toEqual({ second: true });
    await server.close();
  });

  it("records the requests it received", async () => {
    const server = await startFakeScaleServer(() => ({
      status: 200,
      body: {},
    }));

    await fetch(`${server.baseUrl}/api/scales/precision/weight`);
    await fetch(`${server.baseUrl}/api/scales/precision/tare`, {
      method: "POST",
    });

    expect(server.requests).toEqual([
      { method: "GET", url: "/api/scales/precision/weight" },
      { method: "POST", url: "/api/scales/precision/tare" },
    ]);
    await server.close();
  });
});
