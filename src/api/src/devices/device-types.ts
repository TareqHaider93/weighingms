/**
 * The status aggregate's business types: what the strip shows.
 *
 * The strip is the mockup's status strip (element E15): both scales, the scanner, the printer and
 * the OrgaTEX link. The first four are devices and each has an availability state; the fifth is the
 * link to the outside OrgaTEX system, and it carries the link time beside its state.
 */

/** The identifiers of the five things the strip carries. */
export const DEVICE_IDS = [
  "precision",
  "heavy-duty",
  "scanner",
  "printer",
  "orgatex",
] as const;

export type DeviceId = (typeof DEVICE_IDS)[number];

/**
 * What the strip says about one thing.
 *
 * - `READY` — the device answered, and it said it is working.
 * - `UNAVAILABLE` — the device answered, and it said it is down.
 * - `UNKNOWN` — the station has no recent answer from the device. It may be down, it may be slow,
 *   and the station does not know which. It is never shown as ready: the strip does not claim more
 *   than the station knows.
 */
export const DEVICE_STATES = ["READY", "UNAVAILABLE", "UNKNOWN"] as const;

export type DeviceState = (typeof DEVICE_STATES)[number];

/** True when the value names one of the five things the strip carries. */
export function isDeviceId(value: unknown): value is DeviceId {
  return (
    typeof value === "string" &&
    (DEVICE_IDS as readonly string[]).includes(value)
  );
}

/** One indicator on the strip. */
export interface DeviceStatus {
  /** Which thing this indicator is about. */
  readonly deviceId: DeviceId;
  /** The name the strip shows. */
  readonly label: string;
  /** What the strip says about it. */
  readonly state: DeviceState;
  /**
   * When the station last heard from the device, as an ISO timestamp.
   *
   * It is absent when the station has never heard from the device: there is no instant to report,
   * and inventing one would be a lie.
   */
  readonly lastSeenAt: string | null;
  /** When the station last asked the device, as an ISO timestamp. */
  readonly checkedAt: string;
}

/** The whole strip, as one read. */
export interface DeviceStatusSnapshot {
  /** The five indicators, in the order the strip shows them. */
  readonly devices: DeviceStatus[];
  /**
   * When the station last heard from the OrgaTEX system, as an ISO timestamp.
   *
   * It is absent when the station has never heard from it.
   */
  readonly orgatexLinkAt: string | null;
  /** When the snapshot was taken, as an ISO timestamp. */
  readonly readAt: string;
}
