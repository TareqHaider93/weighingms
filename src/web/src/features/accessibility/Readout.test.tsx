import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { Readout } from "./Readout";

/**
 * The weight readout.
 *
 * **The live weight's size is checked against the mockup's own stylesheet,** so if the mockup is ever
 * enlarged, the test says so rather than letting the readout quietly fall behind it.
 */

const SOURCE_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const APP_CSS = join(SOURCE_ROOT, "styles", "app.css");

/** The mockup the station is drawn from. */
const MOCKUP = join(
  SOURCE_ROOT,
  "..",
  "..",
  "..",
  "docs",
  "customize-weighing-station.html",
);

/** Renders the readout with the English text table. */
function renderReadout(
  props: Partial<React.ComponentProps<typeof Readout>> = {},
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <Readout
        live="1.502"
        unit="kg"
        remaining="0.248"
        target="1.750"
        {...props}
      />
    </TextContext.Provider>,
  );
}

describe("the readout", () => {
  it("shows the live weight, what is left and the target", () => {
    renderReadout();

    expect(screen.getByText("1.502")).toBeDefined();
    expect(screen.getByText("0.248")).toBeDefined();
    expect(screen.getByText("1.750")).toBeDefined();
  });

  it("names each of the three cells", () => {
    renderReadout();

    expect(screen.getByText("Weighed now")).toBeDefined();
    expect(screen.getByText("Still to weigh")).toBeDefined();
    expect(screen.getByText("Target")).toBeDefined();
  });

  it("shows the unit beside the numbers", () => {
    renderReadout();

    expect(screen.getAllByText("kg")).toHaveLength(3);
  });

  it("says the reading is live", () => {
    renderReadout({ isLive: true });

    expect(screen.getByText("Live weight")).toBeDefined();
  });

  it("says the reading is not live when the scale has gone quiet", () => {
    renderReadout({ isLive: false });

    expect(screen.getByText("Last reading, not live")).toBeDefined();
    expect(screen.queryByText("Live weight")).toBeNull();
  });

  it("says so in words rather than in colour alone", () => {
    renderReadout({ isLive: false });

    // **The zone is a data attribute, not the only signal.** The state is written out, so an operator
    // who cannot distinguish the colours still knows the number is not moving.
    expect(screen.getByText("Last reading, not live")).toBeDefined();
  });

  it("shows a dash where there is no number", () => {
    renderReadout({ live: null, remaining: null, target: null });

    expect(screen.getAllByText("--")).toHaveLength(3);
  });

  it("carries the zone as a data attribute", () => {
    const { container } = renderReadout({ zone: "ok" });

    const live = container.querySelector(".cell-live");
    expect(live?.getAttribute("data-zone")).toBe("ok");
  });
});

describe("the live weight's size", () => {
  it("states the size as a custom property", () => {
    expect(readFileSync(APP_CSS, "utf8")).toContain(
      "--readout-live-size: 52px",
    );
  });

  it("is at least the size the mockup draws it at", () => {
    const mockup = readFileSync(MOCKUP, "utf8");
    const match = /\.cell\.live\s+\.v\s*\{[^}]*font-size:\s*(\d+)px/s.exec(
      mockup,
    );

    expect(match).not.toBeNull();

    const mockupSize = Number(match?.[1]);
    const ours = Number(
      /--readout-live-size:\s*(\d+)px/.exec(readFileSync(APP_CSS, "utf8"))?.[1],
    );

    expect(ours).toBeGreaterThanOrEqual(mockupSize);
  });
});
