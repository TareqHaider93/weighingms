import type { PrinterPrintResult, PrinterTicket } from "./printer-types";

/**
 * The port the rest of the station codes against. It speaks business terms only: no wire format, no
 * status codes. The adapter behind it may be replaced (the dummy printer, a real one, a fake) without
 * any caller changing.
 *
 * It is a port of its own, beside the OrgaTEX one, because the printer is a different outside system
 * with a different wire format. A port that could speak to both would have to carry both of their
 * vocabularies.
 *
 * It is widened additively. Bolt 015 adds `isAvailable` **beside** `print`, for the status strip;
 * it does not change what `print` means.
 */
export interface PrinterPort {
  /**
   * Sends one ticket to the printer.
   *
   * It fails with `PRINTER_UNAVAILABLE` when the printer cannot be reached, and with
   * `PRINTER_RESPONSE_INVALID` when the printer answered with something unusable. The two are
   * distinguishable, because "the printer is down" is a temporary fault the operator can retry.
   */
  print(ticket: PrinterTicket): Promise<PrinterPrintResult>;
  /**
   * Whether the printer is working.
   *
   * It answers `false` when the printer says it is unavailable — the device answered, and the
   * answer was "I am down". It fails with `PRINTER_UNAVAILABLE` when the printer could not be
   * reached at all, which is a different fact: the station does not know whether the printer is
   * working, only that it could not ask.
   */
  isAvailable(): Promise<boolean>;
}
