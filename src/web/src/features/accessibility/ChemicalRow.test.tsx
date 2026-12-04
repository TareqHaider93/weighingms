import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { ChemicalRow } from "./ChemicalRow";

/**
 * One chemical's row in the recipe.
 *
 * **The story's edge case is the reason this component exists:** *"Very long chemical names → Wrap
 * without hiding the quantity."* The tests below check both halves of that: the name wraps, and the
 * quantity is still there.
 */

const SOURCE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const APP_CSS = join(SOURCE_ROOT, "styles", "app.css");

/** A trade name long enough to need a second line. */
const LONG_NAME =
  "Remazol Brilliant Blue RSGL 150% Granular Powder Dye For Exhaust Dyeing";

/** Renders the row with the English text table. */
function renderRow(
  props: Partial<React.ComponentProps<typeof ChemicalRow>> = {},
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <ChemicalRow
        name="Navy 2B"
        code="DYE-1180"
        quantity="1.240 kg"
        {...props}
      />
    </TextContext.Provider>,
  );
}

describe("the chemical's row", () => {
  it("shows the name, the code and the quantity", () => {
    renderRow();

    expect(screen.getByText("Navy 2B")).toBeDefined();
    expect(screen.getByText("DYE-1180")).toBeDefined();
    expect(screen.getByText("1.240 kg")).toBeDefined();
  });

  it("shows the quantity actually weighed when there is one", () => {
    renderRow({ actual: "1.242 kg" });

    expect(screen.getByText("1.242 kg")).toBeDefined();
  });

  it("shows no weighed quantity when the component is not done", () => {
    renderRow();

    expect(screen.queryByText("1.242 kg")).toBeNull();
  });

  it("carries the state as a data attribute", () => {
    const { container } = renderRow({ state: "active" });

    expect(
      container.querySelector(".chemical")?.getAttribute("data-state"),
    ).toBe("active");
  });

  it("names the quantity for a screen reader", () => {
    renderRow();

    const quantity = screen.getByLabelText("Target quantity: 1.240 kg");
    expect(quantity).toBeDefined();
  });

  it("names the weighed quantity for a screen reader", () => {
    renderRow({ actual: "1.242 kg" });

    expect(screen.getByLabelText("Weighed quantity: 1.242 kg")).toBeDefined();
  });
});

describe("a very long chemical name", () => {
  it("is shown in full rather than cut off", () => {
    renderRow({ name: LONG_NAME });

    expect(screen.getByText(LONG_NAME)).toBeDefined();
  });

  it("does not hide the quantity", () => {
    renderRow({ name: LONG_NAME, quantity: "1.240 kg" });

    // **The quantity is the number the operator is working to.** A long trade name must not push it
    // out of the row.
    expect(screen.getByText("1.240 kg")).toBeDefined();
  });

  it("wraps the name in the stylesheet", () => {
    const sheet = readFileSync(APP_CSS, "utf8");

    expect(sheet).toMatch(
      /\.chemical-name\s*\{[^}]*overflow-wrap:\s*anywhere/s,
    );
  });

  it("keeps the quantity on one line in the stylesheet", () => {
    const sheet = readFileSync(APP_CSS, "utf8");

    expect(sheet).toMatch(
      /\.chemical-quantity[^{]*\{[^}]*white-space:\s*nowrap/s,
    );
  });
});

describe("the name is text, never markup", () => {
  it("shows a name carrying markup as text", () => {
    const { container } = renderRow({
      name: "<img src=x onerror=alert(1)>",
    });

    // **React escapes it.** The markup arrives as characters, and nothing is turned into an element.
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeDefined();
  });

  it("builds the row from elements rather than from a string of markup", () => {
    renderRow();

    // The mockup builds this row with `innerHTML`. This one does not.
    expect(screen.getByText("Navy 2B").tagName).toBe("SPAN");
  });
});
