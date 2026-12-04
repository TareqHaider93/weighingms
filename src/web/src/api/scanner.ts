import type { ApiClient } from "./api-client";

/**
 * The scanner calls the sign-in screen makes.
 *
 * The station delivers scans of four kinds, and the sign-in screen cares about one of them: the
 * operator's badge. The others belong to other screens and are ignored here.
 */

/** The four kinds of label the station recognises. */
export const SCAN_TYPES = [
  "BATCH_CARD",
  "DYESTUFF_BARCODE",
  "OPERATOR_BADGE",
  "CONTAINER_TAG",
] as const;

/** The kind of label that was read. */
export type ScanType = (typeof SCAN_TYPES)[number];

/** True when the value names one of the four kinds. */
export function isScanType(value: unknown): value is ScanType {
  return (
    typeof value === "string" &&
    (SCAN_TYPES as readonly string[]).includes(value)
  );
}

/** One scan, as the API sends it. */
export interface ScanEvent {
  readonly eventId: string;
  readonly type: ScanType;
  readonly code: string;
  readonly scannedAt: string;
}

/** A scan that could not be read. */
export interface ScanFailure {
  readonly type: string | null;
  readonly code: string | null;
  readonly reason: string;
}

/** The scans the station has read and nobody has taken yet. */
export interface ScanRead {
  readonly scans: readonly ScanEvent[];
  readonly failures: readonly ScanFailure[];
}

/**
 * Reads the scans the station has not delivered yet.
 *
 * The read is a poll rather than a stream: every operator-facing route in the station needs a
 * bearer token, and the browser's `EventSource` cannot send one, so the stream could not be
 * subscribed to without changing the API's authentication. The poll carries the token in an
 * ordinary header and works today.
 */
export async function readScans(client: ApiClient): Promise<ScanRead> {
  const read = await client.get<{
    scans?: ScanEvent[];
    failures?: ScanFailure[];
  }>("/scanner/scans");
  return {
    scans: read.scans ?? [],
    failures: read.failures ?? [],
  };
}

/**
 * The badge scans in a read.
 *
 * Only the scans of an operator badge are taken, and only the code: the code is the badge number
 * the operator typed on their badge. The newest scan wins, because a badge scanned twice in a
 * moment is the same badge.
 */
export function badgeScans(read: ScanRead): string[] {
  return read.scans
    .filter((scan) => scan.type === "OPERATOR_BADGE")
    .map((scan) => scan.code.trim())
    .filter((code) => code !== "");
}
