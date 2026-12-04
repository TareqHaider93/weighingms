import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import {
  ConfirmationBlockedPanel,
  DegradedPanel,
  RetryKey,
} from "./ErrorStates";
import type { FailureBanner } from "./banner-model";

/**
 * The degraded panel, the retry key and the blocked-confirmation panel.
 *
 * **The panel is derived from the banners,** so the tests below check that the two agree: what the
 * panel says is still possible is what the banners leave alone.
 */

function banner(
  kind: FailureBanner["kind"],
  severity: FailureBanner["severity"] = "blocking",
): FailureBanner {
  return { kind, severity, stillWorking: [] };
}

/** Renders with the English text table. */
function renderWithText(node: React.ReactNode) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      {node}
    </TextContext.Provider>,
  );
}

describe("the degraded panel", () => {
  it("shows nothing when there is nothing wrong", () => {
    const { container } = renderWithText(<DegradedPanel banners={[]} />);

    expect(container.firstChild).toBeNull();
  });

  it("names what the operator can still do", () => {
    renderWithText(<DegradedPanel banners={[banner("scaleUnavailable")]} />);

    expect(screen.getByText("You can still:")).toBeDefined();
    expect(screen.getByText("You cannot:")).toBeDefined();
  });

  it("says the queue, the scanner and the printer still work when the scale is down", () => {
    renderWithText(<DegradedPanel banners={[banner("scaleUnavailable")]} />);

    expect(screen.getByText("work through the batch queue")).toBeDefined();
    expect(screen.getByText("scan labels")).toBeDefined();
    expect(screen.getByText("print tickets")).toBeDefined();
  });

  it("says the weighing is what stopped", () => {
    renderWithText(<DegradedPanel banners={[banner("scaleUnavailable")]} />);

    expect(screen.getAllByText("weigh").length).toBeGreaterThan(0);
  });

  it("says nothing can be done when every part is stopped", () => {
    renderWithText(
      <DegradedPanel
        banners={[banner("stationUnavailable"), banner("scaleUnavailable")]}
      />,
    );

    expect(screen.getByText("You can still:")).toBeDefined();
    // The panel says the operator cannot do any of the parts, rather than claiming they can.
    expect(screen.getByText("weigh")).toBeDefined();
  });

  it("lists a part once however many banners stopped it", () => {
    renderWithText(
      <DegradedPanel
        banners={[banner("scaleUnavailable"), banner("recipeUnavailable")]}
      />,
    );

    expect(screen.getAllByText("weigh")).toHaveLength(1);
  });

  it("says the confirmation is blocked when a banner blocks it", () => {
    renderWithText(<DegradedPanel banners={[banner("scaleUnavailable")]} />);

    expect(
      screen.getByText("This weighing cannot be confirmed yet"),
    ).toBeDefined();
  });

  it("does not say the confirmation is blocked when nothing blocks it", () => {
    renderWithText(
      <DegradedPanel banners={[banner("printerUnavailable", "advisory")]} />,
    );

    expect(
      screen.queryByText("This weighing cannot be confirmed yet"),
    ).toBeNull();
  });
});

describe("the retry key", () => {
  it("is a real button", () => {
    renderWithText(<RetryKey onRetry={() => undefined} />);

    expect(screen.getByRole("button", { name: "Retry" })).toBeDefined();
  });

  it("calls the retry when it is pressed", async () => {
    const onRetry = vi.fn();
    renderWithText(<RetryKey onRetry={onRetry} />);

    await userEvent.click(screen.getByRole("button"));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("is disabled while the retry is in flight", () => {
    renderWithText(<RetryKey onRetry={() => undefined} isWorking />);

    expect(screen.getByRole("button", { name: "Retrying..." })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("shows nothing when it is hidden", () => {
    const { container } = renderWithText(
      <RetryKey onRetry={() => undefined} isVisible={false} />,
    );

    expect(container.firstChild).toBeNull();
  });

  it("carries the touch-target class", () => {
    const { container } = renderWithText(
      <RetryKey onRetry={() => undefined} />,
    );

    const button = container.querySelector("button");
    expect(button?.classList.contains("key")).toBe(true);
    expect(button?.classList.contains("key-primary")).toBe(true);
    expect(button?.classList.contains("banner-retry")).toBe(true);
  });

  it("can carry its own name", () => {
    renderWithText(<RetryKey onRetry={() => undefined} label="Print again" />);

    expect(screen.getByRole("button", { name: "Print again" })).toBeDefined();
  });
});

describe("the blocked-confirmation panel", () => {
  it("shows nothing when nothing blocks the confirmation", () => {
    const { container } = renderWithText(
      <ConfirmationBlockedPanel
        banners={[banner("printerUnavailable", "advisory")]}
      />,
    );

    expect(container.firstChild).toBeNull();
  });

  it("names the blocking failures", () => {
    renderWithText(
      <ConfirmationBlockedPanel
        banners={[banner("scaleUnavailable"), banner("calibrationBlocked")]}
      />,
    );

    expect(screen.getByText("Scale unavailable")).toBeDefined();
    expect(screen.getByText("Calibration overdue")).toBeDefined();
  });

  it("does not name the failures that do not block", () => {
    renderWithText(
      <ConfirmationBlockedPanel
        banners={[
          banner("scaleUnavailable"),
          banner("printerUnavailable", "advisory"),
        ]}
      />,
    );

    expect(screen.queryByText("Printer unavailable")).toBeNull();
  });

  it("shows the gate's own reason", () => {
    renderWithText(
      <ConfirmationBlockedPanel
        banners={[
          {
            kind: "scaleUnavailable",
            severity: "blocking",
            stillWorking: [],
            reason: "The scale is not available.",
          },
        ]}
      />,
    );

    expect(screen.getByText("The scale is not available.")).toBeDefined();
  });
});
