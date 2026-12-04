import { describe, expect, it } from "vitest";

import { ApiError, type ApiClient } from "./api-client";
import {
  isInvalidCredentials,
  readCurrentOperator,
  signIn,
  signOut,
} from "./auth";

/** A client that records the calls it was asked to make. */
function recordingClient(): {
  readonly client: ApiClient;
  readonly calls: {
    readonly method: string;
    readonly path: string;
    readonly body?: unknown;
  }[];
} {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const client: ApiClient = {
    baseUrl: "http://station.test",
    async get<T>(path: string): Promise<T> {
      calls.push({ method: "GET", path });
      return {} as T;
    },
    async post<T>(path: string, body?: unknown): Promise<T> {
      calls.push({ method: "POST", path, body });
      return {} as T;
    },
  };
  return { client, calls };
}

describe("the sign-in calls", () => {
  it("signs in with the badge and the PIN, on the API's route", async () => {
    const { client, calls } = recordingClient();

    await signIn(client, "B-1", "1234");

    expect(calls[0]).toEqual({
      method: "POST",
      path: "/auth/sign-in",
      body: { badgeId: "B-1", pin: "1234" },
    });
  });

  it("reads the current operator from the API's route", async () => {
    const { client, calls } = recordingClient();

    await readCurrentOperator(client);

    expect(calls[0]).toEqual({ method: "GET", path: "/auth/me" });
  });

  it("signs out on the API's route", async () => {
    const { client, calls } = recordingClient();

    await signOut(client);

    expect(calls[0]).toEqual({ method: "POST", path: "/auth/sign-out" });
  });
});

describe("telling a wrong credential from any other failure", () => {
  it("knows a refused credential", () => {
    const error = new ApiError(
      "INVALID_CREDENTIALS",
      "Badge or PIN is not valid",
      {
        status: 401,
      },
    );
    expect(isInvalidCredentials(error)).toBe(true);
  });

  it("does not mistake another failure for a refused credential", () => {
    const error = new ApiError("INTERNAL_ERROR", "Something went wrong", {
      status: 500,
    });
    expect(isInvalidCredentials(error)).toBe(false);
  });

  it("does not mistake a plain error for a refused credential", () => {
    expect(isInvalidCredentials(new Error("nope"))).toBe(false);
    expect(isInvalidCredentials(undefined)).toBe(false);
  });
});
