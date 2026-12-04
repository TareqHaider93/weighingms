import { DummyError } from "../dummy-error";

/**
 * The four kinds of label the dummy scanner reads. A real scanner would decide this from the label
 * itself; the dummy takes it from the trigger, because the dummy knows nothing about batches,
 * dyestuffs, operators or containers.
 */
export const SCAN_TYPES = [
  "BATCH_CARD",
  "DYESTUFF_BARCODE",
  "OPERATOR_BADGE",
  "CONTAINER_TAG",
] as const;

export type ScanType = (typeof SCAN_TYPES)[number];

/** A delivered scan. It carries the type that was scanned and the code as it was read. */
export interface ScanEvent {
  eventId: string;
  type: ScanType;
  code: string;
  scannedAt: string;
}

export interface ScanTrigger {
  type: ScanType;
  code: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isScanType(value: unknown): value is ScanType {
  return (
    typeof value === "string" &&
    (SCAN_TYPES as readonly string[]).includes(value)
  );
}

/**
 * Reads the body of a scan trigger: the type of label and the code that was read. A blank code is
 * refused, but the code itself is never checked against anything: an unknown code is a valid scan,
 * the consumer decides what it means.
 */
export function parseScanTrigger(body: unknown): ScanTrigger {
  if (!isRecord(body)) {
    throw new DummyError(
      400,
      "INVALID_SCAN",
      "The request body must contain a type and a code",
    );
  }

  const type = body["type"];
  if (!isScanType(type)) {
    throw new DummyError(
      400,
      "INVALID_SCAN_TYPE",
      `The scan type must be one of ${SCAN_TYPES.join(", ")}`,
    );
  }

  const code = body["code"];
  if (typeof code !== "string" || code.trim() === "") {
    throw new DummyError(400, "INVALID_SCAN_CODE", "The scan needs a code");
  }

  return { type, code };
}
