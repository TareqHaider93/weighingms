import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { QuitConfirm } from "./QuitConfirm";

/**
 * The tests of the quit confirmation.
 *
 * **Quitting abandons the attempt**, so it is confirmed before it happens — and the confirmation
 * is the station's own panel, not the browser's `confirm()`, which cannot be translated with the
 * rest of the screen and does not carry the terminal's touch targets.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** Renders the confirmation. */
function renderConfirm(
  isOpen: boolean,
  handlers: {
    readonly onConfirm?: () => void;
    readonly onCancel?: () => void;
  } = {},
) {
  return render(
    <TextContext.Provider value={TEXT}>
      <QuitConfirm
        isOpen={isOpen}
        onConfirm={handlers.onConfirm ?? (() => undefined)}
        onCancel={handlers.onCancel ?? (() => undefined)}
      />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the quit confirmation", () => {
  it("is not shown until the operator asks to quit", () => {
    renderConfirm(false);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is shown as a dialog with its own name", () => {
    renderConfirm(true);

    expect(
      screen.getByRole("dialog", { name: TEXT.t("quit.title") }),
    ).toBeInTheDocument();
  });

  it("says what quitting does", () => {
    renderConfirm(true);

    expect(screen.getByText(TEXT.t("quit.body"))).toBeInTheDocument();
  });

  it("calls back when the operator confirms the quit", () => {
    const onConfirm = vi.fn();

    renderConfirm(true, { onConfirm });

    screen.getByRole("button", { name: TEXT.t("quit.confirm") }).click();

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("calls back when the operator goes back", () => {
    const onCancel = vi.fn();

    renderConfirm(true, { onCancel });

    screen.getByRole("button", { name: TEXT.t("quit.cancel") }).click();

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
