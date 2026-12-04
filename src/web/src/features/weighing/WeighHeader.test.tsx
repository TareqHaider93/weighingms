import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { SessionComponent } from "../../api/weighing-session";
import { TextContext, createTextReader } from "../../text/use-text";
import { WeighHeader } from "./WeighHeader";

/**
 * The tests of the weighing header.
 *
 * **The scale badge is not a control.** FR-14 says the operator may not choose the scale, and the
 * station has no route that would set one, so the badge carries no handler and there is nothing to
 * change it with.
 */

/** The three checks, all met. The mockup's component carries them. */
const PRECONDITIONS_MET = {
  identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
  lot: { state: "CONFIRMED", lot: "2026-0387" },
  container: {
    state: "CONFIRMED",
    containerId: "C-0091",
    tag: "TAG-0091",
    type: "bucket",
    tareMg: 214_000,
  },
} as const;

/** The mockup's active component, with its three checks met. */
const COMPONENT: SessionComponent = {
  chemicalId: "DYE-4471",
  name: "Remazol Yellow RGB",
  kind: "DYE",
  sequence: 3,
  targetMg: 94_000,
  toleranceMg: 500,
  proposedLot: "2026-0387",
  state: "ACTIVE",
  preconditions: PRECONDITIONS_MET,
};

/** Renders the header. */
function renderHeader(
  component: SessionComponent | null = COMPONENT,
  scaleName: string | null = "Precision Scale",
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <WeighHeader component={component} scaleName={scaleName} />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the weighing header", () => {
  it("names the chemical being weighed", () => {
    renderHeader();

    expect(screen.getByText("Remazol Yellow RGB")).toBeInTheDocument();
  });

  it("names the code, the lot, the container and the tare in its meta line", () => {
    renderHeader();

    const meta = document.querySelector(".weigh-header-meta");
    expect(meta?.textContent).toContain("DYE-4471");
    expect(meta?.textContent).toContain("2026-0387");
    expect(meta?.textContent).toContain("C-0091");
    expect(meta?.textContent).toContain("214000");
  });

  it("says the scale was chosen automatically, in words", () => {
    renderHeader();

    expect(screen.getByText("automatic")).toBeInTheDocument();
  });

  it("carries no control for the scale, because there is no manual choice", () => {
    renderHeader();

    // The badge is a span, not a button: the operator may not choose the scale.
    const badge = document.querySelector(".weigh-header-scale-mode");
    expect(badge?.tagName).toBe("SPAN");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("names the scale the rule selected", () => {
    renderHeader();

    expect(screen.getByText("Precision Scale")).toBeInTheDocument();
  });

  it("says so when the rule selected no scale", () => {
    renderHeader(COMPONENT, null);

    expect(
      screen.getByText(createTextReader().t("weigh.header.noScale")),
    ).toBeInTheDocument();
  });

  it("says so when there is no chemical being weighed", () => {
    renderHeader(null);

    expect(
      screen.getByText(createTextReader().t("weigh.header.noChemical")),
    ).toBeInTheDocument();
  });

  it("has its own accessible name", () => {
    renderHeader();

    expect(
      screen.getByRole("banner", { name: "Weighing header" }),
    ).toBeInTheDocument();
  });

  it("falls back to the proposed lot when the lot is not confirmed yet", () => {
    const component: SessionComponent = {
      ...COMPONENT,
      preconditions: {
        ...PRECONDITIONS_MET,
        lot: { state: "UNCONFIRMED", lot: null },
      },
    };

    renderHeader(component);

    const meta = document.querySelector(".weigh-header-meta");
    expect(meta?.textContent).toContain("2026-0387");
  });

  it("shows no container in the meta line when none is confirmed", () => {
    const component: SessionComponent = {
      ...COMPONENT,
      preconditions: {
        ...PRECONDITIONS_MET,
        container: {
          state: "UNCONFIRMED",
          containerId: null,
          tag: null,
          type: null,
          tareMg: null,
        },
      },
    };

    renderHeader(component);

    const meta = document.querySelector(".weigh-header-meta");
    expect(meta?.textContent).not.toContain("C-0091");
  });

  it("shows the container's tag when it carries no id", () => {
    const component: SessionComponent = {
      ...COMPONENT,
      preconditions: {
        ...PRECONDITIONS_MET,
        container: {
          state: "CONFIRMED",
          containerId: null,
          tag: "TAG-0091",
          type: "bucket",
          tareMg: 214_000,
        },
      },
    };

    renderHeader(component);

    expect(
      within(screen.getByRole("banner")).getByText(/TAG-0091/),
    ).toBeInTheDocument();
  });
});
