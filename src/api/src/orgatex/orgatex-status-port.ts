import type { OrgatexPort } from "./orgatex-port";

/**
 * The link side of the port, added beside the read side.
 *
 * `OrgatexPort` itself is untouched: bolt 011 promised its three read methods to unit 008's
 * bolt 017, which fakes the port in its tests. This interface extends that port with the one call
 * the status strip needs, so the link can be checked without changing what the read side means.
 */
export interface OrgatexStatusPort extends OrgatexPort {
  /**
   * Checks that the link to the outside system is up, and answers when it last answered.
   *
   * The instant is the moment the call came back, measured with the station's own clock: the
   * outside system's answer carries no timestamp of its own, so the station can only report when it
   * last heard from it.
   *
   * It fails with `ORGTEX_UNAVAILABLE` when the system cannot be reached.
   */
  checkLink(): Promise<Date>;
}
