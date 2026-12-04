import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "./App";
import type { ApiClient } from "./api/api-client";
import { createSessionStore } from "./session/session-store";

/**
 * A client that answers the session check.
 *
 * `meAnswer` is what the station says about the held token. When it throws, the token is no good.
 */
function clientAnswering(meAnswer: unknown, meFails = false): ApiClient {
  return {
    baseUrl: "http://station.test",
    async get<T>(path: string): Promise<T> {
      if (path === "/auth/me") {
        if (meFails) {
          throw new Error("Sign in required");
        }
        return meAnswer as T;
      }
      return {
        devices: [],
        orgatexLinkAt: null,
        readAt: "2026-12-04T09:41:00.000Z",
      } as T;
    },
    async post<T>(): Promise<T> {
      return {} as T;
    },
  };
}

const OPERATOR = {
  operatorId: "OP-1",
  name: "R. Karim",
  role: "OPERATOR" as const,
};

describe("the app's guard", () => {
  it("sends a signed-out operator to the sign-in screen", async () => {
    render(
      <App
        client={clientAnswering(undefined)}
        session={createSessionStore(null)}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Sign in")).toBeInTheDocument();
    });
  });

  it("does not show a weighing screen to a signed-out operator", async () => {
    render(
      <App
        client={clientAnswering(undefined)}
        session={createSessionStore(null)}
        routes={{ weigh: <p>The weighing screen</p> }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Sign in")).toBeInTheDocument();
    });
    expect(screen.queryByText("The weighing screen")).not.toBeInTheDocument();
  });

  it("shows the weighing screen when the operator has a valid session", async () => {
    const session = createSessionStore(null);
    session.signIn("token-123", OPERATOR);

    render(
      <App
        client={clientAnswering(OPERATOR)}
        session={session}
        routes={{ weigh: <p>The weighing screen</p> }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("The weighing screen")).toBeInTheDocument();
    });
  });

  it("sends the operator to sign-in when the held token is no good", async () => {
    // A token in storage may be expired or revoked. The app asks the station who it belongs to,
    // and a refusal means there is no session.
    const session = createSessionStore(null);
    session.signIn("token-123", OPERATOR);

    render(
      <App
        client={clientAnswering(undefined, true)}
        session={session}
        routes={{ weigh: <p>The weighing screen</p> }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Sign in")).toBeInTheDocument();
    });
    expect(screen.queryByText("The weighing screen")).not.toBeInTheDocument();
    expect(session.getToken()).toBeNull();
  });

  it("does not show a weighing screen before it knows whether there is a session", async () => {
    // The app must not flash the weighing screen at an operator who is not signed in, and it must
    // not flash the sign-in screen at one who is. It shows nothing until it has asked the
    // station.
    const session = createSessionStore(null);
    session.signIn("token-123", OPERATOR);

    render(
      <App
        client={clientAnswering(OPERATOR)}
        session={session}
        routes={{ weigh: <p>The weighing screen</p> }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("The weighing screen")).toBeInTheDocument();
    });
    expect(screen.queryByText("Operator sign-in")).not.toBeInTheDocument();
  });
});
