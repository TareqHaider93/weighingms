import { describe, expect, it } from "vitest";

import { ApiError, createApiClient } from "./api-client";

/** A `fetch` that answers with a fixed response and records what it was asked. */
function stubFetch(
  status: number,
  body: unknown,
): {
  readonly fetch: typeof globalThis.fetch;
  readonly calls: {
    readonly url: string;
    readonly init: RequestInit | undefined;
  }[];
} {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetch = (async (url: string, init: RequestInit | undefined) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

describe("the API client", () => {
  it("calls the path it is given, under the base URL", async () => {
    const { fetch, calls } = stubFetch(200, { ok: true });
    const client = createApiClient({
      baseUrl: "http://station.test/api",
      fetch,
    });

    await client.get("/devices/status");

    expect(calls[0]?.url).toBe("http://station.test/api/devices/status");
    expect(calls[0]?.init?.method).toBe("GET");
  });

  it("does not put two slashes at the end of the base URL", async () => {
    const { fetch, calls } = stubFetch(200, {});
    const client = createApiClient({
      baseUrl: "http://station.test/api/",
      fetch,
    });

    await client.get("/auth/me");

    expect(calls[0]?.url).toBe("http://station.test/api/auth/me");
  });

  it("presents the bearer token the session holds", async () => {
    const { fetch, calls } = stubFetch(200, {});
    const client = createApiClient({
      baseUrl: "http://station.test",
      getToken: () => "token-123",
      fetch,
    });

    await client.get("/devices/status");

    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers["authorization"]).toBe("Bearer token-123");
  });

  it("reads the token afresh for every call, so it is never a stale copy", async () => {
    const { fetch, calls } = stubFetch(200, {});
    let token: string | null = "first";
    const client = createApiClient({
      baseUrl: "http://station.test",
      getToken: () => token,
      fetch,
    });

    await client.get("/auth/me");
    token = "second";
    await client.get("/auth/me");

    const first = calls[0]?.init?.headers as Record<string, string>;
    const second = calls[1]?.init?.headers as Record<string, string>;
    expect(first["authorization"]).toBe("Bearer first");
    expect(second["authorization"]).toBe("Bearer second");
  });

  it("sends no authorization header when there is no token", async () => {
    const { fetch, calls } = stubFetch(200, {});
    const client = createApiClient({ baseUrl: "http://station.test", fetch });

    await client.post("/auth/sign-in", { badgeId: "B-1", pin: "1234" });

    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers["authorization"]).toBeUndefined();
    expect(headers["content-type"]).toBe("application/json");
  });

  it("sends the body as JSON", async () => {
    const { fetch, calls } = stubFetch(200, {});
    const client = createApiClient({ baseUrl: "http://station.test", fetch });

    await client.post("/auth/sign-in", { badgeId: "B-1", pin: "1234" });

    expect(calls[0]?.init?.body).toBe(
      JSON.stringify({ badgeId: "B-1", pin: "1234" }),
    );
  });

  it("answers the API's error body with the API's own code", async () => {
    const { fetch } = stubFetch(401, {
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Badge or PIN is not valid",
        details: {},
      },
    });
    const client = createApiClient({ baseUrl: "http://station.test", fetch });

    await expect(
      client.post("/auth/sign-in", { badgeId: "B-1", pin: "0000" }),
    ).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
      status: 401,
    });
  });

  it("does not trust an error body that is not the shape it expects", async () => {
    const { fetch } = stubFetch(500, { surprise: true });
    const client = createApiClient({ baseUrl: "http://station.test", fetch });

    await expect(client.get("/devices/status")).rejects.toMatchObject({
      code: "UNEXPECTED_ERROR",
      status: 500,
    });
  });

  it("reports an unreachable station as such, with no code to read", async () => {
    const fetch = (async () => {
      throw new Error("the connection was refused");
    }) as unknown as typeof globalThis.fetch;
    const client = createApiClient({ baseUrl: "http://station.test", fetch });

    const error = await client
      .get("/devices/status")
      .catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).isUnreachable).toBe(true);
    expect((error as ApiError).code).toBe("STATION_UNREACHABLE");
  });

  it("reads a 204 answer as nothing at all", async () => {
    const fetch = (async () =>
      new Response(null, {
        status: 204,
      })) as unknown as typeof globalThis.fetch;
    const client = createApiClient({ baseUrl: "http://station.test", fetch });

    await expect(client.post("/auth/sign-out")).resolves.toBeUndefined();
  });

  it("knows the base URL it calls", () => {
    const client = createApiClient({ baseUrl: "http://station.test/api/" });
    expect(client.baseUrl).toBe("http://station.test/api");
  });
});
