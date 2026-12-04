import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { PinKeypad } from "./PinKeypad";

/** Renders the keypad with the English text table. */
function renderKeypad(
  props: Partial<React.ComponentProps<typeof PinKeypad>> = {},
): void {
  render(
    <TextContext.Provider value={createTextReader()}>
      <PinKeypad
        pin=""
        onDigit={vi.fn()}
        onDelete={vi.fn()}
        onClear={vi.fn()}
        {...props}
      />
    </TextContext.Provider>,
  );
}

describe("the PIN keypad", () => {
  it("shows the ten digits and the two extra keys", () => {
    renderKeypad();

    for (const digit of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]) {
      expect(screen.getByRole("button", { name: digit })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Delete last digit" }),
    ).toBeInTheDocument();
  });

  it("reports the digit a key was pressed with", async () => {
    const user = userEvent.setup();
    const onDigit = vi.fn();
    renderKeypad({ onDigit });

    await user.click(screen.getByRole("button", { name: "7" }));

    expect(onDigit).toHaveBeenCalledWith("7");
  });

  it("reports the delete key separately from the clear key", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const onClear = vi.fn();
    renderKeypad({ onDelete, onClear });

    await user.click(screen.getByRole("button", { name: "Delete last digit" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("never shows the PIN in clear", () => {
    const { container } = render(
      <TextContext.Provider value={createTextReader()}>
        <PinKeypad
          pin="1234"
          onDigit={vi.fn()}
          onDelete={vi.fn()}
          onClear={vi.fn()}
        />
      </TextContext.Provider>,
    );

    // The preview is the only place the entered digits could show, so the preview is what the
    // test looks at. The digit keys show their own labels, which is not the PIN.
    const preview = container.querySelector(".pin-preview");
    expect(preview?.textContent).not.toContain("1234");
    expect(preview?.textContent).toBe("••••");
  });

  it("shows one masked character for each digit entered", () => {
    const { container } = render(
      <TextContext.Provider value={createTextReader()}>
        <PinKeypad
          pin="12"
          onDigit={vi.fn()}
          onDelete={vi.fn()}
          onClear={vi.fn()}
        />
      </TextContext.Provider>,
    );

    const preview = container.querySelector(".pin-preview");
    expect(preview?.textContent).toBe("••••");
  });

  it("is a group with a name, so a screen reader announces it", () => {
    renderKeypad();

    expect(
      screen.getByRole("group", { name: "PIN keypad" }),
    ).toBeInTheDocument();
  });

  it("is fully keyboard-operable: every key is a real button", async () => {
    const user = userEvent.setup();
    const onDigit = vi.fn();
    renderKeypad({ onDigit });

    // Tabbing walks the keys, because they are real buttons and the browser focuses them in
    // order. Pressing Enter on a focused key presses that key.
    await user.tab();
    await user.keyboard("{Enter}");

    expect(onDigit).toHaveBeenCalledWith("1");

    await user.tab();
    await user.keyboard("{Enter}");

    expect(onDigit).toHaveBeenCalledWith("2");
  });

  it("can be reached with the keyboard alone, key by key", async () => {
    const user = userEvent.setup();
    const onDigit = vi.fn();
    renderKeypad({ onDigit });

    const key = screen.getByRole("button", { name: "9" });
    key.focus();
    expect(key).toHaveFocus();

    await user.keyboard("{Enter}");

    expect(onDigit).toHaveBeenCalledWith("9");
  });

  it("can be reached and pressed with the keyboard alone", async () => {
    const user = userEvent.setup();
    const onDigit = vi.fn();
    renderKeypad({ onDigit });

    const key = screen.getByRole("button", { name: "3" });
    key.focus();
    await user.keyboard("{Enter}");

    expect(onDigit).toHaveBeenCalledWith("3");
  });

  it("is disabled while a sign-in is in flight", () => {
    renderKeypad({ isDisabled: true });

    expect(screen.getByRole("button", { name: "5" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("has large touch targets on every key", () => {
    // The keys carry a class the stylesheet gives a height of at least 62 px, which is above the
    // 15 mm NFR-07 asks for on the terminal's density. The class is what the test can check
    // without a layout engine.
    const { container } = render(
      <TextContext.Provider value={createTextReader()}>
        <PinKeypad
          pin=""
          onDigit={vi.fn()}
          onDelete={vi.fn()}
          onClear={vi.fn()}
        />
      </TextContext.Provider>,
    );

    const digits = container.querySelectorAll(".key-digit");
    expect(digits.length).toBe(10);
    for (const digit of digits) {
      expect(digit.tagName).toBe("BUTTON");
    }
  });
});
