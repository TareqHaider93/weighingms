import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TextContext, createTextReader } from "../../text/use-text";
import { FailureBanners, isRetryable, RETRYABLE_KINDS } from "./FailureBanners";
import type { FailureBanner } from "./banner-model";

/**
 * The banner stack.
 *
 * **The story's edge case is proved here:** several failures at once, and none of them hides
 * another. The tests below put four failures up at the same time and check that all four are on the
 * screen, that the blocking ones come first, and that the stack says the severity in words so it can
 * be read in greyscale.
 */

function banner(
  kind: FailureBanner["kind"],
  severity: FailureBanner["severity"] = "blocking",
  reason?: string,
): FailureBanner {
  return {
    kind,
    severity,
    stillWorking: [],
    ...(reason === undefined ? {} : { reason }),
  };
}

/** Renders the stack with the English text table. */
function renderStack(
  banners: readonly FailureBanner[],
  props: Partial<React.ComponentProps<typeof FailureBanners>> = {},
) {
  return render(
    <TextContext.Provider value={createTextReader()}>
      <FailureBanners banners={banners} {...props} />
    </TextContext.Provider>,
  );
}

describe("the stack", () => {
  it("shows nothing when there are no banners", () => {
    const { container } = renderStack([]);

    expect(container.firstChild).toBeNull();
  });

  it("shows nothing when it is hidden", () => {
    const { container } = renderStack([banner("scaleUnavailable")], {
      isVisible: false,
    });

    expect(container.firstChild).toBeNull();
  });

  it("shows one banner for one failure", () => {
    renderStack([banner("scaleUnavailable")]);

    expect(screen.getByText("Scale unavailable")).toBeDefined();
  });

  it("shows every failure at once and hides none of them", () => {
    renderStack([
      banner("scaleUnavailable"),
      banner("calibrationBlocked"),
      banner("printerUnavailable", "advisory"),
      banner("writebackPending", "pending"),
    ]);

    expect(screen.getByText("Scale unavailable")).toBeDefined();
    expect(screen.getByText("Calibration overdue")).toBeDefined();
    expect(screen.getByText("Printer unavailable")).toBeDefined();
    expect(screen.getByText("OrgaTEX write-back pending")).toBeDefined();
  });

  it("shows the blocking failures first", () => {
    const { container } = renderStack([
      banner("writebackPending", "pending"),
      banner("printerUnavailable", "advisory"),
      banner("scaleUnavailable"),
    ]);

    const items = [...container.querySelectorAll("li")];
    expect(items[0]?.getAttribute("data-kind")).toBe("scaleUnavailable");
    expect(items[1]?.getAttribute("data-kind")).toBe("printerUnavailable");
    expect(items[2]?.getAttribute("data-kind")).toBe("writebackPending");
  });

  it("says the severity in words, so the stack can be read in greyscale", () => {
    renderStack([
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
      banner("writebackPending", "pending"),
    ]);

    expect(screen.getByText("Blocked")).toBeDefined();
    expect(screen.getByText("Degraded")).toBeDefined();
    expect(screen.getByText("Pending")).toBeDefined();
  });

  it("marks each severity with a shape of its own", () => {
    const { container } = renderStack([
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
      banner("writebackPending", "pending"),
    ]);

    expect(container.querySelector(".banner-mark-blocking")).not.toBeNull();
    expect(container.querySelector(".banner-mark-advisory")).not.toBeNull();
    expect(container.querySelector(".banner-mark-pending")).not.toBeNull();
  });

  it("says the blocking failures as alerts and the others as status", () => {
    const { container } = renderStack([
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
    ]);

    const items = [...container.querySelectorAll("li")];
    expect(items[0]?.getAttribute("role")).toBe("alert");
    expect(items[1]?.getAttribute("role")).toBe("status");
  });

  it("is a list, so a screen reader says how many failures there are", () => {
    const { container } = renderStack([
      banner("scaleUnavailable"),
      banner("printerUnavailable", "advisory"),
    ]);

    expect(container.querySelector("ul")).not.toBeNull();
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });

  it("shows the failure's own reason", () => {
    renderStack([
      banner("scaleUnavailable", "blocking", "The scale did not answer."),
    ]);

    expect(screen.getByText("The scale did not answer.")).toBeDefined();
  });

  it("shows the body, which says what the operator can still do", () => {
    renderStack([banner("scaleUnavailable")]);

    expect(
      screen.getByText(
        "The scale is not answering, so the weight on the screen is not a live reading. Weighing is blocked.",
      ),
    ).toBeDefined();
  });

  it("shows no reason when the failure has none", () => {
    const { container } = renderStack([banner("scaleUnavailable")]);

    expect(container.querySelector(".banner-reason")).toBeNull();
  });
});

describe("the retry key", () => {
  it("is not shown when there is no retry handler", () => {
    renderStack([banner("writebackPending", "pending")]);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is shown when there is one", () => {
    renderStack([banner("writebackPending", "pending")], {
      onRetry: () => undefined,
    });

    expect(screen.getByRole("button", { name: "Retry" })).toBeDefined();
  });

  it("calls the retry when it is pressed", async () => {
    const onRetry = vi.fn();
    renderStack([banner("writebackPending", "pending")], { onRetry });

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("hands the banner it belongs to", async () => {
    const onRetry = vi.fn();
    const one = banner("writebackPending", "pending");
    renderStack([one], { onRetry });

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledWith(one);
  });

  it("is disabled while the retry is in flight", () => {
    renderStack([banner("writebackPending", "pending")], {
      onRetry: () => undefined,
      isWorking: true,
    });

    expect(screen.getByRole("button", { name: "Retrying..." })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("says that it is retrying while it is", () => {
    renderStack([banner("writebackPending", "pending")], {
      onRetry: () => undefined,
      isWorking: true,
    });

    expect(screen.getByText("Retrying...")).toBeDefined();
  });

  it("carries the touch-target class", () => {
    const { container } = renderStack([banner("writebackPending", "pending")], {
      onRetry: () => undefined,
    });

    const button = container.querySelector("button");
    expect(button?.classList.contains("banner-retry")).toBe(true);
  });
});

describe("the kinds that can be retried", () => {
  it("names the three kinds that have a retry", () => {
    expect(RETRYABLE_KINDS).toEqual([
      "writebackPending",
      "printerUnavailable",
      "orgatexUnavailable",
    ]);
  });

  it("says a pending write-back can be retried", () => {
    expect(isRetryable(banner("writebackPending", "pending"))).toBe(true);
  });

  it("says a printer that is down can be retried", () => {
    expect(isRetryable(banner("printerUnavailable", "advisory"))).toBe(true);
  });

  it("says a scale that is down cannot be retried", () => {
    // **A scale that is down is fixed by plugging it in.** A retry would only fail again.
    expect(isRetryable(banner("scaleUnavailable"))).toBe(false);
  });

  it("says a lapsed calibration cannot be retried", () => {
    expect(isRetryable(banner("calibrationBlocked"))).toBe(false);
  });

  it("says the scanner being down cannot be retried", () => {
    expect(isRetryable(banner("scannerUnavailable", "advisory"))).toBe(false);
  });
});

describe("the stack's own label", () => {
  it("is named for a screen reader", () => {
    renderStack([banner("scaleUnavailable")]);

    const list = screen.getByRole("list", { name: "What still works" });
    expect(within(list).getByText("Scale unavailable")).toBeDefined();
  });
});
