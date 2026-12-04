import type { ApiClient } from "./api-client";
import { badgeScans, readScans } from "./scanner";

/**
 * The badge scan reader: the one way the sign-in screen hears about a badge that was scanned.
 *
 * **Why this is a port and not a direct call.** The station's scan routes (`GET /scanner/scans`,
 * `GET /scanner/last`) are operator-facing and therefore need a bearer token. The sign-in screen
 * is shown when there is **no** session, so those routes refuse the call while the operator is
 * still signing in. The badge id is not a secret — it is the badge number, printed on the badge —
 * but the API cannot tell "a badge is being scanned" from "an operator is reading the scan
 * queue", and it protects the second with a session.
 *
 * This bolt does not change the API. So the reader is a port with two shapes:
 *
 * - `createBadgeScanReader(client)` polls `GET /scanner/scans` with whatever token the session
 *   holds. It works whenever the operator already has a session, and it is the reading the app
 *   uses after the first sign-in.
 * - The port is what the sign-in screen depends on, so a later bolt that adds an unauthenticated
 *   badge-scan route (or widens the existing one) can supply a different reader **without
 *   touching the sign-in screen**. The change is one factory.
 *
 * Until such a route exists, the sign-in screen shows the manual badge field and says the reader
 * is not working — which is the story's own edge case, handled honestly rather than silently.
 */

/** A badge scan reader. It reports the badge numbers it has seen since it was last asked. */
export interface BadgeScanReader {
  /**
   * The badge numbers that have been scanned since the last call.
   *
   * An empty list means either that nothing was scanned or that the scan could not be read. The
   * reader says which by the second answer.
   */
  readonly read: () => Promise<BadgeScanReading>;
}

/** What a read of the scanner found. */
export interface BadgeScanReading {
  /** The badge numbers that were scanned, oldest first. */
  readonly badgeIds: readonly string[];
  /** Whether the scan could be read at all. */
  readonly isReachable: boolean;
}

/**
 * Builds the reader that polls the station's scan route.
 *
 * A failure to read is not a failure of the app: the station may simply be refusing the call
 * because there is no session yet. The reader says so, and the screen offers the manual entry.
 */
export function createBadgeScanReader(client: ApiClient): BadgeScanReader {
  return {
    read: async (): Promise<BadgeScanReading> => {
      try {
        const read = await readScans(client);
        return { badgeIds: badgeScans(read), isReachable: true };
      } catch {
        return { badgeIds: [], isReachable: false };
      }
    },
  };
}
