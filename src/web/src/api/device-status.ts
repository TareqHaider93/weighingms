/**
 * The device status strip, as the API reports it.
 *
 * The types mirror `GET /devices/status` exactly. The UI reads the **device id** and the **state**,
 * and never the API's `label`: a label that comes from the server is a string that cannot be
 * translated, so a second language would show the device names in English while the rest of the
 * strip was in that language. The id is the stable contract and the name is presentation, so the
 * name lives in the text table.
 */

/** The five things the strip carries. */
export const DEVICE_IDS = [
  "precision",
  "heavy-duty",
  "scanner",
  "printer",
  "orgatex",
] as const;

/** Which thing an indicator is about. */
export type DeviceId = (typeof DEVICE_IDS)[number];

/** True when the value names one of the five things the strip carries. */
export function isDeviceId(value: unknown): value is DeviceId {
  return (
    typeof value === "string" &&
    (DEVICE_IDS as readonly string[]).includes(value)
  );
}

/**
 * What the strip says about one thing.
 *
 * - `READY` — the device answered and said it is working.
 * - `UNAVAILABLE` — the device answered and said it is down.
 * - `UNKNOWN` — the station has no recent answer; it is never shown as ready.
 */
export const DEVICE_STATES = ["READY", "UNAVAILABLE", "UNKNOWN"] as const;

/** What the strip says about one thing. */
export type DeviceState = (typeof DEVICE_STATES)[number];

/** True when the value names one of the three states. */
export function isDeviceState(value: unknown): value is DeviceState {
  return (
    typeof value === "string" &&
    (DEVICE_STATES as readonly string[]).includes(value)
  );
}

/** One indicator on the strip, as the API sends it. */
export interface DeviceStatus {
  readonly deviceId: DeviceId;
  /** The name the API sends. The UI does not render it; the text table names the device instead. */
  readonly label: string;
  readonly state: DeviceState;
  readonly lastSeenAt: string | null;
  readonly checkedAt: string;
}

/** The whole strip, in one read. */
export interface DeviceStatusSnapshot {
  readonly devices: readonly DeviceStatus[];
  /** When the station last heard from the OrgaTEX system, or null when it never has. */
  readonly orgatexLinkAt: string | null;
  /** When the snapshot was taken. */
  readonly readAt: string;
}

/**
 * The strip as the UI holds it: the five indicators in the order they are shown.
 *
 * The API may answer with the five in any order, and the strip's order is the mockup's (E15), so
 * the UI puts them in that order itself. A device the API did not mention is left out: the station
 * decides which devices exist, and an indicator for a device that is not there would be a lie.
 */
export interface StripIndicator {
  readonly deviceId: DeviceId;
  readonly state: DeviceState;
}

/** The strip the UI shows. */
export interface DeviceStrip {
  readonly indicators: readonly StripIndicator[];
  readonly orgatexLinkAt: string | null;
  readonly readAt: string;
}

/**
 * Turns the API's snapshot into the strip the UI shows.
 *
 * The order is the mockup's: both scales, the scanner, the printer, then the OrgaTEX link. An
 * indicator whose state the API did not name is shown as unknown rather than dropped, because a
 * device that is on the strip but has not answered is exactly what "unknown" means.
 */
export function toStrip(snapshot: DeviceStatusSnapshot): DeviceStrip {
  const byId = new Map<DeviceId, DeviceState>();
  for (const device of snapshot.devices) {
    byId.set(
      device.deviceId,
      isDeviceState(device.state) ? device.state : "UNKNOWN",
    );
  }

  return {
    indicators: DEVICE_IDS.map((deviceId) => ({
      deviceId,
      state: byId.get(deviceId) ?? "UNKNOWN",
    })),
    orgatexLinkAt: snapshot.orgatexLinkAt,
    readAt: snapshot.readAt,
  };
}

/**
 * Whether the scanner is working.
 *
 * The sign-in screen offers the manual badge entry when it is not. Only `READY` counts as working:
 * a scanner the station has stopped hearing from is not known to be working, and the manual entry
 * costs the operator nothing.
 */
export function isScannerReady(strip: DeviceStrip): boolean {
  const scanner = strip.indicators.find(
    (indicator) => indicator.deviceId === "scanner",
  );
  return scanner?.state === "READY";
}
