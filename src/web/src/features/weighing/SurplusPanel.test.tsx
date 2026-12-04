import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { SurplusPanel } from "./SurplusPanel";
import type { SurplusModel } from "./surplus-model";

/**
 * The tests of the surplus panel.
 *
 * **The panel shows the surplus and nothing else.** The mockup carried a table of recalculated
 * targets and it is not adopted (D-13): the station has no route that changes a component's
 * target, so a panel that showed one would be showing a number the station has never agreed to.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** The panel's contents when there is a surplus. */
const VISIBLE: SurplusModel = {
  isVisible: true,
  amountText: TEXT.tf("surplus.amount", { amount: "0.0060 kg" }),
  percentText: TEXT.tf("surplus.percent", { percent: "6.38" }),
  netMg: 100_000,
};

/** The panel's contents when there is no surplus. */
const HIDDEN: SurplusModel = {
  isVisible: false,
  amountText: TEXT.t("surplus.none"),
  percentText: "",
  netMg: 94_000,
};

/** Renders the panel. */
function renderPanel(model: SurplusModel = VISIBLE) {
  return render(
    <TextContext.Provider value={TEXT}>
      <SurplusPanel model={model} />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the surplus panel", () => {
  it("shows the surplus amount", () => {
    renderPanel();

    expect(
      screen.getByText(TEXT.tf("surplus.amount", { amount: "0.0060 kg" })),
    ).toBeInTheDocument();
  });

  it("shows the surplus as a percentage of the target", () => {
    renderPanel();

    expect(
      screen.getByText(TEXT.tf("surplus.percent", { percent: "6.38" })),
    ).toBeInTheDocument();
  });

  it("shows no target table, because the mockup's recalculation is not adopted", () => {
    renderPanel();

    // The panel holds a heading, an amount and a percentage — and nothing else.
    const panel = document.querySelector(".surplus");
    expect(panel?.querySelector("table")).toBeNull();
    expect(panel?.querySelectorAll("p")).toHaveLength(2);
  });

  it("shows the component's target nowhere", () => {
    renderPanel();

    // 94000 mg is Yellow RGB's target; it must not be on the panel.
    expect(screen.queryByText(/94[\s,.]?000/)).not.toBeInTheDocument();
  });

  it("is not rendered at all when there is no surplus", () => {
    renderPanel(HIDDEN);

    expect(
      screen.queryByRole("region", { name: TEXT.t("surplus.title") }),
    ).not.toBeInTheDocument();
  });

  it("has a heading that says the weighing is over its target", () => {
    renderPanel();

    expect(
      screen.getByRole("region", { name: TEXT.t("surplus.title") }),
    ).toBeInTheDocument();
  });
});
