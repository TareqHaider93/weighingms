import { useCallback, useEffect, useState } from "react";

import type { ApiClient } from "../../api/api-client";
import {
  toStrip,
  type DeviceStatusSnapshot,
  type DeviceStrip,
} from "../../api/device-status";
import { createRealTimer, type Timer } from "./timer";

/**
 * How often the strip asks the station for the device status.
 *
 * The station itself refreshes the five devices every second, so the API's answer changes within
 * about a second of a device changing state. Two seconds on top of that puts the worst case at
 * about three seconds — inside the five seconds the story asks for, with room for a slow answer.
 */
export const DEVICE_STATUS_POLL_MS = 2_000;

/** What the strip holds while it is being read. */
export interface DeviceStatusState {
  /** The strip as last read, or null before the first answer arrives. */
  readonly strip: DeviceStrip | null;
  /** Whether the last read failed. */
  readonly isFailed: boolean;
}

/** The strip's poll loop and the state it keeps. */
export interface DeviceStatusReader extends DeviceStatusState {
  /** Reads the strip now, without waiting for the timer. */
  readonly refresh: () => Promise<void>;
}

export interface UseDeviceStatusOptions {
  readonly client: ApiClient;
  /** The timer the poll runs on. */
  readonly timer?: Timer;
  /** How often the poll runs, in milliseconds. */
  readonly pollIntervalMs?: number;
  /** Whether the loop is running. It does not run when there is no session to read with. */
  readonly isActive?: boolean;
}

/**
 * Reads the device status and keeps it fresh.
 *
 * The loop reads immediately when it starts and then on the timer, so the strip is never blank for
 * longer than one read. A read that fails leaves the last strip on screen and marks the state as
 * failed: a strip that has gone blank tells the operator less than a strip that says it could not
 * be read.
 *
 * The timer is injected, so the test drives the polls by hand: it moves the clock, fires the
 * callback, and asserts that the strip now shows the new state. No test ever waits.
 */
export function useDeviceStatus({
  client,
  timer = createRealTimer(),
  pollIntervalMs = DEVICE_STATUS_POLL_MS,
  isActive = true,
}: UseDeviceStatusOptions): DeviceStatusReader {
  const [state, setState] = useState<DeviceStatusState>({
    strip: null,
    isFailed: false,
  });

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const snapshot =
        await client.get<DeviceStatusSnapshot>("/devices/status");
      setState({ strip: toStrip(snapshot), isFailed: false });
    } catch {
      setState((previous) => ({ strip: previous.strip, isFailed: true }));
    }
  }, [client]);

  useEffect(() => {
    if (!isActive) {
      return;
    }

    let isRunning = true;

    /**
     * The read the loop makes.
     *
     * The loop keeps its own running flag, so an answer that arrives after the component has gone
     * away does not set state on a component that is no longer there.
     */
    const poll = async (): Promise<void> => {
      try {
        const snapshot =
          await client.get<DeviceStatusSnapshot>("/devices/status");
        if (!isRunning) {
          return;
        }
        setState({ strip: toStrip(snapshot), isFailed: false });
      } catch {
        if (!isRunning) {
          return;
        }
        setState((previous) => ({ strip: previous.strip, isFailed: true }));
      }
    };

    void poll();
    const handle = timer.start(() => {
      void poll();
    }, pollIntervalMs);

    return () => {
      isRunning = false;
      timer.stop(handle);
    };
  }, [client, timer, pollIntervalMs, isActive]);

  return { strip: state.strip, isFailed: state.isFailed, refresh };
}
