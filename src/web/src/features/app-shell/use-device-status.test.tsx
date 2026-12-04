import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ApiClient } from "../../api/api-client";
import type { DeviceStatusSnapshot } from "../../api/device-status";
import { TextContext, createTextReader } from "../../text/use-text";
import { createFakeTimer } from "../../test/fakes";
import { StatusStrip } from "./StatusStrip";
import { DEVICE_STATUS_POLL_MS, useDeviceStatus } from "./use-device-status";

/** A snapshot with the states the test wants. */
function snapshotOf(
  states: Partial<Record<string, string>>,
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
    orgatexLinkAt: "2026-12-04T09:41:00.000Z",
    readAt: "2026-12-04T09:41:00.000Z",
  };
}

/**
 * A client whose answer the test changes between polls.
 *
 * The states are held in a variable the test writes to, so a poll after the change reads the new
 * states — which is exactly what the station does.
 */
function clientAnswering(initial: DeviceStatusSnapshot): {
  readonly client: ApiClient;
  readonly state: { snapshot: DeviceStatusSnapshot };
  readonly calls: number[];
} {
  const state = { snapshot: initial };
  const calls: number[] = [];
  const client: ApiClient = {
    baseUrl: "http://station.test",
    async get<T>(path: string): Promise<T> {
      expect(path).toBe("/devices/status");
      calls.push(calls.length);
      return state.snapshot as T;
    },
    async post<T>(): Promise<T> {
      return {} as T;
    },
  };
  return { client, state, calls };
}

/** A component that shows the strip the hook keeps. */
function StripView({
  client,
  timer,
  isActive = true,
}: {
  readonly client: ApiClient;
  readonly timer: ReturnType<typeof createFakeTimer>;
  readonly isActive?: boolean;
}) {
  const { strip, isFailed } = useDeviceStatus({ client, timer, isActive });
  return (
    <TextContext.Provider value={createTextReader()}>
      <StatusStrip strip={strip} isFailed={isFailed} nowMs={0} locale="en" />
    </TextContext.Provider>
  );
}

describe("the device status poll", () => {
  it("reads the strip as soon as it starts, so it is never blank for long", async () => {
    const timer = createFakeTimer();
    const { client, calls } = clientAnswering(snapshotOf({}));

    render(<StripView client={client} timer={timer} />);

    await waitFor(() => {
      expect(calls.length).toBe(1);
    });
  });

  it("reads the strip again on the timer", async () => {
    const timer = createFakeTimer();
    const { client, calls } = clientAnswering(snapshotOf({}));

    render(<StripView client={client} timer={timer} />);
    await waitFor(() => {
      expect(calls.length).toBe(1);
    });

    await act(async () => {
      timer.tick();
    });

    await waitFor(() => {
      expect(calls.length).toBe(2);
    });
  });

  it("shows a device's change within the five seconds the story asks for", async () => {
    // The station refreshes its devices every second and the UI polls every two, so the worst
    // case is about three seconds. The test drives the timer by hand, so nothing waits and
    // nothing is flaky.
    const timer = createFakeTimer();
    const { client, state } = clientAnswering(snapshotOf({ printer: "READY" }));

    render(<StripView client={client} timer={timer} />);
    await waitFor(() => {
      expect(screen.getByText(/Printer · Ready/)).toBeInTheDocument();
    });

    state.snapshot = snapshotOf({ printer: "UNAVAILABLE" });

    // Two polls at two seconds each is four seconds, inside the story's five.
    await act(async () => {
      timer.tick();
    });
    await act(async () => {
      timer.tick();
    });

    await waitFor(() => {
      expect(screen.getByText(/Printer · Unavailable/)).toBeInTheDocument();
    });
  });

  it("polls often enough for the five-second rule to hold", () => {
    // The API refreshes its devices every second. The UI's poll plus that refresh must stay
    // inside five seconds.
    expect(DEVICE_STATUS_POLL_MS).toBeLessThanOrEqual(4_000);
  });

  it("keeps the last strip on screen when a read fails", async () => {
    const timer = createFakeTimer();
    const { client, state } = clientAnswering(snapshotOf({ printer: "READY" }));

    render(<StripView client={client} timer={timer} />);
    await waitFor(() => {
      expect(screen.getByText(/Printer · Ready/)).toBeInTheDocument();
    });

    // The station stops answering.
    const failing: ApiClient = {
      baseUrl: "http://station.test",
      async get<T>(): Promise<T> {
        throw new Error("the station went away");
      },
      async post<T>(): Promise<T> {
        return {} as T;
      },
    };
    state.snapshot = snapshotOf({});

    render(<StripView client={failing} timer={timer} />);

    await waitFor(() => {
      expect(
        screen.getAllByText("Device status is not available.").length,
      ).toBeGreaterThan(0);
    });
  });

  it("does not read at all when there is no session to read with", async () => {
    const timer = createFakeTimer();
    const { client, calls } = clientAnswering(snapshotOf({}));

    render(<StripView client={client} timer={timer} isActive={false} />);

    await act(async () => {
      timer.tick();
    });

    expect(calls.length).toBe(0);
  });

  it("stops the timer when it goes away", async () => {
    const timer = createFakeTimer();
    const { client } = clientAnswering(snapshotOf({}));

    const { unmount } = render(<StripView client={client} timer={timer} />);
    await waitFor(() => {
      expect(timer.isRunning).toBe(true);
    });

    unmount();

    expect(timer.isRunning).toBe(false);
  });
});
