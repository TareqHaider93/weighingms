import type { ScanEvent } from "./scanner-types";
import type { ScanReadFailure, ScanStream, ScannedEvent } from "./scan-stream";

/**
 * The station's side of the scanner boundary, where the business rules live.
 *
 * The service knows about the four kinds of label and about what it means for a scan to be
 * unreadable. It knows nothing about HTTP, status codes or wire formats, and it never looks a
 * code up: what a code refers to is the workflow's business (units 008 and 009), and this bolt
 * stays out of it.
 *
 * The service is the fan-out point and it owns the reading of the device. It hands every scan to
 * everyone who is watching and keeps the ones nobody took, so a caller that polls and a caller
 * that watches the live stream never take the same scan away from each other.
 */

/** The station's answer to a read of the scans. */
export interface ScanReadResult {
  /** The scans the station has read and nobody has taken yet, oldest first. */
  readonly scans: ScannedEvent[];
  /** The scans the station could not read, when there were any. */
  readonly failures: ScanReadFailure[];
}

/** The timer the service reads the device on. It is injected so a test can drive the reads. */
export interface ScanServiceTimer {
  /** Runs the callback every `intervalMs`, and returns a handle to stop it with. */
  start(callback: () => void, intervalMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
}

/** The real timer: a `setInterval` the service stops again when it stops. */
export function createRealScanServiceTimer(): ScanServiceTimer {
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

export interface ScannerService {
  /**
   * The scans the station has read and nobody has taken yet, oldest first.
   *
   * Taking the scans empties the queue, so the next read gives only what arrived since. A scan
   * the station could not read is reported as a failure and is not among the scans: it was not
   * understood, and nothing else changed because of it.
   */
  takeScans(): ScanReadResult;
  /**
   * Watches the scans as they arrive.
   *
   * The returned handle stops the watching. Every watcher sees every scan, in the device's order.
   */
  watch(
    onScan: (scanned: ScannedEvent) => void,
    onFailure: (failure: ScanReadFailure) => void,
  ): () => void;
  /** The last scan the station read, or null when it has read none. */
  lastScan(): ScanEvent | null;
  /** Asks the device once, right now, and reads whatever it has. */
  readNow(): Promise<ScannedEvent[]>;
  /** Stops reading the device. The station calls this when the process shuts down. */
  stopAll(): void;
}

export interface ScannerServiceDependencies {
  /** The live scan stream. */
  readonly stream: ScanStream;
  /** The timer the service reads the device on. */
  readonly timer?: ScanServiceTimer;
  /** How often the service reads the device, in milliseconds. */
  readonly pollIntervalMs?: number;
}

/** How often the service reads the device for its scans, in milliseconds. */
export const DEFAULT_SCAN_SERVICE_POLL_INTERVAL_MS = 250;

export function createScannerService({
  stream,
  timer = createRealScanServiceTimer(),
  pollIntervalMs = DEFAULT_SCAN_SERVICE_POLL_INTERVAL_MS,
}: ScannerServiceDependencies): ScannerService {
  /** The scans nobody has taken yet, for a caller that polls rather than watches. */
  let untaken: ScannedEvent[] = [];

  /** The failures nobody has taken yet, for a caller that polls rather than watches. */
  let untakenFailures: ScanReadFailure[] = [];

  const watchers = new Set<{
    readonly onScan: (scanned: ScannedEvent) => void;
    readonly onFailure: (failure: ScanReadFailure) => void;
  }>();

  /**
   * Reads the device and hands the scans on.
   *
   * The service reads the device itself rather than waiting for the stream's timer, so the order
   * of the reads is the order of the hand-ons: one read, one batch of scans, handed on in the
   * device's order.
   */
  async function pump(): Promise<void> {
    let read: ScannedEvent[];
    try {
      read = await stream.pollNow();
    } catch {
      // A device that cannot be reached is reported by the status strip. The service keeps
      // reading, so it recovers on its own.
      return;
    }

    for (const scanned of read) {
      untaken = [...untaken, scanned];
      for (const watcher of watchers) {
        watcher.onScan(scanned);
      }
    }

    const failures = stream.failures();
    untakenFailures = [...untakenFailures, ...failures];
    for (const failure of failures) {
      for (const watcher of watchers) {
        watcher.onFailure(failure);
      }
    }
  }

  const handle = timer.start(() => {
    void pump();
  }, pollIntervalMs);

  return {
    takeScans() {
      const scans = untaken;
      const failures = untakenFailures;
      untaken = [];
      untakenFailures = [];
      return { scans, failures };
    },

    watch(onScan, onFailure) {
      const watcher = { onScan, onFailure };
      watchers.add(watcher);
      return () => {
        watchers.delete(watcher);
      };
    },

    lastScan() {
      return stream.last() ?? null;
    },

    async readNow() {
      await pump();
      const scans = untaken;
      untaken = [];
      return scans;
    },

    stopAll() {
      timer.stop(handle);
      watchers.clear();
    },
  };
}
