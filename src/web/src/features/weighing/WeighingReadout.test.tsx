import { render, screen, within } from "@testing-library/react";
import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { readoutOf } from "../../test/weighing-fixtures";
import type { ScaleReadingBody } from "../../api/live-weight";
import { WeighingReadout, zoneOf } from "./WeighingReadout";

/**
 * The tests of the live readout.
 *
 * The readout is rendered with the reader the app uses, so the words on screen are the words the
 * text table holds — and a test that asserts on them is asserting on the table, not on a literal
 * in the component.
 */

/** Renders the readout with the mockup's scenario. */
function renderReadout(
  reading: ScaleReadingBody | null = null,
  classification: WeightClassification | null = null,
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <WeighingReadout
        model={readoutOf(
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

/** The cell with the given heading. */
function cellOf(heading: string): HTMLElement {
  const cell = screen.getByText(heading).closest(".cell");
  if (cell === null) {
    throw new Error(`There is no cell headed ${heading}`);
  }
  return cell as HTMLElement;
}

describe("the live readout", () => {
  it("shows the three things the operator reads: now, still to weigh, and the target", () => {
    renderReadout();

    expect(screen.getByText("Weighed now")).toBeInTheDocument();
    expect(screen.getByText("Still to weigh")).toBeInTheDocument();
    expect(screen.getByText("Target")).toBeInTheDocument();
  });

  it("shows the weight on the scale now", () => {
    renderReadout(
      {
        scaleId: "precision",
        grossMg: 307_600,
        netMg: 93_600,
        tareMg: 214_000,
        isStable: true,
        readAt: "2026-08-04T07:42:00.000Z",
        lagMs: 12,
      },
      WeightClassification.UNDER,
    );

    expect(
      within(cellOf("Weighed now")).getByText("0.0936"),
    ).toBeInTheDocument();
  });

  it("shows how much is still to weigh", () => {
    renderReadout(
      {
        scaleId: "precision",
        grossMg: 264_000,
        netMg: 50_000,
        tareMg: 214_000,
        isStable: true,
        readAt: "2026-08-04T07:42:00.000Z",
        lagMs: 12,
      },
      WeightClassification.UNDER,
    );

    expect(
      within(cellOf("Still to weigh")).getByText("0.0440"),
    ).toBeInTheDocument();
  });

  it("shows the target with the decimals of its own scale", () => {
    renderReadout();

    expect(within(cellOf("Target")).getByText("0.0940")).toBeInTheDocument();
  });

  it("shows the unit beside every number that has one", () => {
    renderReadout(
      {
        scaleId: "precision",
        grossMg: 307_600,
        netMg: 93_600,
        tareMg: 214_000,
        isStable: true,
        readAt: "2026-08-04T07:42:00.000Z",
        lagMs: 12,
      },
      WeightClassification.UNDER,
    );

    expect(screen.getAllByText("kg")).toHaveLength(3);
  });

  it("shows the unit beside the target even when there is no reading", () => {
    renderReadout();

    expect(screen.getAllByText("kg")).toHaveLength(1);
  });

  it("shows a dash rather than a zero before the first reading arrives", () => {
    renderReadout();

    expect(within(cellOf("Weighed now")).getByText("--")).toBeInTheDocument();
    expect(
      within(cellOf("Still to weigh")).getByText("--"),
    ).toBeInTheDocument();
  });

  it("shows the target even before the first reading arrives", () => {
    renderReadout();

    expect(within(cellOf("Target")).getByText("0.0940")).toBeInTheDocument();
  });

  it("gives the readout an accessible name", () => {
    renderReadout();

    expect(
      screen.getByRole("group", { name: "Live weight readout" }),
    ).toBeInTheDocument();
  });

  it("marks the zone of the verdict, so the state is not carried by colour alone", () => {
    renderReadout(
      {
        scaleId: "precision",
        grossMg: 314_000,
        netMg: 100_000,
        tareMg: 214_000,
        isStable: true,
        readAt: "2026-08-04T07:42:00.000Z",
        lagMs: 12,
      },
      WeightClassification.OVER,
    );

    expect(screen.getByRole("group")).toHaveAttribute("data-zone", "over");
    expect(cellOf("Weighed now")).toHaveAttribute("data-zone", "over");
  });

  it("gives each verdict its own zone", () => {
    expect(zoneOf(WeightClassification.UNDER)).toBe("under");
    expect(zoneOf(WeightClassification.ACCEPTABLE)).toBe("ok");
    expect(zoneOf(WeightClassification.OVER)).toBe("over");
    expect(zoneOf(null)).toBe("none");
  });
});
