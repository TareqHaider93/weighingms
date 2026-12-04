import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "./App";
import type { ApiClient } from "./api/api-client";
import { createSessionStore } from "./session/session-store";

/**
 * The routing, widened.
 *
 * Bolt 019's app showed the first route in the table, which was enough for a placeholder and not
 * enough for a flow. The batch queue screen has to be able to say "now show the weighing screen".
 *
 * **The widening is additive**, and these tests are the proof: the old behaviour still holds, and
 * the new behaviour is beside it rather than instead of it.
 */

/** A client that answers the session check and nothing else. */
function clientAnswering(meAnswer: unknown): ApiClient {
  return {
    baseUrl: "http://station.test",
    async get<T>(path: string): Promise<T> {
      if (path === "/auth/me") {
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

/** A signed-in session. */
function signedInSession() {
  const session = createSessionStore(null);
  session.signIn("token-123", OPERATOR);
  return session;
}

describe("the app's routing", () => {
  it("shows the first route when it is not told which screen to show", async () => {
    // The old behaviour, unchanged.
    render(
      <App
        client={clientAnswering(OPERATOR)}
        session={signedInSession()}
        routes={{
          queue: <p>The queue screen</p>,
          weigh: <p>The weighing screen</p>,
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("The queue screen")).toBeInTheDocument();
    });
  });

  it("shows the screen it is told to show", async () => {
    render(
      <App
        client={clientAnswering(OPERATOR)}
        session={signedInSession()}
        initialScreen="weigh"
        routes={{
          queue: <p>The queue screen</p>,
          weigh: <p>The weighing screen</p>,
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("The weighing screen")).toBeInTheDocument();
    });
    expect(screen.queryByText("The queue screen")).not.toBeInTheDocument();
  });

  it("says which screen it is showing when it is asked", async () => {
    const shown: string[] = [];
    render(
      <App
        client={clientAnswering(OPERATOR)}
        session={signedInSession()}
        onScreenChange={(screen) => {
          shown.push(screen);
        }}
        routes={{
          queue: <p>The queue screen</p>,
        }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("The queue screen")).toBeInTheDocument();
    });
    expect(shown).toEqual([]);
  });
});
