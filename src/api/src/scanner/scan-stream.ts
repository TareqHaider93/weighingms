import { AppError } from "@weighingms/shared";

import { scanCodeUnknown } from "./scanner-errors";
import type { ScannerPort } from "./scanner-port";
import { isScanType, type ScanEvent } from "./scanner-types";

/**
 * The scan stream: the station's end of the scanner's events.
 *
 * The stream reads the device and puts every scan it has not read yet into a queue. It is the one
 * place that decides which scans are new and in what order they are delivered, so the ordering
 * rule has exactly one home.
 *
 * The clock is injected, so the moment the station read a scan can be asserted against a clock the
 * test drives by hand rather than against a wall clock. The timing of the reads belongs to the
 * service, which owns the timer.
 */

/** How often the service reads the device for its scans, in milliseconds. */
export const DEFAULT_SCAN_POLL_INTERVAL_MS = 250;

/** The clock the stream reads the time from. */
export interface ScanClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/**
 * A scan the station could not read.
 *
 * The stream reports it as a failure rather than dropping it, so the operator is told the scan was
 * not understood. The scan is not queued as read: the station has not understood it, and
 * pretending otherwise would hide the mistake.
 */
export interface ScanReadFailure {
  /** The kind of label the device named, when it named one the station does not know. */
  readonly type: string | undefined;
  /** The code as the device read it, when there was one. */
  readonly code: string | undefined;
  /** Why the station could not read the scan. */
  readonly reason: string;
}

export interface ScanStreamOptions {
  /** The device side. */
  readonly scanner: ScannerPort;
  /** The clock the stream reads the time from. */
  readonly clock: ScanClock;
}

export interface ScanStream {
  /**
   * Asks the device once, right now, and reads whatever it has.
   *
   * It answers with the scans it read, in the device's order. It fails when the device cannot be
   * reached; the caller decides what that means.
   */
  pollNow(): Promise<ScannedEvent[]>;
  /**
   * The scans of the last poll that the station could not read.
   *
   * They are reported once, so a caller is told about a scan it could not use and the scan is not
   * retried for ever.
   */
  failures(): ScanReadFailure[];
  /** The last scan the station read, or undefined when it has read none. */
  last(): ScanEvent | undefined;
}

/** What the stream hands on for each scan it read. */
export interface ScannedEvent {
  readonly event: ScanEvent;
  /** When the station read the scan, as an ISO timestamp. */
  readonly receivedAt: string;
}

/**
 * Reads a scan the way the station can use it.
 *
 * A scan is refused when its kind of label is one the station does not know, or when the code is
 * missing or blank. The code itself is never resolved: what a code refers to is the workflow's
 * business, and asking any other system about it here would make the station's reading of a scan
 * depend on the state of that system.
 */
export function readScan(event: ScanEvent): ScanEvent {
  if (!isScanType(event.type)) {
    throw scanCodeUnknown(
      `the scan kind ${String(event.type)} is not one the station knows`,
      event.code,
    );
  }
  if (typeof event.code !== "string" || event.code.trim() === "") {
    throw scanCodeUnknown("the scan carries no readable code");
  }
  return event;
}

/**
 * Why a scan could not be read, in words the operator can act on.
 *
 * The typed failure carries its own message for the API's response and a detailed reason for the
 * caller. The reason is the one that says what was wrong with the scan, so it is the one the
 * operator is shown.
 */
function reasonOf(error: unknown): string {
  if (error instanceof AppError) {
    const reason = error.details["reason"];
    if (typeof reason === "string" && reason !== "") {
      return reason;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "the scan could not be read";
}

/**
 * Whether a scan is one the station has not looked at yet.
 *
 * The device names every scan, and the names grow with the scans. A scan whose id the station has
 * already looked at is not new, no matter when the device listed it: the device holds the scans it
 * has delivered, so it lists the same scan again on every read.
 *
 * The station therefore keeps the ids of the scans it has looked at, not only the last one. The
 * device hands back the whole list every time, so a mark of "the last id" would let every scan
 * before it be delivered again on the next read.
 */
export function isNewScan(
  candidate: ScanEvent,
  seenIds: ReadonlySet<string>,
): boolean {
  return !seenIds.has(candidate.eventId);
}

export function createScanStream({
  scanner,
  clock,
}: ScanStreamOptions): ScanStream {
  /**
   * The ids of the scans the station has looked at.
   *
   * The device hands back the whole list on every read, so the station remembers every id it has
   * already handled rather than only the last one. A scan whose id is in here is not new.
   */
  const seenIds = new Set<string>();
  /** The failures of the last poll, so a caller is told about them once. */
  let lastFailures: ScanReadFailure[] = [];
  let lastRead: ScanEvent | undefined;

  /**
   * Reads the scans the device has that the station has not read yet.
   *
   * The device's own order is kept: the scans are walked in the order the device listed them and
   * read one after another. Two scans in quick succession are two consecutive entries in that
   * list, so they are read one after the other.
   */
  function read(events: ScanEvent[]): ScannedEvent[] {
    const readNow: ScannedEvent[] = [];
    const failures: ScanReadFailure[] = [];

    for (const event of events) {
      if (!isNewScan(event, seenIds)) {
        continue;
      }
      // The station has looked at this scan, so it is not looked at again: a scan it could not
      // read is reported once and not retried for ever.
      seenIds.add(event.eventId);
      try {
        const readable = readScan(event);
        const received: ScannedEvent = {
          event: readable,
          receivedAt: new Date(clock.now()).toISOString(),
        };
        lastRead = readable;
        readNow.push(received);
      } catch (error) {
        // The scan could not be read. It is reported and the station does not count it as read,
        // so it is neither silently swallowed nor claimed as understood.
        failures.push({
          type: event.type,
          code: event.code,
          reason: reasonOf(error),
        });
      }
    }

    lastFailures = failures;
    return readNow;
  }

  return {
    async pollNow(): Promise<ScannedEvent[]> {
      let events: ScanEvent[];
      try {
        events = await scanner.listScans();
      } catch (error) {
        lastFailures = [];
        throw error;
      }
      return read(events);
    },

    failures() {
      const reported = lastFailures;
      lastFailures = [];
      return reported;
    },

    last() {
      return lastRead;
    },
  };
}
