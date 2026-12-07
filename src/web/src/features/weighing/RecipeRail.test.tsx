import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  B_24187_COMPONENTS,
  B_24187_VIEW,
  railOf,
} from "../../test/weighing-fixtures";
import { TextContext, createTextReader } from "../../text/use-text";
import { RecipeRail } from "./RecipeRail";

/**
 * The tests of the recipe rail.
 *
 * The rail is rendered with the reader the app uses, so the words on screen are the words the
 * text table holds — and a test that asserts on them is asserting on the table, not on a literal
 * in the component.
 */

/** Renders the rail with the mockup's scenario. */
function renderRail(onSelect?: (chemicalId: string) => void) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <RecipeRail model={railOf()} onSelect={onSelect} />
    </TextContext.Provider>,
  );
}

/** The row of a component, found by its name. */
function rowOf(name: string): HTMLElement {
  const row = screen.getByRole("button", { name: new RegExp(name) });
  return row;
}

describe("the recipe rail", () => {
  it("shows the batch and how far the recipe has got", () => {
    renderRail();

    expect(screen.getByText("B-24187")).toBeInTheDocument();
    expect(screen.getByText("2 of 5 components weighed")).toBeInTheDocument();
  });

  it("lists all five components of the recipe", () => {
    renderRail();

    expect(
      screen.getByRole("button", { name: /Remazol Brill. Blue RSPL/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Remazol Red RB/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Remazol Yellow RGB/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Sodium Sulphate/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Soda Ash/ }),
    ).toBeInTheDocument();
  });

  it("shows each component's name, code, target, scale and state", () => {
    renderRail();

    const yellow = rowOf("Remazol Yellow RGB");
    expect(within(yellow).getByText(/DYE-4471/)).toBeInTheDocument();
    expect(within(yellow).getByText("0.0940 kg")).toBeInTheDocument();
    expect(within(yellow).getByText(/Precision Scale/)).toBeInTheDocument();
    expect(within(yellow).getByText(/WEIGHING/)).toBeInTheDocument();
  });

  it("shows the target of a component in kilograms, with the decimals of its scale", () => {
    renderRail();

    expect(
      within(rowOf("Remazol Yellow RGB")).getByText("0.0940 kg"),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Sodium Sulphate")).getByText("24.000 kg"),
    ).toBeInTheDocument();
  });

  it("shows a weighed component's actual", () => {
    renderRail();

    const blue = rowOf("Remazol Brill. Blue RSPL");
    expect(within(blue).getByText(/WEIGHED/)).toBeInTheDocument();
    expect(within(blue).getByText(/Actual 1.2415 kg/)).toBeInTheDocument();
  });

  it("shows the three states apart by their state word", () => {
    renderRail();

    expect(
      within(rowOf("Remazol Brill. Blue RSPL")).getByText(/WEIGHED/),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Remazol Yellow RGB")).getByText(/WEIGHING/),
    ).toBeInTheDocument();
    expect(
      within(rowOf("Sodium Sulphate")).getByText(/PENDING/),
    ).toBeInTheDocument();
  });

  it("gives each state a different glyph, so they are apart without colour", () => {
    renderRail();

    // The glyph lives in the state's own cell, beside the state word. The row's leading column
    // carries the kind marker — a shape, not a glyph — so it is not read here.
    const glyphOf = (name: string): string =>
      within(rowOf(name))
        .getAllByText(/[○▸✓≠]\s*$/)
        .map((node) => node.textContent?.trim() ?? "")
        .find((text) => text.length > 0) ?? "";

    expect(glyphOf("Sodium Sulphate")).toBe("○");
    expect(glyphOf("Remazol Yellow RGB")).toBe("▸");
    expect(glyphOf("Remazol Brill. Blue RSPL")).toBe("✓");
  });

  it("marks a dye and an auxiliary apart by the shape of their marker, not by colour", () => {
    renderRail();

    const markerOf = (name: string): HTMLElement | null => {
      const marker = rowOf(name).querySelector(".comp-kind");
      return marker instanceof HTMLElement ? marker : null;
    };

    // The marker is a shape: a dye is a solid bar and an auxiliary an outlined one, so the two are
    // told apart on a monochrome terminal as well as on a colour one.
    expect(markerOf("Remazol Yellow RGB")).toHaveAttribute("data-kind", "dye");
    expect(markerOf("Sodium Sulphate")).toHaveAttribute(
      "data-kind",
      "auxiliary",
    );
  });

  it("marks the active component and the suggestion", () => {
    renderRail();

    expect(rowOf("Remazol Yellow RGB")).toHaveAttribute("data-active", "true");
    expect(rowOf("Sodium Sulphate")).toHaveAttribute("data-suggested", "true");
    expect(rowOf("Sodium Sulphate")).toHaveAttribute("data-active", "false");
  });

  it("shows which component the station suggests next", () => {
    renderRail();

    expect(
      within(rowOf("Sodium Sulphate")).getByText("Next"),
    ).toBeInTheDocument();
  });

  it("marks an overridden component as overridden", () => {
    const overridden = B_24187_COMPONENTS.map((component) =>
      component.chemicalId === "AUX-0101"
        ? { ...component, state: "OVERRIDDEN" as const }
        : component,
    );

    render(
      <TextContext.Provider value={createTextReader()}>
        <RecipeRail
          model={railOf({
            ...B_24187_VIEW,
            session: { ...B_24187_VIEW.session, components: overridden },
          })}
          onSelect={undefined}
        />
      </TextContext.Provider>,
    );

    expect(
      within(rowOf("Sodium Sulphate")).getByText(/OVERRIDDEN/),
    ).toBeInTheDocument();
    expect(within(rowOf("Sodium Sulphate")).getAllByText(/≠/)).not.toHaveLength(
      0,
    );
  });

  it("counts an overridden component in the progress", () => {
    const overridden = B_24187_COMPONENTS.map((component) =>
      component.chemicalId === "AUX-0101"
        ? { ...component, state: "OVERRIDDEN" as const }
        : component,
    );

    render(
      <TextContext.Provider value={createTextReader()}>
        <RecipeRail
          model={railOf({
            ...B_24187_VIEW,
            session: { ...B_24187_VIEW.session, components: overridden },
          })}
          onSelect={undefined}
        />
      </TextContext.Provider>,
    );

    expect(screen.getByText("3 of 5 components weighed")).toBeInTheDocument();
  });

  it("does not let a finished component be chosen", () => {
    renderRail();

    expect(rowOf("Remazol Brill. Blue RSPL")).toBeDisabled();
    expect(rowOf("Sodium Sulphate")).toBeEnabled();
  });

  it("says the chosen component to the caller", async () => {
    const onSelect = vi.fn();
    renderRail(onSelect);

    await userEvent.click(rowOf("Sodium Sulphate"));

    expect(onSelect).toHaveBeenCalledWith("AUX-0101");
  });

  it("gives each row an accessible name that says what the row is", () => {
    renderRail();

    expect(
      screen.getByRole("button", {
        name: "Remazol Yellow RGB, DYE-4471, target 0.0940 kg, Precision Scale, Weighing",
      }),
    ).toBeInTheDocument();
  });

  it("gives the rail itself an accessible name", () => {
    renderRail();

    expect(
      screen.getByRole("complementary", { name: "Recipe components" }),
    ).toBeInTheDocument();
  });
});
