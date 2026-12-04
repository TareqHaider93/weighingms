import { randomUUID } from "node:crypto";

import {
  AppError,
  WeightClassification,
  quantityFromMilligrams,
  selectScale,
  type ScaleProfile,
} from "@weighingms/shared";

import type { AuditService } from "../audit/audit-service";
import type { SupervisorAuthorizer } from "../auth/supervisor-authorization";
import type { BatchQueueService } from "../batches/batch-queue-service";
import { recipeView, type RecipeView } from "../batches/batch-recipe";
import type { RuleConfiguration } from "../configuration/configuration-service";
import type { ContainerService } from "../containers/container-service";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type { ConfirmationGate } from "../scales/confirmation-gate";
import type { ScaleService } from "../scales/scale-service";

import type { SessionRepository } from "./session-repository";
import {
  createWeighingRecord,
  toleranceBand,
  type RecordOverride,
  type WeighingRecord,
} from "./weighing-record";
import type { WeighingRecordRepository } from "./weighing-record-repository";
import {
  evaluateConfirmationVerdict,
  evaluateOverrideVerdict,
  judgeReading,
  type ConfirmationVerdict,
  type OverrideVerdict,
} from "./weighing-session-gate";
import {
  evaluateSurplusReport,
  type SurplusReport,
} from "./weighing-session-overshoot";
import {
  applyOverride,
  confirmContainer,
  confirmLot,
  handOver,
  overrideNotPending,
  overrideReasonMissing,
  quitComponent,
  recordWeighing,
  resume,
  selectComponent,
  sessionNotFound,
  sessionOwnedByAnotherOperator,
  startSession,
  suggestedComponent,
  verifyIdentity,
  weighingRecordExists,
  type OverrideAuthorisation,
  type SessionComponent,
  type WeighingSession,
} from "./weighing-session";

/**
 * The use cases of the weighing session: opening a session, selecting a chemical, establishing the
 * preconditions of the active component, gating the confirmation and reporting the overshoot of a
 * live reading.
 *
 * The service is where the domain meets the world. It reads the recipe from the outside system,
 * asks the outside system to move the batch to WEIGHING, reads and writes the session through the
 * repository, looks the container up through the container service and asks the scale unit for the
 * scale-side facts. It holds no rules of its own: every rule about what a session may be lives in
 * the aggregate, the gate's rules live in the gate and the overshoot's rules live in the overshoot
 * module.
 */

/** The clock the timestamps are read from. */
export interface SessionClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** The operator who is acting. The route gets this from the session guard. */
export interface SessionActor {
  readonly operatorId: string;
  readonly operatorName: string;
}

/** The session as the browser receives it. */
export interface WeighingSessionView {
  readonly session: WeighingSession;
  /** The component the operator is working on, or null when there is none. */
  readonly active: SessionComponent | null;
  /** The component to suggest next, or null when nothing is left. */
  readonly suggested: SessionComponent | null;
  /**
   * The scale the rule selects for the active component, or null when there is none.
   *
   * The scale is **derived**, never stored: it is worked out from the component's target and the
   * configured threshold every time it is asked for, so a threshold changed mid-session applies on
   * the next selection of the component (FR-14).
   */
  readonly selectedScale: ScaleProfile | null;
}

/** The answer to a confirmation attempt. */
export interface ConfirmationOutcome {
  /** Whether the confirmation was accepted. */
  readonly accepted: boolean;
  /** The gate's verdict, with every condition that was missing. */
  readonly verdict: ConfirmationVerdict;
  /**
   * The weighing record that was written, when the confirmation was accepted.
   *
   * The record is written **before** this answer is sent (ADR-4), so a browser that shows the
   * component as WEIGHED is showing a record that already exists.
   */
  readonly record: WeighingRecord | null;
}

/**
 * The supervisor's badge and PIN, and the reason for the exception.
 *
 * The PIN is passed to the supervisor authoriser and to nothing else. It is never hashed, compared
 * or logged by this module.
 */
export interface OverrideRequest {
  /** The supervisor's badge id. */
  readonly badgeId: string;
  /** The supervisor's PIN, entered at the time of the action. */
  readonly pin: string;
  /** Why the weighing was accepted. Never empty and never blank. */
  readonly reason: string;
  /** The reading that is being authorised, in whole milligrams. */
  readonly netMg: number;
}

/**
 * The answer to an override attempt.
 *
 * The result is `OVERRIDDEN` when the attempt was accepted and never `ACCEPTABLE`: a weighing that
 * was out of tolerance was not acceptable, it was overridden.
 */
export interface OverrideOutcome {
  /** Whether the override was accepted. */
  readonly accepted: boolean;
  /** The result of the weighing: `OVERRIDDEN` when accepted, null otherwise. */
  readonly result: "OVERRIDDEN" | null;
  /** The authorisation, when the attempt was accepted. */
  readonly override: OverrideAuthorisation | null;
  /** The classification of the authorised reading, so the record can show it was under or over. */
  readonly classification: WeightClassification | null;
  /**
   * The weighing record that was written, when the override was accepted.
   *
   * The record is written **before** this answer is sent (ADR-4), so the component is only
   * `OVERRIDDEN` when the record is already in the store. It carries the authorisation and the
   * classification of the authorised reading (ADR-1 of bolt 026).
   */
  readonly record: WeighingRecord | null;
  /** The gate's verdict, with every condition that was missing. */
  readonly verdict: OverrideVerdict;
}

