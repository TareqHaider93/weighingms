import {
  classify,
  createWeighingTarget,
  quantityFromMilligrams,
  type ScaleProfile,
  type WeightResult,
} from "@weighingms/shared";

import type { AuditService } from "../audit/audit-service";
import {
  evaluateConfirmationGate,
  type ConfirmationGate,
} from "./confirmation-gate";
import { scaleTareNotApplied } from "./scale-errors";
import type { ScalePort } from "./scale-port";
import type { ScaleReading, ScaleStatus, ScaleSummary } from "./scale-types";
import { statusCalibrationDueDate } from "./scale-types";
import {
  createScaleAvailabilityTracker,
  type ScaleAvailabilityTracker,
} from "./scale-availability";
import { isCalibrationDue } from "./scale-calibration";
import type { WeightStream } from "./weight-stream";

/**
 * The station's side of the scale boundary, where the business rules live.
 *
 * The service knows about the weighing target and the classification; it knows nothing about HTTP,
 * status codes or wire formats. It reaches the device through the port and the live readings through
 * the stream.
 *
 * Bolt 014's rules live here beside the others: the settling rule, the two-second availability rule
 * and the calibration rule. The service owns the availability tracker, because the tracker is a
 * business rule and the adapter only translates and reports.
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

/** What the station knows about one scale's health. */
export interface ScaleStatusView {
  readonly scaleId: string;
  /** What the device says: whether the scale is plugged in. */
  readonly isConnected: boolean;
  /** When the scale is next due for calibration, as an ISO timestamp. Null when there is no date. */
  readonly calibrationDueDate: string | null;
  /** The station's own judgement: whether the scale is past its due date. */
  readonly isCalibrationDue: boolean;
  /** The station's own judgement: whether the scale is still answering. */
  readonly isAvailable: boolean;
  /** Whether the reading the station holds has settled. */
  readonly isStable: boolean;
}

/** Who is asking for a confirmation to go ahead. */
export interface ConfirmationActor {
  /** The operator or supervisor behind the attempt. */
  readonly actorId: string;
  /** The weighing session the attempt belongs to, when there is one. */
  readonly sessionId?: string;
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

  /**
   * The station's view of a scale's health.
   *
   * It carries both the device's own report and the station's own verdicts, so the operator's
   * status strip can show the two side by side.
   */
  getStatus(scaleId: string): Promise<ScaleStatusView>;
  /**
   * Whether a weighing may be confirmed on this scale.
   *
   * This is the query: it judges the facts and writes nothing, so the UI may ask as often as it
   * likes. The weighing session (unit 009) is what calls it.
   */
  getConfirmationGate(
    scaleId: string,
    context?: WeighingContext,
  ): Promise<ConfirmationGate>;
  /**
   * An attempt to confirm a weighing on this scale.
   *
   * It is the same judgement as the query, and it writes the `CALIBRATION_BLOCK` audit event when
   * the scale is out of calibration — because a refusal on an uncalibrated scale is an exceptional
   * action that leaves a record.
   */
  attemptConfirmation(
    scaleId: string,
    actor: ConfirmationActor,
    context?: WeighingContext,
  ): Promise<ConfirmationGate>;
  /**
   * Records what the live stream saw, so the availability rule can judge the scale.
   *
   * The stream route hands the service every reading it pushes and every failure it sees; the
   * service is what turns those into the two-second verdict.
   */
  observeReading(scaleId: string, reading: ScaleReading): void;
  /** Records that a call to the device failed. */
  observeFailure(scaleId: string): void;
}

