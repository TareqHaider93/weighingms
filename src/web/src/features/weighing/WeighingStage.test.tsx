import { cleanup, render, screen, within } from "@testing-library/react";
import { WeightClassification } from "@weighingms/shared";
import { afterEach, describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import {
  barOf,
  railOf,
  readoutOf,
  readingOf,
  statusOf,
} from "../../test/weighing-fixtures";
import { WeighingStage } from "./WeighingStage";

/**
 * The tests of the weighing stage, and the greyscale check.
 *
 * The stage is the whole weighing screen's body: the rail, the readout, the bar and the status
 * line. The greyscale check lives here, because it is a property of the stage as a whole: no part
 * of the screen may be told apart by hue alone.
 */

/** The mockup's own reading of 100 g against Yellow RGB's 94 g target. */
const OVER_READING = readingOf(100_000);

/** The verdict the API would attach to that reading. */
const OVER_RESULT = {
  classification: WeightClassification.OVER,
  hints: { isTargetAchieved: false, isApproaching: false },
  surplus: { amountMg: 6_000, percentOfTarget: 6.38 },
};

/** Renders the stage with the mockup's scenario. */
function renderStage(
  classification: WeightClassification | null = null,
  result = classification === null
    ? null
    : classification === WeightClassification.OVER
      ? OVER_RESULT
      : {
          classification,
          hints: { isTargetAchieved: false, isApproaching: false },
          surplus: null,
        },
) {
  const reading = classification === null ? null : OVER_READING;

  return render(
    <TextContext.Provider value={createTextReader()}>
      <WeighingStage
        rail={railOf()}
        readout={readoutOf(reading, result)}
        bar={barOf(reading, result)}
        status={statusOf(reading, result)}
        onSelect={undefined}
      />
    </TextContext.Provider>,
  );
}

// A test that renders the stage twice must clear the first screen out of the way, or the queries
// find two of everything.
afterEach(() => {
  cleanup();
});

describe("the weighing stage", () => {
  it("shows the rail, the readout, the bar and the status line together", () => {
    renderStage();

    expect(
      screen.getByRole("complementary", { name: "Recipe components" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Live weight readout" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("progressbar", { name: "Weighing progress" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Weighing status" }),
    ).toBeInTheDocument();
  });

  it("shows the same reading in the readout, the bar and the status line", () => {
    renderStage(WeightClassification.OVER);

    // The readout says the weight on the scale.
    expect(
      within(
        screen.getByRole("group", { name: "Live weight readout" }),
      ).getByText("0.1000"),
    ).toBeInTheDocument();
    // The status line says what it means.
    expect(screen.getByText(/The quantity is excessive\./)).toBeInTheDocument();
    // The bar shows the fill at the same weight.
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "3",
    );
  });

  it("keeps the batch and the progress in the rail's head", () => {
    renderStage();

    expect(screen.getByText("B-24187")).toBeInTheDocument();
    expect(screen.getByText("2 of 5 components weighed")).toBeInTheDocument();
  });
});

describe("the greyscale check", () => {
  it("tells the three component states apart by their word, without any colour", () => {
    renderStage();

    const rail = screen.getByRole("complementary", {
      name: "Recipe components",
    });
    // Two of the five components are pending, so the word appears twice.
    expect(within(rail).getAllByText("PENDING")).toHaveLength(2);
    expect(within(rail).getByText("WEIGHING")).toBeInTheDocument();
    expect(within(rail).getAllByText("WEIGHED")).toHaveLength(2);
  });

  it("tells the three component states apart by their glyph, without any colour", () => {
    renderStage();

    const rail = screen.getByRole("complementary", {
      name: "Recipe components",
    });
    const glyphs = within(rail)
      .getAllByText(/[○▸✓≠]/)
      .map((node) => node.textContent?.trim());

    expect(glyphs).toContain("○");
    expect(glyphs).toContain("▸");
    expect(glyphs).toContain("✓");
  });

  it("tells the three verdicts apart by their glyph, without any colour", () => {
    const glyphOf = (): string =>
      screen.getByRole("status").querySelector(".status-glyph")?.textContent ??
      "";

    renderStage(WeightClassification.UNDER);
    expect(glyphOf()).toBe("▼");
    cleanup();

    renderStage(WeightClassification.ACCEPTABLE);
    expect(glyphOf()).toBe("●");
    cleanup();

    renderStage(WeightClassification.OVER);
    expect(glyphOf()).toBe("▲");
  });

  it("tells the three verdicts apart by the shape of the status line's border", () => {
    const zoneOf = (): string | null =>
      screen.getByRole("status").getAttribute("data-zone");

    renderStage(WeightClassification.UNDER);
    expect(zoneOf()).toBe("under");
    cleanup();

    renderStage(WeightClassification.ACCEPTABLE);
    expect(zoneOf()).toBe("ok");
    cleanup();

    renderStage(WeightClassification.OVER);
    expect(zoneOf()).toBe("over");
  });

  it("marks the band's edges by shape, so the tolerance is visible without colour", () => {
    renderStage();

    // The band is a block and the target is a line: two shapes, not two hues.
    expect(screen.getByTestId("band")).toHaveClass("band");
    expect(screen.getByTestId("target-line")).toHaveClass("target-line");
  });

  it("marks the active component and the suggestion by their own attributes", () => {
    renderStage();

    const rail = screen.getByRole("complementary", {
      name: "Recipe components",
    });
    const rows = within(rail).getAllByRole("button");

    expect(rows[2]).toHaveAttribute("data-active", "true");
    expect(rows[3]).toHaveAttribute("data-suggested", "true");
  });
});
