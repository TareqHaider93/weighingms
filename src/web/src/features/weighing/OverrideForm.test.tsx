import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { OverrideForm } from "./OverrideForm";
import {
  emptyOverrideDraft,
  overrideFormState,
  type OverrideDraft,
} from "./override-model";

/**
 * The tests of the supervisor override form.
 *
 * **The form says what is missing** rather than letting the station refuse it, and **the PIN is
 * the supervisor's own secret**: it is typed into a password field, it is held in the form's own
 * state, and it is never put in an error message.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** Renders the form. */
function renderForm(
  draft: OverrideDraft = emptyOverrideDraft(),
  handlers: {
    readonly onChange?: (draft: OverrideDraft) => void;
    readonly onSubmit?: () => void;
    readonly onCancel?: () => void;
  } = {},
) {
  return render(
    <TextContext.Provider value={TEXT}>
      <OverrideForm
        draft={draft}
        model={overrideFormState(draft, TEXT)}
        onChange={handlers.onChange ?? (() => undefined)}
        onSubmit={handlers.onSubmit ?? (() => undefined)}
        onCancel={handlers.onCancel ?? (() => undefined)}
      />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the supervisor override form", () => {
  it("asks for a badge, a PIN and a reason", () => {
    renderForm();

    expect(
      screen.getByLabelText(TEXT.t("override.badgeLabel")),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(TEXT.t("override.pinLabel")),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(TEXT.t("override.reasonLabel")),
    ).toBeInTheDocument();
  });

  it("keeps the PIN in a password field, so it is not read over a shoulder", () => {
    renderForm();

    expect(screen.getByLabelText(TEXT.t("override.pinLabel"))).toHaveAttribute(
      "type",
      "password",
    );
  });

  it("disables the submit key while the form is empty", () => {
    renderForm();

    expect(
      screen.getByRole("button", { name: TEXT.t("override.submit") }),
    ).toBeDisabled();
  });

  it("disables the submit key while the reason is missing", () => {
    renderForm({ badgeId: "SUP-7", pin: "4711", reason: "" });

    expect(
      screen.getByRole("button", { name: TEXT.t("override.submit") }),
    ).toBeDisabled();
  });

  it("enables the submit key once the badge, the PIN and a reason are all there", () => {
    renderForm({
      badgeId: "SUP-7",
      pin: "4711",
      reason: "Approved.",
    });

    expect(
      screen.getByRole("button", { name: TEXT.t("override.submit") }),
    ).toBeEnabled();
  });

  it("says what it is still missing", () => {
    renderForm({ badgeId: "SUP-7", pin: "", reason: "" });

    expect(
      screen.getByText(
        TEXT.tf("override.missing", {
          fields: `${TEXT.t("override.pinLabel")}, ${TEXT.t("override.reasonLabel")}`,
        }),
      ),
    ).toBeInTheDocument();
  });

  it("says nothing is missing once the form is complete", () => {
    renderForm({ badgeId: "SUP-7", pin: "4711", reason: "Approved." });

    expect(document.querySelector(".override-missing")).toBeNull();
  });

  it("calls back with the new draft when a field is typed into", () => {
    const onChange = vi.fn();

    renderForm(emptyOverrideDraft(), { onChange });

    // `fireEvent.change` is the way a controlled input is changed: it sets the value and fires the
    // event React listens for. Assigning to `.value` and dispatching a raw event would not.
    fireEvent.change(screen.getByLabelText(TEXT.t("override.reasonLabel")), {
      target: { value: "Approved." },
    });

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "Approved." }),
    );
  });

  it("calls back when the form is submitted", () => {
    const onSubmit = vi.fn();

    renderForm(
      { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
      { onSubmit },
    );

    screen.getByRole("button", { name: TEXT.t("override.submit") }).click();

    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("calls back when the operator goes back", () => {
    const onCancel = vi.fn();

    renderForm(emptyOverrideDraft(), { onCancel });

    screen.getByRole("button", { name: TEXT.t("override.cancel") }).click();

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows that it is working while the attempt is in flight", () => {
    render(
      <TextContext.Provider value={TEXT}>
        <OverrideForm
          draft={{ badgeId: "SUP-7", pin: "4711", reason: "Approved." }}
          model={overrideFormState(
            { badgeId: "SUP-7", pin: "4711", reason: "Approved." },
            TEXT,
          )}
          isWorking
          onChange={() => undefined}
          onSubmit={() => undefined}
          onCancel={() => undefined}
        />
      </TextContext.Provider>,
    );

    expect(
      screen.getByRole("button", { name: TEXT.t("override.working") }),
    ).toBeInTheDocument();
  });

  it("never shows the PIN anywhere but its own field", () => {
    renderForm({ badgeId: "SUP-7", pin: "4711", reason: "Approved." });

    // The PIN is typed into the field and nowhere else: not in the hint, not in the missing
    // message, not in the heading.
    const field = screen.getByLabelText(TEXT.t("override.pinLabel"));
    expect(field).toHaveValue("4711");
    // The rendered text of the screen carries no PIN: a password field's value is not text.
    expect(document.body.textContent).not.toContain("4711");
  });
});
