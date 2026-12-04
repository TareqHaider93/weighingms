import type { ScanEvent, ScanTrigger } from "./scan-event";

/**
 * How many delivered events the dummy keeps. A demo run must not grow without limit; the oldest
 * events fall off the end.
 */
export const MAX_SCAN_EVENTS = 200;

export interface ScanStoreOptions {
  now: () => Date;
}

export interface ScanStore {
  /** Delivers a scan and returns the event that was delivered. */
  deliver(trigger: ScanTrigger): ScanEvent;
  /** The delivered events, oldest first. */
  list(): ScanEvent[];
  reset(): void;
}

/**
 * The events the dummy scanner delivered, in memory and in the order they arrived. The dummy never
 * drops an event for being unknown: delivering the scan faithfully is the whole job, and the
 * consumer decides what the code means.
 */
export function createScanStore({ now }: ScanStoreOptions): ScanStore {
  let events: ScanEvent[] = [];
  let counter = 0;

  return {
    deliver({ type, code }) {
      counter += 1;
      const event: ScanEvent = {
        eventId: `SCAN-${String(counter).padStart(5, "0")}`,
        type,
        code,
        scannedAt: now().toISOString(),
      };
      events.push(event);
      if (events.length > MAX_SCAN_EVENTS) {
        events = events.slice(events.length - MAX_SCAN_EVENTS);
      }
      return event;
    },
    list: () => [...events],
    reset() {
      events = [];
      counter = 0;
    },
  };
}
