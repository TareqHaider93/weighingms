import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { toStrip, type DeviceStatusSnapshot } from "../../api/device-status";
import { TextContext, createTextReader } from "../../text/use-text";
import { StatusStrip } from "./StatusStrip";

/** A snapshot with the five devices in the states the test wants. */
function snapshotOf(
  states: Partial<Record<string, string>>,
  orgatexLinkAt: string | null = "2026-12-04T09:41:00.000Z",
): DeviceStatusSnapshot {
  const ids = ["precision", "heavy-duty", "scanner", "printer", "orgatex"];
  return {
    devices: ids.map((deviceId) => ({
      deviceId: deviceId as DeviceStatusSnapshot["devices"][number]["deviceId"],
      label: `label for ${deviceId}`,
      state: (states[deviceId] ??
        "READY") as DeviceStatusSnapshot["devices"][number]["state"],
      lastSeenAt: "2026-12-04T09:41:00.000Z",
      checkedAt: "2026-12-04T09:41:00.000Z",
    })),
    orgatexLinkAt,
    readAt: "2026-12-04T09:41:00.000Z",
  };
}

/** Renders the strip with the English text table. */
function renderStrip(
  props: Partial<React.ComponentProps<typeof StatusStrip>> = {},
): void {
  render(
    <TextContext.Provider value={createTextReader()}>
      <StatusStrip
        strip={toStrip(snapshotOf({}))}
        isFailed={false}
        nowMs={new Date(2026, 11, 4, 7, 41, 0).getTime()}
        locale="en"
        {...props}
      />
    </TextContext.Provider>,
  );
}

describe("the status strip", () => {
  it("carries both scales, the scanner, the printer and the OrgaTEX link", () => {
    renderStrip();

    expect(screen.getByText(/Precision Scale/)).toBeInTheDocument();
    expect(screen.getByText(/Heavy-Duty Scale/)).toBeInTheDocument();
    expect(screen.getByText(/Scanner/)).toBeInTheDocument();
    expect(screen.getByText(/Printer/)).toBeInTheDocument();
    expect(screen.getByText(/OrgaTEX/)).toBeInTheDocument();
  });

  it("carries the language and the clock", () => {
    renderStrip();

    expect(screen.getByText(/Language/)).toBeInTheDocument();
    expect(screen.getByText(/EN/)).toBeInTheDocument();
    expect(screen.getByText(/07:41:00/)).toBeInTheDocument();
  });

  it("shows the state of a device as a word, not only as a coloured dot", () => {
    renderStrip({ strip: toStrip(snapshotOf({ printer: "UNAVAILABLE" })) });

    expect(screen.getByText(/Printer · Unavailable/)).toBeInTheDocument();
  });

  it("shows a device it has not heard from as unknown", () => {
    renderStrip({ strip: toStrip(snapshotOf({ scanner: "UNKNOWN" })) });

    expect(screen.getByText(/Scanner · Unknown/)).toBeInTheDocument();
  });

  it("shows the OrgaTEX link time when there is one", () => {
    renderStrip();

    expect(screen.getByText(/Linked/)).toBeInTheDocument();
  });

  it("says the OrgaTEX link is not there when the station has never heard from it", () => {
    renderStrip({ strip: toStrip(snapshotOf({}, null)) });

    expect(screen.getByText(/OrgaTEX · Not linked/)).toBeInTheDocument();
  });

  it("shows the OrgaTEX indicator once, and not twice", () => {
    const { container } = render(
      <TextContext.Provider value={createTextReader()}>
        <StatusStrip
          strip={toStrip(snapshotOf({}))}
          isFailed={false}
          nowMs={0}
          locale="en"
        />
      </TextContext.Provider>,
    );

    expect(container.querySelectorAll('[data-device="orgatex"]')).toHaveLength(
      1,
    );
  });

  it("says the device status is not available when the read failed", () => {
    renderStrip({ isFailed: true });

    expect(
      screen.getByText("Device status is not available."),
    ).toBeInTheDocument();
  });

  it("keeps the last strip on screen when a read fails", () => {
    // A strip that has gone blank tells the operator less than a strip that says it could not be
    // read, so the last known states stay.
    renderStrip({
      strip: toStrip(snapshotOf({ printer: "UNAVAILABLE" })),
      isFailed: true,
    });

    expect(screen.getByText(/Printer · Unavailable/)).toBeInTheDocument();
    expect(
      screen.getByText("Device status is not available."),
    ).toBeInTheDocument();
  });

  it("shows nothing about the devices before the first answer arrives", () => {
    renderStrip({ strip: null });

    expect(screen.queryByText(/Precision Scale/)).not.toBeInTheDocument();
    expect(screen.getByText(/Language/)).toBeInTheDocument();
  });

  it("gives each device indicator a different shape, so the strip reads in greyscale", () => {
    const { container } = render(
      <TextContext.Provider value={createTextReader()}>
        <StatusStrip
          strip={toStrip(
            snapshotOf({ precision: "READY", printer: "UNAVAILABLE" }),
          )}
          isFailed={false}
          nowMs={0}
          locale="en"
        />
      </TextContext.Provider>,
    );

    const ready = container.querySelector('[data-device="precision"] .dot');
    const unavailable = container.querySelector('[data-device="printer"] .dot');

    expect(ready?.className).toContain("dot-ready");
    expect(unavailable?.className).toContain("dot-unavailable");
    expect(ready?.className).not.toBe(unavailable?.className);
  });
});
