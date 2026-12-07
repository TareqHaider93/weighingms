import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { ActionKeys } from "./ActionKeys";
import type { ActionModel } from "./action-model";

/**
 * The tests of the action keys.
 *
 * **The OK key is disabled until the station would accept the confirmation**, and **the reason it
 * is disabled is shown** — a key that is greyed out with no explanation leaves the operator
 * guessing.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** The keys' states when everything is in order. */
const READY: ActionModel = {
  canConfirm: true,
  canRetare: true,
  canQuit: true,
  canOverride: true,
  disabledReasons: [],
};

/** Renders the keys. */
function renderKeys(
  model: ActionModel = READY,
  handlers: {
    readonly onConfirm?: () => void;
    readonly onRetare?: () => void;
    readonly onQuit?: () => void;
    readonly onOverride?: () => void;
  } = {},
) {
  return render(
    <TextContext.Provider value={TEXT}>
      <ActionKeys
        model={model}
        onConfirm={handlers.onConfirm}
        onRetare={handlers.onRetare}
        onQuit={handlers.onQuit}
        onOverride={handlers.onOverride}
      />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the action keys", () => {
  it("shows all four of them", () => {
    renderKeys();

    expect(screen.getByRole("button", { name: /OK/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Re-tare/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Quit/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Supervisor override/ }),
    ).toBeInTheDocument();
  });

  it("carries the mockup's function-key labels", () => {
    renderKeys();

    // F1, F2 and F4 are the mockup's own, so the operator finds them by the label the terminal's
    // hardware keys carry.
    expect(screen.getByText("F1")).toBeInTheDocument();
    expect(screen.getByText("F2")).toBeInTheDocument();
    expect(screen.getByText("F4")).toBeInTheDocument();
  });

  it("disables the OK key when the model says it must be disabled", () => {
    renderKeys({ ...READY, canConfirm: false });

    expect(screen.getByRole("button", { name: /OK/ })).toBeDisabled();
  });

  it("enables the OK key when the model says it may be pressed", () => {
    renderKeys();

    expect(screen.getByRole("button", { name: /OK/ })).toBeEnabled();
  });

  it("shows why the OK key is disabled", () => {
    renderKeys({
      ...READY,
      canConfirm: false,
      disabledReasons: [TEXT.t("actions.reasons.LOT_UNCONFIRMED")],
    });

    expect(
      screen.getByText(TEXT.t("actions.reasons.LOT_UNCONFIRMED")),
    ).toBeInTheDocument();
  });

  it("shows every reason the OK key is disabled, one per line", () => {
    renderKeys({
      ...READY,
      canConfirm: false,
      disabledReasons: [
        TEXT.t("actions.reasons.LOT_UNCONFIRMED"),
        TEXT.t("actions.reasons.CONTAINER_UNCONFIRMED"),
      ],
    });

    const reasons = document.querySelectorAll(".actions-reason");
    expect(reasons).toHaveLength(2);
    expect(reasons[0]?.textContent).toBe(
      TEXT.t("actions.reasons.LOT_UNCONFIRMED"),
    );
    expect(reasons[1]?.textContent).toBe(
      TEXT.t("actions.reasons.CONTAINER_UNCONFIRMED"),
    );
  });

  it("shows no reason when there is none", () => {
    renderKeys();

    expect(document.querySelectorAll(".actions-reason")).toHaveLength(0);
  });

  it("calls back when each key is pressed", () => {
    const onConfirm = vi.fn();
    const onRetare = vi.fn();
    const onQuit = vi.fn();
    const onOverride = vi.fn();

    renderKeys(READY, { onConfirm, onRetare, onQuit, onOverride });

    screen.getByRole("button", { name: /OK/ }).click();
    screen.getByRole("button", { name: /Re-tare/ }).click();
    screen.getByRole("button", { name: /Quit/ }).click();
    screen.getByRole("button", { name: /Supervisor override/ }).click();

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onRetare).toHaveBeenCalledTimes(1);
    expect(onQuit).toHaveBeenCalledTimes(1);
    expect(onOverride).toHaveBeenCalledTimes(1);
  });

  it("disables every key while an action is in flight", () => {
    renderKeys(READY);

    // The screen re-renders with the working action; the keys are disabled then.
    cleanup();
    render(
      <TextContext.Provider value={TEXT}>
        <ActionKeys model={READY} workingAction="confirm" />
      </TextContext.Provider>,
    );

    expect(screen.getByRole("button", { name: /OK/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Re-tare/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Quit/ })).toBeDisabled();
  });
});
