import type {
  ScaleReading,
  ScaleStatus,
  ScaleSummary,
  ScaleTareResult,
} from "./scale-types";

/**
 * The port the rest of the station codes against for the scale.
 *
 * It speaks business terms only: no wire format, no units, no status codes. The adapter behind it
 * may be replaced (the dummy, a real scale, a fake) without any caller changing.
 *
 * The port is widened additively. Bolt 014 adds reading stability, unavailable detection and
 * calibration status **beside** these methods; it does not change what these mean.
 */
export interface ScalePort {
  /** The scales the device side knows, so the station can offer a choice. */
  listScales(): Promise<ScaleSummary[]>;
  /** The latest reading of one scale. */
  getWeight(scaleId: string): Promise<ScaleReading>;
  /** Asks the scale to zero itself, and answers with the reading it took right after. */
  tare(scaleId: string): Promise<ScaleTareResult>;
  /**
   * The latest reading of one scale, with the stability flag resolved.
   *
   * This is the read the settling rule uses. A device that sends **no** stable flag is treated as
   * **not stable**: the flag is the only evidence of a settled weight, and its absence is not
   * evidence. A flag that is present but is not a boolean is still refused as an unusable answer.
   *
   * `getWeight` is the strict read and keeps its meaning: the device must report the flag.
   *
   * The method is optional so that an adapter written before this widening is still a valid port.
   */
  getWeightState?(scaleId: string): Promise<ScaleReading>;

  /**
   * The scale's health, as the device reports it.
   *
   * Optional for the same reason: an adapter that has not been widened yet has no status to
   * report, and the station then falls back to what the scale list says.
   */
  getScaleStatus?(scaleId: string): Promise<ScaleStatus>;

  /**
   * The scale's health, under the name the status strip uses.
   *
   * This is the same read as `getScaleStatus`. Two names exist because two parts of the station
   * grew the call independently, and one path to the device's status endpoint cannot be renamed
   * under either of them without breaking one of them.
   *
   * Optional, like its twin: an adapter that offers one of the two names is a valid port.
   */
  getStatus?(scaleId: string): Promise<ScaleStatus>;
}
