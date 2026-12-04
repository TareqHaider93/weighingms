import { render, screen } from "@testing-library/react";
import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { barOf } from "../../test/weighing-fixtures";
import type { ScaleReadingBody } from "../../api/live-weight";
import { BandBar } from "./BandBar";

/**
 * The tests of the band bar.
 *
 * The bar is rendered with the reader the app uses, so the words on screen are the words the text
 * table holds — and a test that asserts on them is asserting on the table, not on a literal in the
 * component.
 */

/** Renders the bar with the mockup's scenario. */
function renderBar(
  reading: ScaleReadingBody | null = null,
  classification: WeightClassification | null = null,
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <BandBar
        model={barOf(
          reading,
          classification === null
            ? null
            : {
                classification,
                hints: { isTargetAchieved: false, isApproaching: false },
                surplus: null,
              },
        )}
      />
    </TextContext.Provider>,
  );
}

describe("the band bar", () => {
  it("is a progress bar, so a screen reader is told how far along the weighing is", () => {
    renderBar();

    const bar = screen.getByRole("progressbar", { name: "Weighing progress" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "0");
  });

  it("shows the band's real numbers in the caption, whatever the drawing does", () => {
    renderBar();

    expect(screen.getByText(/Tolerance ±0.0005 kg/)).toBeInTheDocument();
    expect(screen.getByText(/0.0935 kg – 0.0945 kg/)).toBeInTheDocument();
    expect(screen.getByText(/Full scale 3.0000 kg/)).toBeInTheDocument();
  });

  it("draws the band and the target, and both are always there", () => {
    renderBar();

    expect(screen.getByTestId("band")).toBeInTheDocument();
    expect(screen.getByTestId("target-line")).toBeInTheDocument();
  });

  it("puts the band where the tolerance says it is", () => {
    renderBar();

    // 93 500 mg on a 3 000 000 mg scale is 3.1167 % along the bar.
    expect(screen.getByTestId("band")).toHaveStyle({ left: "3.12%" });
  });

  it("draws a band that is thinner than a pixel at its minimum visible width", () => {
    renderBar();

    // The real band is 1 000 mg on 3 000 000 mg, which is 0.033 % of the bar.
    expect(screen.getByTestId("band")).toHaveStyle({ width: "2.00%" });
  });

  it("puts the target line at the target's own position", () => {
    renderBar();

    // 94 000 mg on 3 000 000 mg is 3.1333 % along the bar.
    expect(screen.getByTestId("target-line")).toHaveStyle({ left: "3.13%" });
  });

  it("fills the bar by the weight as a fraction of the scale's capacity", () => {
    renderBar({
      scaleId: "precision",
      grossMg: 1_714_000,
      netMg: 1_500_000,
      tareMg: 214_000,
      isStable: true,
      readAt: "2026-08-04T07:42:00.000Z",
      lagMs: 12,
    });

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "50",
    );
  });

  it("keeps the fill on the bar when the weight is past the full scale", () => {
    renderBar({
      scaleId: "precision",
      grossMg: 9_214_000,
      netMg: 9_000_000,
      tareMg: 214_000,
      isStable: true,
      readAt: "2026-08-04T07:42:00.000Z",
      lagMs: 12,
    });

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "100",
    );
  });

  it("tells the screen reader how far along the weighing is, in words", () => {
    renderBar({
      scaleId: "precision",
      grossMg: 1_714_000,
      netMg: 1_500_000,
      tareMg: 214_000,
      isStable: true,
      readAt: "2026-08-04T07:42:00.000Z",
      lagMs: 12,
    });

    expect(
      screen.getByText("Weighed 50% of the scale's range"),
    ).toBeInTheDocument();
  });

  it("starts with an empty bar before the first reading arrives", () => {
    renderBar();

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  });
});
