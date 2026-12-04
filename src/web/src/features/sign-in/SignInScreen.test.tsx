import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ApiError, type ApiClient } from "../../api/api-client";
import type { BadgeScanReader } from "../../api/badge-scan";
import {
  createSessionStore,
  type SessionStore,
} from "../../session/session-store";
import { createFakeTimer } from "../../test/fakes";
import { TextContext, createTextReader } from "../../text/use-text";
import { SignInScreen } from "./SignInScreen";

/**
 * A reader that answers with the badge numbers the test wants.
 *
 * The screen reads the reader through its own poll, and the poll is on an injected timer, so the
 * test fires the poll by hand. No test waits for a scan to arrive.
 *
 * The answer is a slot the test can write to, rather than a function the test replaces: the port
 * is read-only, and a reader that changes its mind between polls is what a real scanner does.
 */
function readerAnswering(
  badgeIds: readonly string[],
  isReachable = true,
): BadgeScanReader & {
  reads: number;
  answer: { badgeIds: readonly string[]; isReachable: boolean };
} {
  const reader = {
    reads: 0,
    answer: { badgeIds, isReachable },
    read: async () => {
      reader.reads += 1;
      return reader.answer;
    },
  };
  return reader;
}

/** A client that answers the sign-in route. */
function clientAnswering(
  body: unknown,
  error?: { code: string; message: string },
): ApiClient {
  return {
    baseUrl: "http://station.test",
    async get<T>(): Promise<T> {
      return {} as T;
    },
    async post<T>(path: string): Promise<T> {
      if (path === "/auth/sign-in") {
        if (error !== undefined) {
          // The real client throws a typed `ApiError`, and the flow reads the error's code.
          throw new ApiError(error.code, error.message, { status: 401 });
        }
        return body as T;
      }
      return {} as T;
    },
  };
}

const SIGNED_IN = {
  token: "token-123",
  expiresAt: "2026-12-04T17:00:00.000Z",
  operator: { operatorId: "OP-1", name: "R. Karim", role: "OPERATOR" as const },
};

/** The screen, its timer and the session it uses. */
interface Rendered {
  readonly session: SessionStore;
  readonly timer: ReturnType<typeof createFakeTimer>;
  readonly reader: ReturnType<typeof readerAnswering>;
}

/** Renders the sign-in screen with the English text table and a timer the test drives. */
function renderSignIn(
  props: Partial<React.ComponentProps<typeof SignInScreen>> = {},
): Rendered {
  const timer = createFakeTimer();
  const reader = readerAnswering([]);
  const session = createSessionStore(null);

  render(
    <TextContext.Provider value={createTextReader()}>
      <SignInScreen
        client={clientAnswering(SIGNED_IN)}
        session={session}
        badgeScanReader={reader}
        timer={timer}
        {...props}
      />
    </TextContext.Provider>,
  );

  return { session, timer, reader };
}

/** Fires the screen's badge-scan poll by hand. */
async function poll(timer: ReturnType<typeof createFakeTimer>): Promise<void> {
  await act(async () => {
    timer.tick();
  });
}

