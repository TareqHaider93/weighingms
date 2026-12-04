import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { ConfirmRefusalPanel } from "./ConfirmRefusalPanel";

/**
 * The tests of the panel that shows why the station refused a confirmation.
 *
 * **This is the operator-safety-critical surface of the screen.** A confirmation the station
 * refused must never look like one that succeeded: the operator would carry on with a weighing
 * that was never recorded.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** Renders the panel. */
function renderPanel(
  isVisible: boolean,
  reasons: readonly string[],
  message: string | null = null,
) {
  return render(
    <TextContext.Provider value={TEXT}>
      <ConfirmRefusalPanel
        isVisible={isVisible}
        reasons={reasons}
        message={message}
      />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the confirmation refusal panel", () => {
  it("is an alert, so a screen reader says it as soon as it appears", () => {
    renderPanel(true, ["LOT_UNCONFIRMED"]);

    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("is not shown at all when there is no refusal", () => {
    renderPanel(false, ["LOT_UNCONFIRMED"]);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows every reason the station gave, one per line", () => {
    renderPanel(true, ["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"]);

    const reasons = within(screen.getByRole("alert")).getAllByRole("listitem");
    expect(reasons).toHaveLength(2);
    expect(reasons[0]?.textContent).toBe(
      TEXT.t("actions.reasons.LOT_UNCONFIRMED"),
    );
    expect(reasons[1]?.textContent).toBe(
      TEXT.t("actions.reasons.CONTAINER_UNCONFIRMED"),
    );
  });

  it("shows a reason the text table does not know as the station wrote it", () => {
    // A reason this build cannot word must still be visible: a refusal that cannot be read is
    // worse than one that names a condition the table has no word for.
    renderPanel(true, ["A_CONDITION_THIS_BUILD_DOES_NOT_KNOW"]);

    expect(
      screen.getByText("A_CONDITION_THIS_BUILD_DOES_NOT_KNOW"),
    ).toBeInTheDocument();
  });

  it("shows the station's own sentence beside the reasons", () => {
    renderPanel(true, ["LOT_UNCONFIRMED"], "The lot has not been confirmed.");

    expect(
      screen.getByText("The lot has not been confirmed."),
    ).toBeInTheDocument();
  });

  it("shows the sentence when there are no reasons", () => {
    // A refusal that names no condition is still a refusal, and the sentence is all there is.
    renderPanel(true, [], "The lot has not been confirmed.");

    expect(
      screen.getByText("The lot has not been confirmed."),
    ).toBeInTheDocument();
  });

  it("shows no list when the station named no reason", () => {
    renderPanel(true, []);

    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("has a heading that says the confirmation was blocked", () => {
    renderPanel(true, ["LOT_UNCONFIRMED"]);

    expect(
      screen.getByText(TEXT.t("errors.confirmationBlocked")),
    ).toBeInTheDocument();
  });
});
