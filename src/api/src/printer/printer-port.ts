import type { PrinterPrintResult, PrinterTicket } from "./printer-types";

/**
 * The port the rest of the station codes against. It speaks business terms only: no wire format, no
 * status codes. The adapter behind it may be replaced (the dummy printer, a real one, a fake) without
 * any caller changing.
 *
 * It is a port of its own, beside the OrgaTEX one, because the printer is a different outside system
 * with a different wire format. A port that could speak to both would have to carry both of their
 * vocabularies.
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
}
