import type { ScanEvent } from "./scanner-types";

/**
 * The port the rest of the station codes against for the scanner.
 *
 * It speaks business terms only: no wire format, no units, no status codes. The adapter behind it
 * may be replaced (the dummy, a real scanner, a fake) without any caller changing.
 *
 * The port is new in bolt 015, so nothing had to be repurposed. A later bolt may widen it **beside**
 * these two methods; it must not change what they mean.
 */
export interface ScannerPort {
  /**
   * The scans the device has delivered, oldest first.
   *
   * The device decides the order, and the station delivers them in that order. The port does not
   * ask for "new since" anything, because how a device is asked for what it has already said is
   * the adapter's business: a device with a cursor and a device with a list are the same port.
   */
  listScans(): Promise<ScanEvent[]>;
  /**
   * Whether the scanner is working.
   *
   * It answers `false` when the scanner says it is unavailable — the device answered, and the
   * answer was "I am down". It fails with `SCANNER_UNAVAILABLE` when the scanner could not be
   * reached at all, which is a different fact: the station does not know whether the scanner is
   * working, only that it could not ask.
   */
  isAvailable(): Promise<boolean>;
}
