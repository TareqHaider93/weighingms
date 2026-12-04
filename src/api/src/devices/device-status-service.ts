import type { OrgatexStatusPort } from "../orgatex/orgatex-status-port";
import type { PrinterPort } from "../printer/printer-port";
import type { ScalePort } from "../scales/scale-port";
import type { ScaleStatus } from "../scales/scale-types";
import type { ScannerPort } from "../scanner/scanner-port";

import {
  DEVICE_IDS,
  type DeviceId,
  type DeviceState,
  type DeviceStatus,
  type DeviceStatusSnapshot,
} from "./device-types";

/**
 * The device status aggregate: the strip the operator reads to know why something is blocked.
 *
 * The rule that shapes the whole service: **the strip never shows "ready" for something the
 * station has not heard from.** A device that answered recently and said it is working is ready; a
 * device that answered and said it is down is unavailable; a device the station has not heard from
 * is unknown. There is no fourth answer and no guessing.
 *
 * The aggregate is held and refreshed rather than computed on read, for two reasons. A read that
 * called five devices would make the whole read as slow as the slowest device, so one slow scale
 * would hold up the printer's indicator. And the rule "a slow endpoint is shown as unknown rather
 * than ready" is only expressible if the station knows *when* it last heard from a device — a state
 * computed on read has no age, and a held state has one.
 */

/**
 * How long a state stays trustworthy.
 *
 * A state older than this is no longer believed: the device may have gone down since the last
 * answer, and the station will not keep showing "ready" for a device it has stopped hearing from.
 * After this long the indicator is unknown.
 */
export const DEVICE_STATUS_STALE_MS = 5_000;

/** How often the service asks each device how it is. */
export const DEVICE_STATUS_REFRESH_MS = 1_000;

