import { cleanup, render, screen } from "@testing-library/react";
import { WeightClassification } from "@weighingms/shared";
import { afterEach, describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { readingOf, statusOf } from "../../test/weighing-fixtures";
import { StatusLine } from "./StatusLine";

/**
 * The tests of the status line.
 *
 * The line is rendered with the reader the app uses, so the words on screen are the words the text
 * table holds — and a test that asserts on them is asserting on the table, not on a literal in the
 * component.
 */

/** A settled reading of the given net weight. */
const STABLE = readingOf(93_600);

/** Renders the line with the mockup's scenario. */
function renderLine(
  classification: WeightClassification | null = null,
  options: {
    readonly hasComponent?: boolean;
    readonly isScaleAvailable?: boolean;
    readonly hints?: {
      readonly isTargetAchieved: boolean;
      readonly isApproaching: boolean;
    };
  } = {},
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <StatusLine
        model={statusOf(
          STABLE,
          classification === null
            ? null
            : {
                classification,
                hints: options.hints ?? {
                  isTargetAchieved: false,
                  isApproaching: false,
                },
                surplus:
                  classification === WeightClassification.OVER
                    ? { amountMg: 6_000, percentOfTarget: 6.38 }
                    : null,
              },
          options,
        )}
      />
    </TextContext.Provider>,
  );
}

// A test that renders the line twice must clear the first screen out of the way, or the queries
// find two lines.
afterEach(() => {
  cleanup();
});

describe("the status line", () => {
  it("is a live region, so the sentence that changes is announced", () => {
    renderLine();

    const line = screen.getByRole("status", { name: "Weighing status" });
    expect(line).toHaveAttribute("aria-live", "polite");
  });

  it("says that more chemical is required when the reading is under", () => {
    renderLine(WeightClassification.UNDER);

    expect(screen.getByText(/More chemical is required\./)).toBeInTheDocument();
  });

  it("says that the requirement is satisfied when the reading is acceptable", () => {
    renderLine(WeightClassification.ACCEPTABLE);

    expect(
      screen.getByText(/The requirement is satisfied\./),
    ).toBeInTheDocument();
  });

  it("says that the quantity is excessive when the reading is over", () => {
    renderLine(WeightClassification.OVER);

    expect(screen.getByText(/The quantity is excessive\./)).toBeInTheDocument();
  });

  it("names the surplus in the message when the reading is over", () => {
    renderLine(WeightClassification.OVER);

    expect(screen.getByText(/The surplus is 0.0064 kg\./)).toBeInTheDocument();
  });

  it("gives the three verdicts three different glyphs, so they are apart without colour", () => {
    const glyphOf = (): string =>
      screen.getByRole("status").querySelector(".status-glyph")?.textContent ??
      "";

    renderLine(WeightClassification.UNDER);
    expect(glyphOf()).toBe("▼");
    cleanup();

    renderLine(WeightClassification.ACCEPTABLE);
    expect(glyphOf()).toBe("●");
    cleanup();

    renderLine(WeightClassification.OVER);
    expect(glyphOf()).toBe("▲");
  });

  it("gives the line a different shape for each verdict, so it is apart in greyscale", () => {
    const zoneOf = (): string | null =>
      screen.getByRole("status").getAttribute("data-zone");

    renderLine(WeightClassification.UNDER);
    expect(zoneOf()).toBe("under");
    cleanup();

    renderLine(WeightClassification.ACCEPTABLE);
    expect(zoneOf()).toBe("ok");
    cleanup();

    renderLine(WeightClassification.OVER);
    expect(zoneOf()).toBe("over");
  });

  it("says the scale is not answering before it says anything about the weight", () => {
    renderLine(WeightClassification.ACCEPTABLE, { isScaleAvailable: false });

    expect(
      screen.getByText(/The scale is not answering\./),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/The requirement is satisfied\./),
    ).not.toBeInTheDocument();
  });

  it("says there is nothing to weigh when no component is chosen", () => {
    renderLine(WeightClassification.ACCEPTABLE, { hasComponent: false });

    expect(
      screen.getByText(/Choose a component from the recipe/),
    ).toBeInTheDocument();
  });

  it("says the weight is still settling before it gives a verdict", () => {
    render(
      <TextContext.Provider value={createTextReader()}>
        <StatusLine
          model={statusOf({
            ...readingOf(93_600),
            isStable: false,
          })}
        />
      </TextContext.Provider>,
    );

    expect(
      screen.getByText(/The weight is still settling\./),
    ).toBeInTheDocument();
  });

  it("names the situation it is in, so the state is a word as well as a shape", () => {
    renderLine(WeightClassification.OVER);

    expect(screen.getByRole("status")).toHaveAttribute(
      "data-situation",
      "OVER",
    );
  });

  it("shows the approaching hint beside the message", () => {
    renderLine(WeightClassification.UNDER, {
      hints: { isTargetAchieved: false, isApproaching: true },
    });

    expect(screen.getByText("Approaching")).toBeInTheDocument();
  });

  it("shows the target-achieved hint beside the message", () => {
    renderLine(WeightClassification.ACCEPTABLE, {
      hints: { isTargetAchieved: true, isApproaching: false },
    });

    expect(screen.getByText("Target achieved")).toBeInTheDocument();
  });

  it("shows no hint when the kernel gave none", () => {
    renderLine(WeightClassification.UNDER);

    expect(screen.queryByText("Approaching")).not.toBeInTheDocument();
    expect(screen.queryByText("Target achieved")).not.toBeInTheDocument();
  });
});
