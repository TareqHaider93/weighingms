import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SessionComponent } from "../../api/weighing-session";
import { TextContext, createTextReader } from "../../text/use-text";
import { PreconditionPanel } from "./PreconditionPanel";
import { preconditionModel } from "./precondition-model";

/**
 * The tests of the precondition panel.
 *
 * **Each row says what is missing.** A row that only said "not confirmed" would leave the operator
 * to work out whether to scan a barcode, find a lot number or look for a container.
 */

/** The reader the app uses. */
const TEXT = createTextReader();

/** The mockup's active component, with its three checks unmet. */
const UNMET: SessionComponent = {
  chemicalId: "DYE-4471",
  name: "Remazol Yellow RGB",
  kind: "DYE",
  sequence: 3,
  targetMg: 94_000,
  toleranceMg: 500,
  proposedLot: "2026-0387",
  state: "ACTIVE",
  preconditions: {
    identity: { state: "UNVERIFIED", verifiedChemicalId: null },
    lot: { state: "UNCONFIRMED", lot: null },
    container: {
      state: "UNCONFIRMED",
      containerId: null,
      tag: null,
      type: null,
      tareMg: null,
    },
  },
};

/** Renders the panel. */
function renderPanel(
  component: SessionComponent = UNMET,
  options: {
    readonly mismatch?: string | null;
    readonly scannedCode?: string | null;
    readonly onVerifyIdentity?: () => void;
    readonly onConfirmLot?: () => void;
    readonly onConfirmContainer?: () => void;
  } = {},
) {
  return render(
    <TextContext.Provider value={TEXT}>
      <PreconditionPanel
        model={preconditionModel(component, TEXT)}
        mismatch={options.mismatch ?? null}
        scannedCode={options.scannedCode ?? null}
        onVerifyIdentity={options.onVerifyIdentity}
        onConfirmLot={options.onConfirmLot}
        onConfirmContainer={options.onConfirmContainer}
      />
    </TextContext.Provider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("the precondition panel", () => {
  it("shows a row for each of the three checks", () => {
    renderPanel();

    const rows = within(
      screen.getByRole("region", { name: "Preconditions" }),
    ).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
  });

  it("says what is missing on the identity row", () => {
    renderPanel();

    expect(
      screen.getByText(TEXT.t("preconditions.missing.identity")),
    ).toBeInTheDocument();
  });

  it("says what is missing on the lot row, and names the lot to confirm", () => {
    renderPanel();

    const missing = screen.getByText(
      TEXT.tf("preconditions.missing.lot", { lot: "2026-0387" }),
    );
    expect(missing).toBeInTheDocument();
    expect(missing.textContent).toContain("2026-0387");
  });

  it("says what is missing on the container row", () => {
    renderPanel();

    expect(
      screen.getByText(TEXT.t("preconditions.missing.container")),
    ).toBeInTheDocument();
  });

  it("says the state of each check in words, not by colour alone", () => {
    renderPanel();

    expect(screen.getByText("UNVERIFIED")).toBeInTheDocument();
    expect(screen.getAllByText("UNCONFIRMED")).toHaveLength(2);
  });

  it("gives a met check and an unmet check different glyphs", () => {
    const met: SessionComponent = {
      ...UNMET,
      preconditions: {
        identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
        lot: { state: "UNCONFIRMED", lot: null },
        container: {
          state: "UNCONFIRMED",
          containerId: null,
          tag: null,
          type: null,
          tareMg: null,
        },
      },
    };

    renderPanel(met);

    const glyphs = document.querySelectorAll(".precondition-glyph");
    const shapes = [...glyphs].map((glyph) => glyph.textContent);
    // Two shapes, so the panel can be read in greyscale.
    expect(new Set(shapes).size).toBeGreaterThan(1);
  });

  it("shows the wrong-dyestuff message when the station refused the identity", () => {
    renderPanel(UNMET, { mismatch: TEXT.t("preconditions.mismatch") });

    expect(screen.getByRole("alert").textContent).toContain(
      TEXT.t("preconditions.mismatch"),
    );
  });

  it("names the code that was scanned alongside the mismatch", () => {
    renderPanel(UNMET, {
      mismatch: TEXT.t("preconditions.mismatch"),
      scannedCode: "DYE-1180",
    });

    expect(screen.getByRole("alert").textContent).toContain("DYE-1180");
  });

  it("shows no mismatch message when there is no mismatch", () => {
    renderPanel();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("has a key that acts on each check", () => {
    const onVerifyIdentity = vi.fn();
    const onConfirmLot = vi.fn();
    const onConfirmContainer = vi.fn();

    renderPanel(UNMET, {
      onVerifyIdentity,
      onConfirmLot,
      onConfirmContainer,
    });

    screen
      .getByRole("button", { name: TEXT.t("preconditions.action.verify") })
      .click();
    screen
      .getByRole("button", { name: TEXT.t("preconditions.action.confirmLot") })
      .click();
    screen
      .getByRole("button", {
        name: TEXT.t("preconditions.action.confirmContainer"),
      })
      .click();

    expect(onVerifyIdentity).toHaveBeenCalledTimes(1);
    expect(onConfirmLot).toHaveBeenCalledTimes(1);
    expect(onConfirmContainer).toHaveBeenCalledTimes(1);
  });

  it("disables a check's key when the check is already met", () => {
    const met: SessionComponent = {
      ...UNMET,
      preconditions: {
        identity: { state: "VERIFIED", verifiedChemicalId: "DYE-4471" },
        lot: { state: "UNCONFIRMED", lot: null },
        container: {
          state: "UNCONFIRMED",
          containerId: null,
          tag: null,
          type: null,
          tareMg: null,
        },
      },
    };

    renderPanel(met, { onVerifyIdentity: vi.fn() });

    expect(
      screen.getByRole("button", {
        name: TEXT.t("preconditions.action.verify"),
      }),
    ).toBeDisabled();
  });
});