describe("the sign-in screen", () => {
  it("shows the badge prompt and the badge field", () => {
    renderSignIn();

    expect(
      screen.getByRole("heading", { name: "Operator sign-in" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Scan your badge to sign in")).toBeInTheDocument();
    expect(screen.getByLabelText("Badge number")).toBeInTheDocument();
  });

  it("moves to the PIN step when a badge is scanned", async () => {
    const timer = createFakeTimer();
    const reader = readerAnswering(["OP-9"]);
    renderSignIn({ badgeScanReader: reader, timer });

    await poll(timer);

    expect(screen.getByText("Enter your PIN")).toBeInTheDocument();
    expect(
      screen.queryByText("Scan your badge to sign in"),
    ).not.toBeInTheDocument();
  });

  it("puts the scanned badge in the badge field", async () => {
    const timer = createFakeTimer();
    const reader = readerAnswering(["OP-9"]);
    renderSignIn({ badgeScanReader: reader, timer });

    await poll(timer);

    // The badge is shown on the PIN step, so the operator can see which badge they are signing
    // in as before they type their PIN.
    expect(screen.getByText("OP-9")).toBeInTheDocument();
  });

  it("does not take a badge that is scanned while the PIN is being typed", async () => {
    const user = userEvent.setup();
    const timer = createFakeTimer();
    const reader = readerAnswering(["OP-9"]);
    renderSignIn({ badgeScanReader: reader, timer });

    await poll(timer);
    await user.click(screen.getByRole("button", { name: "1" }));

    // A second badge arrives while the PIN is being typed.
    reader.answer = { badgeIds: ["OP-OTHER"], isReachable: true };
    await poll(timer);

    // The badge that was already taken is still the one on screen: taking the second one would
    // throw away the PIN being typed.
    expect(screen.getByText("OP-9")).toBeInTheDocument();
    expect(screen.queryByText("OP-OTHER")).not.toBeInTheDocument();
  });

  it("lets the operator key the badge number in by hand", async () => {
    const user = userEvent.setup();
    renderSignIn();

    await user.type(screen.getByLabelText("Badge number"), "OP-42");

    expect(screen.getByLabelText("Badge number")).toHaveValue("OP-42");
  });

  it("offers the manual entry when the badge reader is not working", async () => {
    const timer = createFakeTimer();
    const reader = readerAnswering([], false);
    renderSignIn({ badgeScanReader: reader, timer });

    await poll(timer);

    expect(
      screen.getByText(
        "The badge reader is not working. Type your badge number instead.",
      ),
    ).toBeInTheDocument();
  });

  it("does not offer the manual entry when the badge reader is working", async () => {
    const timer = createFakeTimer();
    const reader = readerAnswering([]);
    renderSignIn({ badgeScanReader: reader, timer });

    await poll(timer);

    expect(
      screen.queryByText(
        "The badge reader is not working. Type your badge number instead.",
      ),
    ).not.toBeInTheDocument();
  });

  it("shows the PIN keypad once the badge is known", async () => {
    const user = userEvent.setup();
    renderSignIn();

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      screen.getByRole("group", { name: "PIN keypad" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Enter your PIN")).toBeInTheDocument();
  });

  it("shows an error and stays signed out when the PIN is wrong", async () => {
    const user = userEvent.setup();
    const session = createSessionStore(null);
    const client = clientAnswering(undefined, {
      code: "INVALID_CREDENTIALS",
      message: "Badge or PIN is not valid",
    });

    renderSignIn({ client, session });

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "3" }));
    await user.click(screen.getByRole("button", { name: "4" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(
        screen.getByText("That badge or PIN is not right. Try again."),
      ).toBeInTheDocument();
    });

    expect(session.getOperator()).toBeNull();
    expect(session.getToken()).toBeNull();
  });

  it("clears the PIN after a wrong one, so the next attempt starts from nothing", async () => {
    const user = userEvent.setup();
    const client = clientAnswering(undefined, {
      code: "INVALID_CREDENTIALS",
      message: "Badge or PIN is not valid",
    });

    renderSignIn({ client });

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(
        screen.getByText("That badge or PIN is not right. Try again."),
      ).toBeInTheDocument();
    });

    // The masked preview shows the four placeholders again, so the PIN is empty.
    expect(screen.getByLabelText("PIN entered so far")).toHaveTextContent(
      "••••",
    );
  });

  it("keeps the badge after a wrong PIN, so the operator does not have to scan again", async () => {
    const user = userEvent.setup();
    const client = clientAnswering(undefined, {
      code: "INVALID_CREDENTIALS",
      message: "Badge or PIN is not valid",
    });

    renderSignIn({ client });

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(
        screen.getByText("That badge or PIN is not right. Try again."),
      ).toBeInTheDocument();
    });

    // The badge is still on screen: the operator proved they hold it by scanning it, and the PIN
    // was the part they got wrong.
    expect(screen.getByText("OP-42")).toBeInTheDocument();
    expect(screen.getByText("Enter your PIN")).toBeInTheDocument();
  });

  it("says the station cannot be reached when it cannot be reached", async () => {
    const user = userEvent.setup();
    const client: ApiClient = {
      baseUrl: "http://station.test",
      async get<T>(): Promise<T> {
        return {} as T;
      },
      async post<T>(): Promise<T> {
        throw new ApiError(
          "STATION_UNREACHABLE",
          "The station could not be reached",
          { isUnreachable: true },
        );
      },
    };

    renderSignIn({ client });

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "The station cannot be reached. Try again in a moment.",
        ),
      ).toBeInTheDocument();
    });
  });

  it("signs the operator in when the badge and the PIN are right", async () => {
    const user = userEvent.setup();
    const { session } = renderSignIn();

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "2" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(session.getToken()).toBe("token-123");
    });
    expect(session.getOperator()?.name).toBe("R. Karim");
  });

  it("sends the badge and the PIN to the station", async () => {
    const user = userEvent.setup();
    const calls: unknown[] = [];
    const client: ApiClient = {
      baseUrl: "http://station.test",
      async get<T>(): Promise<T> {
        return {} as T;
      },
      async post<T>(path: string, body?: unknown): Promise<T> {
        calls.push({ path, body });
        return SIGNED_IN as T;
      },
    };

    renderSignIn({ client });

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "7" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(calls.length).toBe(1);
    });
    expect(calls[0]).toEqual({
      path: "/auth/sign-in",
      body: { badgeId: "OP-42", pin: "7" },
    });
  });

  it("will not go to the PIN step with an empty badge", async () => {
    const user = userEvent.setup();
    renderSignIn();

    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.queryByText("Enter your PIN")).not.toBeInTheDocument();
  });

  it("announces the error to a screen reader", async () => {
    const user = userEvent.setup();
    const client = clientAnswering(undefined, {
      code: "INVALID_CREDENTIALS",
      message: "Badge or PIN is not valid",
    });

    renderSignIn({ client });

    await user.type(screen.getByLabelText("Badge number"), "OP-42");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "1" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  it("does not read the scanner until the poll says so", () => {
    const { reader } = renderSignIn();

    expect(reader.reads).toBe(0);
  });
});