export interface ScaleServiceDependencies {
  /** The device side. */
  readonly scale: ScalePort;
  /** The live weight stream. */
  readonly stream: WeightStream;
  /**
   * The audit service the calibration block is written through. It is optional so that an adapter
   * built before the audit trail existed still works; the API always hands one in.
   */
  readonly audit?: AuditService;
  /** The clock the calibration rule and the availability rule read the time from. */
  readonly clock?: { now(): Date };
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
  audit,
  clock = { now: () => new Date() },
}: ScaleServiceDependencies): ScaleService {
  const availability: ScaleAvailabilityTracker = createScaleAvailabilityTracker(
    {
      clock: { now: () => clock.now().getTime() },
    },
  );

  /**
   * The device's status for one scale, or the station's best guess when the adapter has not been
   * widened.
   *
   * An adapter that offers no status has nothing to say, so the station falls back to the scale
   * list for the connection and reports no due date — which means "in calibration", because the
   * station never blocks a scale on a fact it does not have.
   */
  async function readStatus(scaleId: string): Promise<ScaleStatus> {
    const read = scale.getScaleStatus;
    if (read !== undefined) {
      const status = await read.call(scale, scaleId);
      // The adapter may name the due date either way. The station reads one name, so the other
      // is filled in from it here rather than leaving two spellings of the same fact to drift.
      const dueDate = statusCalibrationDueDate(status) ?? null;
      return {
        ...status,
        calibrationDueDate: dueDate,
        calibrationDueAt: dueDate,
      };
    }
    const scales = await scale.listScales();
    const found = scales.find((entry) => entry.scaleId === scaleId);
    return {
      scaleId,
      isConnected: found?.isConnected ?? false,
      calibrationDueDate: null,
    };
  }

  /** The reading the station holds for a scale, from the stream, when it has one. */
  function heldReading(scaleId: string): ScaleReading | undefined {
    return stream.latest(scaleId);
  }

  /**
   * The gate's facts, read from the device and from the station's own state.
   *
   * The reading is the one the stream holds — the same one the operator is looking at — because
   * the gate must judge the number on the screen and not a different one.
   */
  async function gateFacts(
    scaleId: string,
    context: WeighingContext | undefined,
  ): Promise<ConfirmationGate> {
    const [status, held] = await Promise.all([
      readStatus(scaleId),
      Promise.resolve(heldReading(scaleId)),
    ]);

    const name = (await scale.listScales()).find(
      (entry) => entry.scaleId === scaleId,
    )?.name;

    const reading = held;
    const result =
      reading === undefined ? null : classifyAgainst(reading, context);

    return evaluateConfirmationGate({
      scaleId,
      isStable: reading?.isStable === true,
      isAvailable: !availability.isUnavailable(scaleId),
      isCalibrationDue: isCalibrationDue(
        statusCalibrationDueDate(status) ?? null,
        clock.now(),
      ),
      ...(result === null ? {} : { classification: result.classification }),
      ...(name === undefined ? {} : { scaleName: name }),
    });
  }

  return {
    stream,

    async listScales(): Promise<ScaleSummary[]> {
      return scale.listScales();
    },

    async getReading(
      scaleId: string,
      context?: WeighingContext,
    ): Promise<ScaleReadingView> {
      // The tolerant read is preferred when the adapter offers one: a device that sends no stable
      // flag then gives the station a reading that is simply not stable, instead of an answer the
      // adapter refuses. The strict read stays for an adapter that has not been widened.
      const read = scale.getWeightState ?? scale.getWeight;
      let reading: ScaleReading;
      try {
        reading = await read.call(scale, scaleId);
      } catch (error) {
        // The device did not answer, so the silence clock keeps running: this is what makes the
        // two-second verdict.
        availability.observeFailure(scaleId);
        throw error;
      }
      availability.observeReading(scaleId, reading);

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

    async getStatus(scaleId: string): Promise<ScaleStatusView> {
      const status = await readStatus(scaleId);
      const held = heldReading(scaleId);
      const dueDate = statusCalibrationDueDate(status) ?? null;
      return {
        scaleId: status.scaleId,
        isConnected: status.isConnected,
        calibrationDueDate: dueDate,
        isCalibrationDue: isCalibrationDue(dueDate, clock.now()),
        isAvailable: !availability.isUnavailable(scaleId),
        isStable: held?.isStable === true,
      };
    },

    async getConfirmationGate(
      scaleId: string,
      context?: WeighingContext,
    ): Promise<ConfirmationGate> {
      return await gateFacts(scaleId, context);
    },

    async attemptConfirmation(
      scaleId: string,
      actor: ConfirmationActor,
      context?: WeighingContext,
    ): Promise<ConfirmationGate> {
      const gate = await gateFacts(scaleId, context);

      // The event is written only when the calibration is the reason the weighing was refused. The
      // other reasons are the scale's ordinary state — a settling weight, a scale that is down —
      // and a record of each of them would bury the one that needs a supervisor's attention.
      if (
        audit !== undefined &&
        gate.reasons.includes("SCALE_OUT_OF_CALIBRATION")
      ) {
        const status = await readStatus(scaleId);
        // The event is awaited: the audit service fails with 503 when it cannot write, and a block
        // must not happen without its record.
        await audit.record({
          type: "CALIBRATION_BLOCK",
          actorId: actor.actorId,
          ...(actor.sessionId === undefined
            ? {}
            : { sessionId: actor.sessionId }),
          detail: {
            scaleId,
            calibrationDueDate: statusCalibrationDueDate(status) ?? null,
            reason: "SCALE_OUT_OF_CALIBRATION",
          },
        });
      }

      return gate;
    },

    observeReading(scaleId: string, reading: ScaleReading): void {
      availability.observeReading(scaleId, reading);
    },

    observeFailure(scaleId: string): void {
      availability.observeFailure(scaleId);
    },
  };
}
