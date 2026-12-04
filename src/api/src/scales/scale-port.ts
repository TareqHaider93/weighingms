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
   * The health of one scale: whether it is plugged in and whether it is due for calibration.
   *
   * Added beside the three methods above by bolt 015, for the status strip. Bolt 014 adds its own
   * methods beside this one; neither changes what the others mean.
   */
  getStatus(scaleId: string): Promise<ScaleStatus>;
}
