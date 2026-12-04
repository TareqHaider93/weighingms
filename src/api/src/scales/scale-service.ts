import {
  classify,
  createWeighingTarget,
  quantityFromMilligrams,
  type ScaleProfile,
  type WeightResult,
} from "@weighingms/shared";

import { scaleTareNotApplied } from "./scale-errors";
import type { ScalePort } from "./scale-port";
import type { ScaleReading, ScaleSummary } from "./scale-types";
import type { WeightStream } from "./weight-stream";

/**
 * The station's side of the scale boundary, where the business rules live.
 *
 * The service knows about the weighing target and the classification; it knows nothing about HTTP,
 * status codes or wire formats. It reaches the device through the port and the live readings through
 * the stream.
 */

/** What the station tells the operator about a reading. */
export interface ScaleReadingView {
  readonly reading: ScaleReading;
  /** The classification of the net weight against the target, or null when there is no target yet. */
  readonly result: WeightResult | null;
  /** How far behind the reading was when the station handed it on, in milliseconds. */
  readonly lagMs: number;
}

/** The station's answer to a re-tare. */
export interface TareOutcome {
  readonly scaleId: string;
  /** The reading the scale took right after the tare. */
  readonly reading: ScaleReading;
  /** The tare in force after the command, in whole milligrams. */
  readonly tareMg: number;
  /** The classification of the reading after the tare. */
  readonly result: WeightResult | null;
}

/** What the caller must tell the station to classify a reading: the target and the scale's own step. */
export interface WeighingContext {
  /** What must be weighed, in whole milligrams. */
  readonly targetMg: number;
  /** The permitted deviation, in whole milligrams. */
  readonly toleranceMg: number;
  /** The scale the reading was taken on, so the classifier knows its resolution. */
  readonly scale: ScaleProfile;
  /** How close to the target the "approaching" hint appears, as a percentage. */
  readonly approachingPercent?: number;
}

export interface ScaleService {
  /** The scales the station may work with. */
  listScales(): Promise<ScaleSummary[]>;
  /** The latest reading of one scale, classified against the caller's target. */
  getReading(
    scaleId: string,
    context?: WeighingContext,
  ): Promise<ScaleReadingView>;
  /**
   * Classifies a reading against the caller's target.
   *
   * The stream route uses it so that a streamed reading and a fetched reading are classified by the
   * same code, with the same target — the station can never show two different verdicts about one
   * reading.
   */
  classifyReading(
    reading: ScaleReading,
    context: WeighingContext | undefined,
  ): WeightResult | null;
  /**
   * The re-tare command.
   *
   * The device zeroes itself and answers with the reading it took right after. The station checks
   * that the tare really took effect — a non-zero net weight means it did not, and the command fails
   * rather than reporting a success that did not happen.
   */
  tare(scaleId: string, context?: WeighingContext): Promise<TareOutcome>;
  /** The stream the live weight comes from. */
  readonly stream: WeightStream;
}

export interface ScaleServiceDependencies {
  /** The device side. */
  readonly scale: ScalePort;
  /** The live weight stream. */
  readonly stream: WeightStream;
}

/** The default gap below the target at which the "approaching" hint appears. */
export const DEFAULT_APPROACHING_PERCENT = 10;

/**
 * Classifies a reading against the caller's target, or returns nothing when there is no target yet.
 *
 * The classification is unit 001's: the shared kernel's `classify` is called as it is, so the API and
 * the UI can never come to different conclusions about the same reading.
 *
 * A net weight below zero gets no verdict. The shared kernel's quantity is zero or more by
 * definition, and a scale that weighs negative — after a tare, with less on it than the tare was
 * taken from — is a real reading that the kernel cannot judge. The station shows the number and
 * leaves the verdict empty rather than inventing one.
 */
function classifyAgainst(
  reading: ScaleReading,
  context: WeighingContext | undefined,
): WeightResult | null {
  if (context === undefined || reading.netMg < 0) {
    return null;
  }
  const target = createWeighingTarget({
    targetMg: context.targetMg,
    toleranceMg: context.toleranceMg,
  });
  return classify(
    quantityFromMilligrams(reading.netMg),
    target,
    context.scale,
    context.approachingPercent ?? DEFAULT_APPROACHING_PERCENT,
  );
}

/** Whether the held reading is newer than the one the device just answered with. */
function isHeldNewer(fresh: ScaleReading, held: ScaleReading): boolean {
  const freshAt = Date.parse(fresh.readAt);
  const heldAt = Date.parse(held.readAt);
  if (Number.isNaN(freshAt) || Number.isNaN(heldAt)) {
    return false;
  }
  return heldAt > freshAt;
}

export function createScaleService({
  scale,
  stream,
}: ScaleServiceDependencies): ScaleService {
  return {
    stream,

    async listScales(): Promise<ScaleSummary[]> {
      return scale.listScales();
    },

    async getReading(
      scaleId: string,
      context?: WeighingContext,
    ): Promise<ScaleReadingView> {
      const reading = await scale.getWeight(scaleId);
      const held = stream.latest(scaleId);
      // The stream's own reading is preferred when it is the newer one, because the stream is what
      // the browser is watching; the device's fresh answer is used when the stream has nothing yet.
      const current =
        held !== undefined && isHeldNewer(reading, held) ? held : reading;
      const lagMs = Math.max(0, Date.now() - Date.parse(current.readAt));
      return {
        reading: current,
        result: classifyAgainst(current, context),
        lagMs,
      };
    },

    classifyReading(
      reading: ScaleReading,
      context: WeighingContext | undefined,
    ): WeightResult | null {
      return classifyAgainst(reading, context);
    },

    async tare(
      scaleId: string,
      context?: WeighingContext,
    ): Promise<TareOutcome> {
      const result = await scale.tare(scaleId);
      // The command only counts as done when the scale really is at zero. A device that answered a
      // tare with a non-zero net weight did not apply it, and saying otherwise would let the
      // operator believe the weighing had been reset when it had not.
      if (result.reading.netMg !== 0) {
        throw scaleTareNotApplied(scaleId, result.reading.netMg);
      }
      return {
        scaleId,
        reading: result.reading,
        tareMg: result.tareMg,
        result: classifyAgainst(result.reading, context),
      };
    },
  };
}