/**
 * The answer to a resume attempt.
 *
 * It carries the session as the browser receives it, plus what the resume itself did: whether the
 * session changed hands, and who held it before if it did.
 */
export interface ResumeOutcome {
  /** The session as it is after the resume. */
  readonly session: WeighingSessionView;
  /** Always true on an accepted resume. It says "this was a resume". */
  readonly resumed: boolean;
  /** Whether the session changed hands. */
  readonly handedOver: boolean;
  /** The operator who held the session before, when it changed hands. */
  readonly previousOperatorId: string | null;
  /** That operator's name, when the session changed hands. */
  readonly previousOperatorName: string | null;
}

export interface WeighingSessionService {
  /**
   * Opens a session for a batch, or returns the one that is already open.
   *
   * A batch has at most one open session. A second start for the same batch returns the open
   * session exactly as it is — the components already weighed are kept — and creates nothing.
   */
  startSession(
    batchId: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /** The session with this id, when it belongs to the actor. */
  getSession(
    sessionId: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /**
   * Makes a component the active one.
   *
   * The live measurement is reset for the new component. A component that was already weighed
   * cannot be selected, and the refusal says so.
   */
  selectComponent(
    sessionId: string,
    chemicalId: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /**
   * Verifies the identity of the active component against a scanned dyestuff barcode (FR-08).
   *
   * A scan of a different chemical is refused with its own error and changes nothing.
   */
  verifyIdentity(
    sessionId: string,
    chemicalId: string,
    code: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /**
   * Confirms the lot of the active component (FR-09).
   *
   * A component with no proposed lot cannot have one confirmed; the refusal says so.
   */
  confirmLot(
    sessionId: string,
    chemicalId: string,
    lot: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /**
   * Confirms the container of the active component (FR-10).
   *
   * The container is looked up by its id or by its tag, and the tare of the container that was
   * confirmed is the tare that applies from now on.
   */
  confirmContainer(
    sessionId: string,
    chemicalId: string,
    containerIdOrTag: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /**
   * Reports whether a confirmation would be accepted right now.
   *
   * It writes nothing, so the browser may ask as often as it likes.
   */
  getGate(sessionId: string, actor: SessionActor): Promise<ConfirmationVerdict>;
  /**
   * Attempts a confirmation (FR-24, FR-25).
   *
   * The submitted reading is the one judged. The attempt is refused with every condition that is
   * missing, named one by one. An accepted confirmation writes the immutable weighing record
   * **before** the answer is sent, and the component becomes `WEIGHED` only once the record is in
   * the store.
   */
  confirmWeighing(
    sessionId: string,
    netMg: number,
    requestedScaleId: string | null,
    actor: SessionActor,
  ): Promise<ConfirmationOutcome>;
  /**
   * Reports the overshoot of a live reading against the active component (FR-28).
   *
   * The reading is judged exactly as the confirmation gate judges it, so the surplus and the gate's
   * verdict can never disagree about the same reading. The report writes nothing: an overshoot is a
   * fact about a reading, and the operator can remove material and bring the weight back into
   * range.
   *
   * The reading may be absent, in which case the report states the session's own facts and no
   * surplus.
   */
  getOvershoot(
    sessionId: string,
    netMg: number | null,
    actor: SessionActor,
  ): Promise<SurplusReport>;
  /**
   * Abandons the current attempt on the active component (FR-27).
   *
   * The component returns to `PENDING`, the measurement and the preconditions are cleared, **no**
   * weighing record is written and an `ABANDON` audit event is. The session stays open and the
   * batch is not left.
   */
  quitComponent(
    sessionId: string,
    chemicalId: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView>;
  /**
   * Attempts a supervisor override of an out-of-tolerance weighing (FR-26).
   *
   * The submitted reading is the one judged and the one authorised. An operator's PIN is refused,
   * a blank reason is refused, and a valid supervisor PIN with a reason confirms the weighing with
   * the result `OVERRIDDEN` and leaves an `OVERRIDE` audit event.
   */
  overrideWeighing(
    sessionId: string,
    chemicalId: string,
    request: OverrideRequest,
    actor: SessionActor,
  ): Promise<OverrideOutcome>;
  /**
   * Resumes an interrupted session (FR-44).
   *
   * The component that was in progress restarts cleanly: its measurement and its preconditions are
   * cleared and it stays active, so the operator is put back on the chemical they were working on
   * (ADR-5). The components already weighed are untouched, and **no** weighing record is written.
   *
   * A different operator may resume the batch. The session then changes hands, and the change is
   * recorded: the `RESUME` audit event names the new operator and the previous one.
   */
  resumeSession(sessionId: string, actor: SessionActor): Promise<ResumeOutcome>;
}

export interface WeighingSessionDependencies {
  /** The sessions are stored here. */
  readonly sessions: SessionRepository;
  /**
   * The weighing records are stored here (bolt 023).
   *
   * It is optional so that a session wired before the record store existed still works; the API
   * always hands one in, and a confirmation without it is refused rather than silently leaving
   * no record behind.
   */
  readonly records?: WeighingRecordRepository;
  /** The outside system's read side: the recipe of a batch. */
  readonly orgatex: OrgatexPort;
  /** The outside system's write side: the batch status. */
  readonly orgatexWrite: Pick<OrgatexWritePort, "updateBatchStatus">;
  /** The queue's start check, which is where the eligibility rule lives (bolt 017). */
  readonly queue: Pick<BatchQueueService, "assertStartable">;
  /** The clock the timestamps are read from. */
  readonly clock: SessionClock;
  /** How the session ids are made. A uuid by default; a test supplies its own. */
  readonly newSessionId?: () => string;
  /** How the weighing record ids are made. A uuid by default; a test supplies its own. */
  readonly newRecordId?: () => string;
  /**
   * The container master, for the lookup and the tare (bolt 006).
   *
   * It is optional so that a session wired before the container master existed still works; the
   * API always hands one in.
   */
  readonly containers?: Pick<ContainerService, "lookup">;
  /**
   * The station's configuration, for the scale threshold and the scale profiles (bolt 005).
   *
   * It is optional for the same reason: without it the station cannot select a scale, and the
   * gate reports that the scale could not be selected.
   */
  readonly configuration?: Pick<
    { getRuleConfiguration(): Promise<RuleConfiguration> },
    "getRuleConfiguration"
  >;
  /**
   * The scale unit, for the scale-side facts of the gate (bolt 015).
   *
   * It is optional for the same reason: without it the gate has no scale-side facts to judge.
   */
  readonly scales?: Pick<
    ScaleService,
    "getConfirmationGate" | "attemptConfirmation"
  >;
  /**
   * The supervisor authoriser, for the badge and PIN check of an override (bolt 004).
   *
   * It is optional so that a session wired before the authoriser existed still works; the API
   * always hands one in. Without it an override is refused rather than pretended.
   */
  readonly supervisorAuthorizer?: Pick<
    SupervisorAuthorizer,
    "authorizeSupervisor"
  >;
  /**
   * The audit trail, for the `OVERRIDE` event of an override and the `ABANDON` event of a quit
   * (bolt 004).
   *
   * It is optional for the same reason: without it an override is refused rather than left
   * unrecorded, and a quit is refused rather than left unlogged.
   */
  readonly audit?: Pick<AuditService, "record">;
}

/** The refusal of an override attempt, with the reasons that caused it. */
export function overrideRefused(
  sessionId: string,
  chemicalId: string,
  verdict: OverrideVerdict,
): AppError {
  const onlyTheReading = verdict.reasons.length === 1;
  return new AppError(
    onlyTheReading ? "OVERRIDE_NOT_ALLOWED" : "OVERRIDE_REFUSED",
    onlyTheReading
      ? "This weight is within the tolerance, so it does not need an override"
      : "This weighing cannot be overridden yet",
    {
      status: 422,
      details: {
        sessionId,
        chemicalId,
        reasons: [...verdict.reasons],
        message: verdict.message,
        scaleId: verdict.scaleId,
        ...(verdict.netMg === null ? {} : { netMg: verdict.netMg }),
        ...(verdict.classification === null
          ? {}
          : { classification: verdict.classification }),
      },
    },
  );
}

function unknownBatch(batchId: string): AppError {
  return new AppError("BATCH_NOT_FOUND", "No batch has this id", {
    status: 404,
    details: { batchId },
  });
}

/**
 * The scale the rule selects for a component, or null when none could be selected.
 *
 * The selection is the shared kernel's, and the configuration owns the threshold and the profiles.
 * A component whose target no scale can hold is a configuration problem, so it is reported as
 * such rather than guessed around.
 */
export async function selectScaleFor(
  component: SessionComponent | null,
  configuration: RuleConfiguration | undefined,
): Promise<ScaleProfile | null> {
  if (component === null || configuration === undefined) {
    return null;
  }
  try {
    return selectScale(
      quantityFromMilligrams(component.targetMg),
      configuration.scaleSelection,
    );
  } catch {
    // A target no scale can hold, or a target that is not a quantity, leaves the component without
    // a scale. The gate then reports the missing conditions, and the configuration is the thing to
    // fix.
    return null;
  }
}

/**
 * The approaching percentage the shared kernel works in.
 *
 * The station configuration stores a percentage in **basis points** (bolt 005: 1 000 is 10 %) and
 * the shared kernel works in **whole percent** (bolt 002). The conversion is made here, at the
 * API's edge, and it is made **downwards** — basis points divided by 100 — because basis points
 * are the finer unit (ADR-4).
 *
 * A configured percentage that is not a whole number of percent (1 250 basis points is 12.5 %) is
 * **refused**, never rounded. The kernel cannot execute that rule at all — it refuses a
 * non-integer — and rounding it would mean the station quietly ran a rule the supervisor did not
 * configure, invisibly. The refusal names the value so the configuration can be fixed.
 */
export function approachingPercentFromBasisPoints(basisPoints: number): number {
  const percent = basisPoints / 100;
  if (!Number.isSafeInteger(percent)) {
    throw new AppError(
      "INVALID_APPROACHING_PERCENT",
      "The configured approaching percentage is not a whole number of percent",
      {
        status: 400,
        details: {
          approachingPercentageBasisPoints: basisPoints,
          reason:
            "the approaching percentage must be a whole number of percent, because the weighing rules work in whole percent",
        },
      },
    );
  }
  return percent;
}

/** The session as the browser receives it, with the active and the suggested component. */
function viewParts(session: WeighingSession): {
  active: SessionComponent | null;
  suggested: SessionComponent | null;
} {
  const suggested = suggestedComponent(session);
  const active =
    session.activeChemicalId === null
      ? null
      : (session.components.find(
          (component) => component.chemicalId === session.activeChemicalId,
        ) ?? null);
  return { active, suggested };
}

export function createWeighingSessionService({
  sessions,
  records,
  orgatex,
  orgatexWrite,
  queue,
  clock,
  newSessionId = randomUUID,
  newRecordId = randomUUID,
  containers,
  configuration,
  scales,
  supervisorAuthorizer,
  audit,
}: WeighingSessionDependencies): WeighingSessionService {
  /**
   * Reads the recipe of a batch and turns it into the session's components.
   *
   * The recipe is snapshotted into the session: the target and tolerance the operator weighs
   * against are the ones the recipe gave when the session opened, so a recipe edited in the
   * production system cannot change a weighing under the operator's hands.
   */
  async function componentsFor(batchId: string) {
    let recipe: RecipeView;
    try {
      // The recipe is read through the same view the batch selection uses, so the session and
      // the selection rail always describe the same recipe in the same words.
      recipe = recipeView(await orgatex.getRecipe(batchId));
    } catch (error) {
      // The adapter's own refusal is passed on unchanged: the operator has to be told whether
      // the outside system is down or whether the batch is unknown, and the adapter knows which.
      if (error instanceof AppError) {
        throw error;
      }
      throw unknownBatch(batchId);
    }
    return recipe.components.map((component) => ({
      chemicalId: component.chemicalId,
      name: component.name,
      kind: component.kind,
      sequence: component.sequence,
      targetMg: component.targetMg,
      toleranceMg: component.toleranceMg,
      proposedLot: component.proposedLot,
    }));
  }

  /**
   * Opens a session for a batch.
   *
   * The order is deliberate. The open session is looked for first, so a second start for the same
   * batch never reaches the eligibility check or the outside system — the operator gets the
   * session that is already running, not a refusal because the batch has moved on to WEIGHING.
   * Then the batch's eligibility is checked, so a batch that may not be started is refused with
   * its own reason. Only then is the recipe read and the session written.
   */
  async function start(
    batchId: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView> {
    const trimmedBatchId = batchId.trim();
    if (trimmedBatchId === "") {
      throw new AppError(
        "INVALID_SESSION_REQUEST",
        "The request is not valid",
        { status: 400, details: { reason: "the batch id is required" } },
      );
    }

    const open = await sessions.findOpenByBatchId(trimmedBatchId);
    if (open !== null) {
      if (open.operatorId !== actor.operatorId) {
        throw sessionOwnedByAnotherOperator(
          trimmedBatchId,
          open.operatorId,
          open.operatorName,
        );
      }
      // The session that is already open is returned as it is. The components already weighed
      // stay weighed, and nothing is written.
      return await viewOf(open);
    }

    // The queue owns the eligibility rule, so the session and the queue always give the same
    // answer about whether a batch may be started.
    await queue.assertStartable(trimmedBatchId);

    const components = await componentsFor(trimmedBatchId);
    const session = startSession({
      sessionId: newSessionId(),
      batchId: trimmedBatchId,
      owner: { operatorId: actor.operatorId, operatorName: actor.operatorName },
      startedAt: new Date(clock.now()).toISOString(),
      components,
    });

    // The session is saved before the outside system is told. The batch is the operator's work
    // and the station's own record; the outside system's status is a request that can be retried.
    // The other order would strand a batch the operator is already working on.
    await sessions.save(session);

    // The batch's status is requested as WEIGHING. A failure here does not undo the session: the
    // operator's work is not thrown away, and the failure is reported so it can be seen.
    await orgatexWrite.updateBatchStatus(trimmedBatchId, "WEIGHING");

    return await viewOf(session);
  }

  /**
   * Reads a session the actor owns.
   *
   * A session that belongs to somebody else is not found: the operator has no business reading
   * another operator's session, and its existence is not theirs to learn.
   */
  async function read(
    sessionId: string,
    actor: SessionActor,
  ): Promise<WeighingSessionView> {
    const session = await sessions.findById(sessionId);
    if (session === null || session.operatorId !== actor.operatorId) {
      throw sessionNotFound(sessionId);
    }
    return await viewOf(session);
  }

  /**
   * The session as the browser receives it.
   *
   * The selected scale is worked out here, from the configuration, rather than being stored on the
   * component. That is what makes a threshold changed mid-session apply on the next selection of
   * the component (FR-14).
   */
  async function viewOf(
    session: WeighingSession,
  ): Promise<WeighingSessionView> {
    const { active, suggested } = viewParts(session);
    const selectedScale = await selectScaleFor(
      active,
      await readConfiguration(),
    );
    return { session, active, suggested, selectedScale };
  }

  /**
   * The station's configuration, or nothing when it cannot be read.
   *
   * A configuration that cannot be read leaves the station without a scale to select. The gate then
   * reports the missing conditions rather than guessing a scale, and the operator is told the
   * station is not configured.
   */
  async function readConfiguration(): Promise<RuleConfiguration | undefined> {
    if (configuration === undefined) {
      return undefined;
    }
    try {
      return await configuration.getRuleConfiguration();
    } catch {
      return undefined;
    }
  }

  /**
   * The scale-side facts of the gate.
   *
   * The scale unit owns the stability, the availability and the calibration rules, so the station
   * asks it rather than reading the device itself. A scale unit that cannot answer leaves the
   * gate without those facts, and the gate then reports what it does know.
   */
  async function readScaleGate(
    scale: ScaleProfile | null,
  ): Promise<ConfirmationGate | null> {
    if (scales === undefined || scale === null) {
      return null;
    }
    try {
      return await scales.getConfirmationGate(scale.id);
    } catch {
      return null;
    }
  }

  /**
   * Judges a confirmation attempt.
   *
   * The submitted reading is the one judged, and the scale-side facts come from the scale unit.
   */
  async function judge(
    session: WeighingSession,
    netMg: number | null,
    requestedScaleId: string | null,
  ): Promise<ConfirmationVerdict> {
    const { active } = viewParts(session);
    const scale = await selectScaleFor(active, await readConfiguration());
    return evaluateConfirmationVerdict({
      component: active,
      scale,
      requestedScaleId,
      netMg,
      scaleGate: await readScaleGate(scale),
    });
  }

  /**
   * The approaching percentage the shared kernel works in.
   *
   * The configuration is read once and converted once. A configuration that cannot be read leaves
   * the station without a hint threshold, and the neutral value of zero is used: the hints then
   * never appear, and the classification and the surplus — the things the report is about — are
   * unaffected by the threshold in any case.
   */
  async function readApproachingPercent(): Promise<number> {
    const configuration = await readConfiguration();
    if (configuration === undefined) {
      return 0;
    }
    return approachingPercentFromBasisPoints(
      configuration.approachingPercentageBasisPoints,
    );
  }

  /**
   * Reports the overshoot of a live reading against the active component (FR-28).
   *
   * The reading is judged by the shared judgement, so the surplus and the confirmation gate agree
   * about every reading. Nothing is written: an overshoot is a fact about a reading, and the
   * operator can bring the weight back into range.
   */
  async function overshoot(
    session: WeighingSession,
    netMg: number | null,
  ): Promise<SurplusReport> {
    const { active } = viewParts(session);
    const scale = await selectScaleFor(active, await readConfiguration());
    const result = judgeReading(
      active,
      scale,
      netMg,
      await readApproachingPercent(),
    );
    return evaluateSurplusReport({
      component: active,
      scale,
      netMg,
      result,
    });
  }

  /**
   * Changes the session and saves it.
   *
   * The save happens before the answer is sent, so a reload finds the confirmed lot and the
   * confirmed container (FR-44's foundation).
   */
  async function apply(
    session: WeighingSession,
    change: (current: WeighingSession) => WeighingSession,
  ): Promise<WeighingSessionView> {
    const changed = change(session);
    await sessions.save(changed);
    return viewOf(changed);
  }

  /**
   * Writes the immutable weighing record for an accepted confirmation (FR-25).
   *
   * The record is a **snapshot**: it carries the target, the band, the scale, the lot and the
   * container as they are now, not as the recipe will say later. The band is the target and the
   * tolerance as two absolute edges, so a reader never has to compute anything to know what was
   * acceptable at the time.
   *
   * A component that already has a record is refused here: a second confirmation creates no
   * second record.
   *
   * The record carries the supervisor's authorisation when the weighing was accepted on a
   * judgement (FR-26). The authorisation is **not** a fourth classification: the record's `result`
   * stays the measurement of where the weight fell, and the authorisation says how the weighing was
   * accepted (ADR-1 and ADR-2 of bolt 026).
   */
  async function writeRecord(
    session: WeighingSession,
    component: SessionComponent,
    scale: ScaleProfile | null,
    netMg: number,
    verdict: { readonly classification: WeightClassification | null },
    actor: SessionActor,
    override: RecordOverride | null = null,
  ): Promise<WeighingRecord> {
    if (records === undefined) {
      // Without a record store there is nowhere to put the weighing, and a confirmation that
      // leaves no record is exactly what the story forbids.
      throw new AppError(
        "WEIGHING_RECORD_STORE_UNAVAILABLE",
        "The weighing record cannot be stored",
        { status: 503 },
      );
    }

    const existing = await records.findBySessionAndChemicalId(
      session.sessionId,
      component.chemicalId,
    );
    if (existing !== null) {
      throw weighingRecordExists(
        session.sessionId,
        component.chemicalId,
        existing.recordId,
      );
    }

    const band = toleranceBand(component.targetMg, component.toleranceMg);
    const container = component.preconditions.container;
    const lot = component.preconditions.lot.lot ?? "";
    const recipe = await readRecipe(session.batchId);

    const record = createWeighingRecord(newRecordId(), {
      sessionId: session.sessionId,
      batchId: session.batchId,
      recipeId: recipe.recipeId,
      recipeName: recipe.recipeName,
      chemicalId: component.chemicalId,
      chemicalName: component.name,
      targetMg: component.targetMg,
      actualMg: netMg,
      toleranceMinMg: band.minMg,
      toleranceMaxMg: band.maxMg,
      scaleId: scale?.id ?? "",
      scaleName: scale?.name ?? "",
      result: verdict.classification ?? WeightClassification.ACCEPTABLE,
      lot,
      containerId: container.containerId ?? "",
      containerTag: container.tag ?? "",
      tareMg: container.tareMg ?? 0,
      operatorId: actor.operatorId,
      operatorName: actor.operatorName,
      confirmedAt: new Date(clock.now()).toISOString(),
      override,
    });

    try {
      await records.append(record);
    } catch (cause) {
      // The database is unavailable. The confirmation is refused and nothing looks successful:
      // the record was not written, and the session is never touched, so the component stays
      // ACTIVE and the browser is never told the weighing succeeded.
      throw new AppError(
        "WEIGHING_RECORD_WRITE_FAILED",
        "The weighing could not be recorded",
        { status: 503, cause },
      );
    }

    return record;
  }

  /**
   * The recipe the session was opened against, for the record's own identity.
   *
   * The session holds the recipe's values but not its name, so the name is read from the outside
   * system. A recipe that cannot be read does not stop the weighing: the record names the batch
   * instead, which is what the batch is known by everywhere else.
   */
  async function readRecipe(
    batchId: string,
  ): Promise<{ recipeId: string; recipeName: string }> {
    try {
      const recipe = await orgatex.getRecipe(batchId);
      return {
        recipeId: recipe.batchId,
        recipeName: recipe.shade.trim() === "" ? recipe.batchId : recipe.shade,
      };
    } catch {
      return { recipeId: batchId, recipeName: batchId };
    }
  }

  /**
   * Writes the `ABANDON` audit event of a quit (FR-27).
   *
   * The event names the batch and the component, so the trail can be read without joining it to
   * the session. It is awaited: an abandon must not happen without its record.
   */
  async function recordAbandon(
    session: WeighingSession,
    changed: WeighingSession,
    chemicalId: string,
    actor: SessionActor,
  ): Promise<void> {
    if (audit === undefined) {
      return;
    }
    const component = changed.components.find(
      (entry) => entry.chemicalId === chemicalId,
    );
    await audit.record({
      type: "ABANDON",
      actorId: actor.operatorId,
      sessionId: session.sessionId,
      detail: {
        batchId: session.batchId,
        chemicalId,
        chemicalName: component?.name ?? "",
        reason: "the operator quit the component",
      },
    });
  }

  return {
    startSession: start,
    getSession: read,

    async selectComponent(sessionId, chemicalId, actor) {
      const session = await read(sessionId, actor);
      const changed = selectComponent(session.session, chemicalId);
      if (changed !== session.session) {
        await sessions.save(changed);
      }
      return viewOf(changed);
    },

    async verifyIdentity(sessionId, chemicalId, code, actor) {
      const session = await read(sessionId, actor);
      return apply(session.session, (current) =>
        verifyIdentity(current, chemicalId, code),
      );
    },

    async confirmLot(sessionId, chemicalId, lot, actor) {
      const session = await read(sessionId, actor);
      return apply(session.session, (current) =>
        confirmLot(current, chemicalId, lot),
      );
    },

    async confirmContainer(sessionId, chemicalId, containerIdOrTag, actor) {
      const session = await read(sessionId, actor);
      if (containers === undefined) {
        throw new AppError(
          "CONTAINER_MASTER_UNAVAILABLE",
          "The container master is not available",
          { status: 503 },
        );
      }
      // The container service owns the lookup by id and by tag, the out-of-service refusal and the
      // tare. Its refusal is passed on unchanged, so the operator is told whether the tag is
      // unknown or the container is out of service.
      const container = await containers.lookup(containerIdOrTag);
      return apply(session.session, (current) =>
        confirmContainer(current, chemicalId, {
          containerId: container.containerId,
          tag: container.tag,
          type: container.type,
          tareMg: container.tareMg,
        }),
      );
    },

    async getGate(sessionId, actor) {
      const session = await read(sessionId, actor);
      return judge(session.session, null, null);
    },

    async getOvershoot(sessionId, netMg, actor) {
      const session = await read(sessionId, actor);
      return overshoot(session.session, netMg);
    },

    async confirmWeighing(sessionId, netMg, requestedScaleId, actor) {
      const session = await read(sessionId, actor);
      const { active } = viewParts(session.session);
      if (active === null) {
        // There is no component to confirm, so there is nothing to weigh.
        throw new AppError(
          "COMPONENT_NOT_ACTIVE",
          "This component is not the one being weighed",
          {
            status: 409,
            details: { sessionId, activeChemicalId: null },
          },
        );
      }

      const scale = await selectScaleFor(active, await readConfiguration());
      // The scale unit is asked for its verdict with the attempt, so a block on an uncalibrated
      // scale leaves its audit event (the scale unit's own rule, bolt 015).
      let scaleGate: ConfirmationGate | null = null;
      if (scales !== undefined && scale !== null) {
        try {
          scaleGate = await scales.attemptConfirmation(scale.id, {
            actorId: actor.operatorId,
            sessionId,
          });
        } catch {
          scaleGate = null;
        }
      }

      const verdict = evaluateConfirmationVerdict({
        component: active,
        scale,
        requestedScaleId,
        netMg,
        scaleGate,
      });

      if (!verdict.canConfirm) {
        throw confirmationRefused(sessionId, active.chemicalId, verdict);
      }

      // The record is written before the session is told (ADR-4). The component becomes WEIGHED
      // only once the record is in the store, so a browser that reads the session can never see a
      // weighed component without a record behind it.
      const record = await writeRecord(
        session.session,
        active,
        scale,
        netMg,
        verdict,
        actor,
      );

      const changed = recordWeighing(
        session.session,
        active.chemicalId,
        record.recordId,
      );
      await sessions.save(changed);

      return { accepted: true, verdict, record };
    },

    async quitComponent(sessionId, chemicalId, actor) {
      const session = await read(sessionId, actor);
      const changed = quitComponent(session.session, chemicalId);

      // The abandon is logged before the session is saved, and it is awaited: the audit service
      // fails with 503 when it cannot write, and an abandon must not happen without its record.
      // No weighing record is written — a quit is not a weighing.
      await recordAbandon(session.session, changed, chemicalId, actor);

      await sessions.save(changed);
      return viewOf(changed);
    },

    async overrideWeighing(sessionId, chemicalId, request, actor) {
      const session = await read(sessionId, actor);
      const { active } = viewParts(session.session);
      if (active === null) {
        // There is no component to override, so there is nothing to weigh.
        throw new AppError(
          "COMPONENT_NOT_ACTIVE",
          "This component is not the one being weighed",
          {
            status: 409,
            details: { sessionId, activeChemicalId: null },
          },
        );
      }

      // The gate is judged before the PIN is checked, so the caller learns whether the weighing
      // even needs an override before they are asked for a PIN.
      const scale = await selectScaleFor(active, await readConfiguration());
      const verdict = evaluateOverrideVerdict({
        component: active,
        scale,
        requestedScaleId: null,
        netMg: request.netMg,
        scaleGate: await readScaleGate(scale),
      });

      if (!verdict.canOverride) {
        throw overrideRefused(sessionId, chemicalId, verdict);
      }

      // The reason is checked before the PIN is checked: an empty reason is the operator's own
      // mistake and is worth saying so about without asking a supervisor for their PIN.
      if (request.reason.trim() === "") {
        throw overrideReasonMissing(chemicalId);
      }

      if (supervisorAuthorizer === undefined || audit === undefined) {
        // The station has no way to authorise or to record the exception, so the exception is
        // refused. It is never accepted quietly.
        throw new AppError(
          "SUPERVISOR_AUTHORIZATION_UNAVAILABLE",
          "A supervisor override is not available at this station",
          { status: 503 },
        );
      }

      // The supervisor's own refusal is passed on unchanged: the operator is told that the badge
      // and PIN are not valid and nothing more.
      const authorization = await supervisorAuthorizer.authorizeSupervisor(
        request.badgeId,
        request.pin,
      );

      const authorisation: OverrideAuthorisation = {
        supervisorId: authorization.supervisorId,
        supervisorName: authorization.name,
        reason: request.reason.trim(),
        authorizedAt: authorization.authorizedAt.toISOString(),
        netMg: request.netMg,
      };

      // A component that is already finished cannot be overridden a second time. The rule is
      // checked **before** the record is written, so a refused attempt leaves no record behind:
      // the record would say that a second supervisor accepted a weight that was already accepted.
      if (active.state === "WEIGHED" || active.state === "OVERRIDDEN") {
        throw overrideNotPending(chemicalId, active.state);
      }

      // The record is written **before** the session is told, in ADR-4's order. The component
      // becomes `OVERRIDDEN` with the record's id only once the record is in the store, so a
      // component that is finished always has a record behind it — which is what the completion
      // (bolt 026) depends on and what the summary reads.
      //
      // The record's `result` is the **classification of the authorised reading**, so the record
      // says the material was short or long, and its `override` says that a supervisor accepted it
      // (ADR-1 of bolt 026). The result is never `ACCEPTABLE`: an out-of-tolerance weighing was not
      // acceptable, it was overridden.
      const record = await writeRecord(
        session.session,
        active,
        scale,
        request.netMg,
        verdict,
        actor,
        {
          supervisorId: authorisation.supervisorId,
          supervisorName: authorisation.supervisorName,
          reason: authorisation.reason,
          authorizedAt: authorisation.authorizedAt,
        },
      );

      const changed = applyOverride(session.session, chemicalId, authorisation);
      const withRecord: WeighingSession = {
        ...changed,
        components: changed.components.map((component) =>
          component.chemicalId === chemicalId
            ? { ...component, recordId: record.recordId }
            : component,
        ),
      };
      await sessions.save(withRecord);

      // The audit event is written before the answer is sent: an override that happened but was
      // not recorded is the worst outcome there is. The supervisor is the actor, because the
      // supervisor is the one who authorised the exception.
      await audit.record({
        type: "OVERRIDE",
        actorId: authorisation.supervisorId,
        sessionId,
        detail: {
          chemicalId,
          netMg: authorisation.netMg,
          reason: authorisation.reason,
          authorizedAt: authorisation.authorizedAt,
          supervisorName: authorisation.supervisorName,
        },
      });

      return {
        accepted: true,
        result: "OVERRIDDEN",
        override: authorisation,
        classification: verdict.classification,
        record,
        verdict,
      };
    },

    async resumeSession(sessionId, actor): Promise<ResumeOutcome> {
      const session = await sessions.findById(sessionId);
      if (session === null || session.status !== "ACTIVE") {
        // A session that is not there, and a session that is closed work, are the same answer: the
        // operator's business is not disclosed, and a completed batch cannot be resumed.
        throw sessionNotFound(sessionId);
      }

      // The handover comes first, because the resumed session is saved with the new owner. The
      // session's components are untouched by it: a change of operator is not a change of what has
      // been weighed.
      const handedOver = session.operatorId !== actor.operatorId;
      const previousOperatorId = handedOver ? session.operatorId : null;
      const previousOperatorName = handedOver ? session.operatorName : null;

      // The resume itself. The interrupted attempt ends with the browser (ADR-5): the measurement
      // and the preconditions are cleared and the component stays active. No weighing record is
      // written — a resume is not a weighing.
      const resumed = resume(session);
      const changed = handedOver
        ? handOver(resumed, {
            operatorId: actor.operatorId,
            operatorName: actor.operatorName,
          })
        : resumed;

      if (audit === undefined) {
        // A handover that could not be recorded is refused rather than performed. The whole point
        // of the resume is that the change of hands is visible afterwards.
        throw new AppError(
          "AUDIT_UNAVAILABLE",
          "The audit trail is not available",
          { status: 503 },
        );
      }

      const component = changed.components.find(
        (entry) => entry.chemicalId === changed.activeChemicalId,
      );

      // The audit event is written before the session is saved, and it is awaited: an audit service
      // that fails with 503 must fail the resume, because a handover that happened but was not
      // recorded is the worst outcome there is.
      await audit.record({
        type: "RESUME",
        actorId: actor.operatorId,
        sessionId: changed.sessionId,
        detail: {
          batchId: changed.batchId,
          chemicalId: changed.activeChemicalId ?? "",
          chemicalName: component?.name ?? "",
          ...(previousOperatorId === null
            ? {}
            : {
                previousOperatorId,
                previousOperatorName: previousOperatorName ?? "",
              }),
        },
      });

      await sessions.save(changed);

      return {
        session: await viewOf(changed),
        resumed: true,
        handedOver,
        previousOperatorId,
        previousOperatorName,
      };
    },
  };
}

/**
 * The refusal of a confirmation attempt.
 *
 * The reason list names every condition that was missing. When the reading itself is the only
 * problem, the code is `WEIGHT_OUT_OF_TOLERANCE`, because that is the code the requirement asks
 * for; when other conditions are missing too, the code is `CONFIRMATION_REFUSED` and the reasons
 * — including `WEIGHT_OUT_OF_TOLERANCE` — are in the details.
 */
export function confirmationRefused(
  sessionId: string,
  chemicalId: string,
  verdict: ConfirmationVerdict,
): AppError {
  const onlyTheReading =
    verdict.reasons.length === 1 &&
    verdict.reasons[0] === "WEIGHT_OUT_OF_TOLERANCE";
  return new AppError(
    onlyTheReading ? "WEIGHT_OUT_OF_TOLERANCE" : "CONFIRMATION_REFUSED",
    onlyTheReading
      ? "The weight is not within the tolerance for this component"
      : "This weighing cannot be confirmed yet",
    {
      status: 422,
      details: {
        sessionId,
        chemicalId,
        reasons: [...verdict.reasons],
        message: verdict.message,
        scaleId: verdict.scaleId,
        ...(verdict.netMg === null ? {} : { netMg: verdict.netMg }),
        ...(verdict.classification === null
          ? {}
          : { classification: verdict.classification }),
      },
    },
  );
}
