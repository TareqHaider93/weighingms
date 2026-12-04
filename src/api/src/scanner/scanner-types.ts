/**
 * The adapter's business types for the scanner, in the station's own terms.
 *
 * They speak in business terms: a scan with its kind and the code that was read, and no wire
 * format. The adapter behind the port may be replaced (the dummy, a real scanner, a fake) without
 * any caller changing.
 */

/**
 * The four kinds of label the station recognises.
 *
 * A real scanner would decide the kind from the label itself; the dummy takes it from the trigger,
 * because the dummy knows nothing about batches, dyestuffs, operators or containers. Either way,
 * the station only knows these four, and a scan of a fifth kind is not a scan it can deliver.
 */
export const SCAN_TYPES = [
  "BATCH_CARD",
  "DYESTUFF_BARCODE",
  "OPERATOR_BADGE",
  "CONTAINER_TAG",
] as const;

export type ScanType = (typeof SCAN_TYPES)[number];

/** True when the value names one of the four kinds of label the station recognises. */
export function isScanType(value: unknown): value is ScanType {
  return (
    typeof value === "string" &&
    (SCAN_TYPES as readonly string[]).includes(value)
  );
}

/**
 * One delivered scan: the kind of label that was read and the code as it was read.
 *
 * The code is never resolved here. What a batch card or a dyestuff barcode means is the workflow's
 * business (units 008 and 009), and the station's job at this boundary is only to deliver the scan
 * faithfully.
 */
export interface ScanEvent {
  /** The device's own id for the scan. It grows with every scan, so it orders them. */
  readonly eventId: string;
  /** The kind of label that was read. */
  readonly type: ScanType;
  /** The code as it was read, exactly as the device reported it. */
  readonly code: string;
  /** When the scan was read, as an ISO timestamp. */
  readonly scannedAt: string;
}