/** The clock the service reads the time from. It is injected so the bounds are testable. */
export interface StatusClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** The timer the service refreshes on. It is injected so a test can drive the refreshes by hand. */
export interface StatusTimer {
  /** Runs the callback every `intervalMs`, and returns a handle to stop it with. */
  start(callback: () => void, intervalMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
}

/** The real timer: a `setInterval` the service stops again when the process shuts down. */
export function createRealStatusTimer(): StatusTimer {
  return {
    start(callback, intervalMs) {
      const handle = setInterval(callback, intervalMs);
      handle.unref?.();
      return handle;
    },
    stop(handle) {
      clearInterval(handle as ReturnType<typeof setInterval>);
    },
  };
}

/** The label the strip shows for each of the five things. */
export const DEVICE_LABELS: Readonly<Record<DeviceId, string>> = {
  precision: "Scale 3 kg",
  "heavy-duty": "Scale 32 kg",
  scanner: "Scanner",
  printer: "Printer",
  orgatex: "OrgaTEX",
};

/**
 * What the station knows about one thing: the state it holds and when it was told.
 *
 * The `lastSeenAt` is the moment the device answered. It is absent when the device has never
 * answered: there is no instant to report, and inventing one would be a lie.
 */
interface HeldState {
  /** The state the station believes, before the staleness bound is applied. */
  readonly state: DeviceState;
  /** When the device answered, as an ISO timestamp, or null when it never has. */
  readonly lastSeenAt: string | null;
  /** When the station last asked the device, as an ISO timestamp. */
  readonly checkedAt: string;
}

/**
 * What the strip needs from a scale: the scale's own word about whether it is plugged in.
 *
 * The read has two names in the station — `getStatus` and `getScaleStatus` — because two parts of
 * the station grew the call independently. The strip asks for whichever the adapter offers, so
 * neither part has to be renamed for the other.
 */
export type ScaleStatusPort = ScalePort;

export interface DeviceStatusServiceOptions {
  /** The scale device side. */
  readonly scale: ScaleStatusPort;
  /** The scanner device side. */
  readonly scanner: ScannerPort;
  /** The printer device side. */
  readonly printer: PrinterPort;
  /** The outside OrgaTEX system. */
  readonly orgatex: OrgatexStatusPort;
  /** The clock the service reads the time from. */
  readonly clock: StatusClock;
  /** The timer the service refreshes on. */
  readonly timer: StatusTimer;
  /** How often the service asks each device how it is, in milliseconds. */
  readonly refreshIntervalMs?: number;
  /** How long a state stays trustworthy, in milliseconds. */
  readonly staleMs?: number;
}

export interface DeviceStatusService {
  /**
   * The strip, in one read.
   *
   * It never calls a device: it answers from the states the service holds. The states were
   * refreshed on the timer, and a state that has aged past the bound is shown as unknown.
   */
  status(): DeviceStatusSnapshot;
  /**
   * Asks every device how it is, right now, and answers with the strip.
   *
   * The devices are asked in parallel, so one slow device does not hold up the others. The answer
   * it gives is the state of the strip afterwards.
   */
  refresh(): Promise<DeviceStatusSnapshot>;
  /** Starts the refresh timer. The returned handle stops it. */
  start(): () => void;
  /** Stops every refresh. The service calls this when the process shuts down. */
  stopAll(): void;
}

/**
 * The state a held state shows once its age is taken into account.
 *
 * A state of *ready* that has aged past the bound is not believed any more. It becomes unknown
 * rather than unavailable: the station has not been told the device is down, it has simply stopped
 * hearing from it, and the two are different facts.
 *
 * A state of *unavailable* is not aged out. A device that said it is down has said so, and a device
 * that cannot be reached at all is down whether or not the station heard it say so. The bound is
 * about what the station may still vouch for, and a device it cannot vouch for is not ready either
 * way.
 */
export function stateAt(
  held: HeldState | undefined,
  nowMs: number,
  staleMs: number,
): DeviceState {
  if (held === undefined) {
    return "UNKNOWN";
  }
  if (held.state === "UNAVAILABLE") {
    return "UNAVAILABLE";
  }
  if (held.lastSeenAt === null) {
    // The device has never answered, so there is nothing to believe. It may be fine and the
    // station may simply not have asked yet, but the strip does not claim more than it knows.
    return "UNKNOWN";
  }
  const seenAt = Date.parse(held.lastSeenAt);
  if (Number.isNaN(seenAt)) {
    return "UNKNOWN";
  }
  if (nowMs - seenAt > staleMs) {
    return "UNKNOWN";
  }
  return held.state;
}

export function createDeviceStatusService({
  scale,
  scanner,
  printer,
  orgatex,
  clock,
  timer,
  refreshIntervalMs = DEVICE_STATUS_REFRESH_MS,
  staleMs = DEVICE_STATUS_STALE_MS,
}: DeviceStatusServiceOptions): DeviceStatusService {
  const held = new Map<DeviceId, HeldState>();
  /** The moment the station last heard from the OrgaTEX system. */
  let orgatexLinkAt: string | null = null;
  let handle: unknown;

  function nowIso(): string {
    return new Date(clock.now()).toISOString();
  }

  function remember(deviceId: DeviceId, state: DeviceState): void {
    held.set(deviceId, {
      state,
      lastSeenAt: nowIso(),
      checkedAt: nowIso(),
    });
  }

  /**
   * Records that the station could not reach the device.
   *
   * The state it held is kept, and only the moment it was asked is moved on. The held state ages:
   * once it is older than the bound the strip shows the device as unknown, because the station has
   * stopped hearing from it and cannot say that it is still ready.
   *
   * The device's own "I am down" is a different matter and is remembered as unavailable.
   */
  function rememberUnreachable(deviceId: DeviceId): void {
    const previous = held.get(deviceId);
    held.set(deviceId, {
      // A device that has never answered has no state to keep; it is unknown until it answers.
      state: previous?.state ?? "UNKNOWN",
      // The device did not answer, so the last moment it *did* answer is kept. It is the honest
      // answer to "when did we last hear from this device".
      lastSeenAt: previous?.lastSeenAt ?? null,
      checkedAt: nowIso(),
    });
  }

  /** Records that the device answered and said it is down. */
  function rememberUnavailable(deviceId: DeviceId): void {
    held.set(deviceId, {
      state: "UNAVAILABLE",
      // The device answered, so the station has heard from it, and that is the moment to report.
      lastSeenAt: nowIso(),
      checkedAt: nowIso(),
    });
  }

  /**
   * Asks one scale how it is, under whichever name the adapter offers.
   *
   * The two names are the same read, so the strip asks for the one the adapter has and never
   * needs both. An adapter that offers neither cannot say, and that is a failure like any other:
   * the scale is unknown.
   */
  async function readScaleStatus(scaleId: string): Promise<ScaleStatus> {
    const read = scale.getStatus ?? scale.getScaleStatus;
    if (read === undefined) {
      throw new Error("the scale adapter has no status to report");
    }
    return await read.call(scale, scaleId);
  }

  /**
   * Asks one scale how it is.
   *
   * A scale that answers says whether it is plugged in, and that is the scale's own word about
   * itself. A scale the station cannot reach is a different fact: the station keeps what it knew
   * and the state ages out to unknown.
   */
  async function refreshScale(scaleId: string): Promise<void> {
    try {
      const status = await readScaleStatus(scaleId);
      if (status.isConnected) {
        remember(scaleId as DeviceId, "READY");
      } else {
        rememberUnavailable(scaleId as DeviceId);
      }
    } catch {
      rememberUnreachable(scaleId as DeviceId);
    }
  }

  async function refreshScanner(): Promise<void> {
    try {
      const isAvailable = await scanner.isAvailable();
      if (isAvailable) {
        remember("scanner", "READY");
      } else {
        rememberUnavailable("scanner");
      }
    } catch {
      rememberUnreachable("scanner");
    }
  }

  async function refreshPrinter(): Promise<void> {
    try {
      const isAvailable = await printer.isAvailable();
      if (isAvailable) {
        remember("printer", "READY");
      } else {
        rememberUnavailable("printer");
      }
    } catch {
      rememberUnreachable("printer");
    }
  }

  /**
   * Asks the OrgaTEX system whether the link is up.
   *
   * The link time is the moment the call came back: the outside system's answer carries no
   * timestamp of its own, so the station reports when it last heard from it.
   */
  async function refreshOrgatex(): Promise<void> {
    try {
      const linkedAt = await orgatex.checkLink();
      orgatexLinkAt = linkedAt.toISOString();
      remember("orgatex", "READY");
    } catch {
      rememberUnreachable("orgatex");
    }
  }

  function snapshot(): DeviceStatusSnapshot {
    const nowMs = clock.now();
    const devices: DeviceStatus[] = DEVICE_IDS.map((deviceId) => {
      const deviceHeld = held.get(deviceId);
      return {
        deviceId,
        label: DEVICE_LABELS[deviceId],
        state: stateAt(deviceHeld, nowMs, staleMs),
        lastSeenAt: deviceHeld?.lastSeenAt ?? null,
        checkedAt: deviceHeld?.checkedAt ?? nowIso(),
      };
    });

    return { devices, orgatexLinkAt, readAt: nowIso() };
  }

  /**
   * Asks every device how it is.
   *
   * The five are asked together and each one's failure is its own: one device that cannot be
   * reached does not stop the others from answering, and does not make the whole refresh fail.
   */
  async function refreshAll(): Promise<DeviceStatusSnapshot> {
    await Promise.all([
      refreshScale("precision"),
      refreshScale("heavy-duty"),
      refreshScanner(),
      refreshPrinter(),
      refreshOrgatex(),
    ]);
    return snapshot();
  }

  return {
    status() {
      return snapshot();
    },

    async refresh() {
      return refreshAll();
    },

    start() {
      if (handle !== undefined) {
        return () => {
          this.stopAll();
        };
      }
      handle = timer.start(() => {
        void refreshAll();
      }, refreshIntervalMs);
      return () => {
        this.stopAll();
      };
    },

    stopAll() {
      if (handle !== undefined) {
        timer.stop(handle);
        handle = undefined;
      }
    },
  };
}
