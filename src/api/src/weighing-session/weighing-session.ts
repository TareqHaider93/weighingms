import { AppError } from "@weighingms/shared";

/**
 * The weighing session: one batch's weighing, owned by one operator.
 *
 * This is the aggregate root of the station's core domain. It owns the rules that have to hold
 * together — at most one component is active, a component that was weighed is never activated
 * again, and the live measurement belongs to the active component and is reset when the operator
 * switches. Those rules live here and nowhere else, so no route or service can break them.
 *
 * The aggregate knows nothing about HTTP, about MongoDB and about the outside system. It is
 * built and changed through the operations below; a caller that hand-builds a session has left
 * the domain.
 */

/** The four states a component of a recipe can be in (FR-06). */
export const COMPONENT_STATES = [
  "PENDING",
  "ACTIVE",
  "WEIGHED",
  "OVERRIDDEN",
] as const;

export type ComponentState = (typeof COMPONENT_STATES)[number];

/** Whether a component state is one the station knows. */
export function isComponentState(value: unknown): value is ComponentState {
  return (COMPONENT_STATES as readonly unknown[]).includes(value);
}

/** The two states a session can be in. `COMPLETED` is the state a finished batch's session is in. */
export const SESSION_STATUSES = ["ACTIVE", "COMPLETED"] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

export function isSessionStatus(value: unknown): value is SessionStatus {
  return (SESSION_STATUSES as readonly unknown[]).includes(value);
}

/**
 * The live measurement state of the active component.
 *
 * The contents are deliberately opaque to this module: the reading itself and whether it is
 * running belong to the scale unit. What this module guarantees is that the state belongs to one
 * component at a time and is cleared when the operator switches to another.
 */
export interface LiveMeasurement {
  /** The component the measurement belongs to. */
  readonly chemicalId: string;
  /** Whether a reading was in progress when the state was last touched. */
  readonly isRunning: boolean;
  /** The moment the measurement was last touched, as an ISO timestamp. */
  readonly updatedAt: string;
}

/** Whether the dyestuff's identity has been established for the current attempt (FR-08). */
export const IDENTITY_STATES = ["UNVERIFIED", "VERIFIED"] as const;

export type IdentityState = (typeof IDENTITY_STATES)[number];

export function isIdentityState(value: unknown): value is IdentityState {
  return (IDENTITY_STATES as readonly unknown[]).includes(value);
}

/** The identity of a component, and the chemical whose barcode was scanned for it. */
export interface Identity {
  readonly state: IdentityState;
  /** The chemical whose barcode established the identity. Null while it is unverified. */
  readonly verifiedChemicalId: string | null;
}

/** Whether the lot has been confirmed by the operator (FR-09). */
export const LOT_STATES = ["UNCONFIRMED", "CONFIRMED"] as const;

export type LotState = (typeof LOT_STATES)[number];

export function isLotState(value: unknown): value is LotState {
  return (LOT_STATES as readonly unknown[]).includes(value);
}

/** The lot of a component, and the lot the operator confirmed for it. */
export interface Lot {
  readonly state: LotState;
  /** The confirmed lot. Null while the lot is unconfirmed. */
  readonly lot: string | null;
}

/** Whether a container has been confirmed for the component (FR-10). */
export const CONTAINER_STATES = ["UNCONFIRMED", "CONFIRMED"] as const;

export type ContainerState = (typeof CONTAINER_STATES)[number];

export function isContainerState(value: unknown): value is ContainerState {
  return (CONTAINER_STATES as readonly unknown[]).includes(value);
}

/** The container in use for a component, and the tare that applies to its readings. */
export interface ConfirmedContainer {
  readonly state: ContainerState;
  /** The container's own id. Null while no container is confirmed. */
  readonly containerId: string | null;
  /** The tag the container carries, as a scanner reads it. Null while no container is confirmed. */
  readonly tag: string | null;
  /** The kind of container, for the operator's display. Null while no container is confirmed. */
  readonly type: string | null;
  /** The tare of the confirmed container, in whole milligrams. Null while no container is confirmed. */
  readonly tareMg: number | null;
}

/**
 * The three preconditions of a weighing: the identity, the lot and the container.
 *
 * They are independent of one another. Meeting one never implies another, and the confirmation
 * gate asks about all three separately so that it can name the one that is missing.
 */
export interface Preconditions {
  readonly identity: Identity;
  readonly lot: Lot;
  readonly container: ConfirmedContainer;
}

/** The preconditions a component starts with: nothing has been established yet. */
export function unmetPreconditions(): Preconditions {
  return {
    identity: { state: "UNVERIFIED", verifiedChemicalId: null },
    lot: { state: "UNCONFIRMED", lot: null },
    container: {
      state: "UNCONFIRMED",
      containerId: null,
      tag: null,
      type: null,
      tareMg: null,
    },
  };
}

/**
 * A supervisor's authorisation of an out-of-tolerance weighing.
 *
 * It is the fact that a weighing was accepted on a judgement rather than on its weight: who said
 * so, why, when and about which weight. All four travel together, because an authorisation without
 * a supervisor, without a reason or without a reading would say nothing.
 *
 * It belongs to the attempt, exactly as the preconditions do (ADR-3): it is about one weight of one
 * chemical, and it is reset when the operator switches away from that component.
 */
export interface OverrideAuthorisation {
  /** The supervisor who authorised the weighing. */
  readonly supervisorId: string;
  /** The supervisor's name, so the record can say who authorised it. */
  readonly supervisorName: string;
  /** Why the weighing was accepted. Never empty and never blank. */
  readonly reason: string;
  /** When the supervisor authorised it, as an ISO timestamp. */
  readonly authorizedAt: string;
  /** The reading that was authorised, in whole milligrams. */
  readonly netMg: number;
}

/**
 * The reasons an override attempt can be refused.
 *
 * `OVERRIDE_NOT_ALLOWED` is the interesting one: a weighing that is **within** the tolerance does
 * not need an override, and an override on such a record would say something false.
 */
export const OVERRIDE_REFUSAL_REASONS = [
  "OVERRIDE_NOT_ALLOWED",
  "SUPERVISOR_NOT_AUTHORIZED",
  "OVERRIDE_REASON_MISSING",
  "OVERRIDE_NOT_PENDING",
] as const;

export type OverrideRefusalReason = (typeof OVERRIDE_REFUSAL_REASONS)[number];

/** One component of the recipe, as the session holds it. */
export interface SessionComponent {
  /** The chemical's own id, as the outside system names it. */
  readonly chemicalId: string;
  /** The chemical's name. */
  readonly name: string;
  /** Whether the chemical is a dye or an auxiliary. */
  readonly kind: string;
  /** Where the component sits in the recipe, from 1. */
  readonly sequence: number;
  /** The quantity to weigh, in whole milligrams. */
  readonly targetMg: number;
  /** The permitted deviation, in whole milligrams. */
  readonly toleranceMg: number;
  /** The lot the recipe proposes for this chemical. */
  readonly proposedLot: string;
  /** Where the component is in its life. */
  readonly state: ComponentState;
  /**
   * What has been established for the current attempt at this component.
   *
   * The preconditions belong to the attempt, not to the component (ADR-3): they are reset when the
   * operator switches away, exactly as the live measurement is.
   */
  readonly preconditions: Preconditions;
  /**
   * The id of the weighing record written for this component, or null while it has none.
   *
   * The id is set **only** when the record has been persisted (ADR-4). A component can therefore
   * never claim to have a record it does not have, and a component that is `WEIGHED` always has
   * one.
   */
  readonly recordId: string | null;
  /**
   * The supervisor's authorisation of this component's weighing, or null when there is none.
   *
   * It lives inside the component document because an override has no life outside its component.
   */
  readonly override: OverrideAuthorisation | null;
}

/** The session as it is stored and as the browser receives it. */
export interface WeighingSession {
  readonly sessionId: string;
  readonly batchId: string;
  /** The operator who owns the session. */
  readonly operatorId: string;
  /** The operator's name, so the owner can be shown without a second read. */
  readonly operatorName: string;
  /** When the session was opened, as an ISO timestamp. */
  readonly startedAt: string;
  readonly status: SessionStatus;
  /**
   * When the batch was completed, as an ISO timestamp. Null while it has not been completed.
   *
   * It is written together with the status, so there is no state in which the station says
   * "completed" without saying when.
   */
  readonly completedAt: string | null;
  /** The components of the recipe, in recipe order. */
  readonly components: readonly SessionComponent[];
  /** The component the operator is working on, or null when there is none. */
  readonly activeChemicalId: string | null;
  /** The live measurement, or null when there is none. */
  readonly measurement: LiveMeasurement | null;
}

/** The recipe as the session is built from it. */
export interface SessionComponentInput {
  readonly chemicalId: string;
  readonly name: string;
  readonly kind: string;
  readonly sequence: number;
  readonly targetMg: number;
  readonly toleranceMg: number;
  readonly proposedLot: string;
}

/** The identity of the operator who opens the session. */
export interface SessionOwner {
  readonly operatorId: string;
  readonly operatorName: string;
}

/**
 * The refusal of a start for a batch whose open session belongs to somebody else.
 *
 * The owner is in the details because the operator has to know who to look for. That is the one
 * place another operator's name is shown.
 */
export function sessionOwnedByAnotherOperator(
  batchId: string,
  ownerId: string,
  ownerName: string,
): AppError {
  return new AppError(
    "SESSION_OWNED_BY_ANOTHER_OPERATOR",
    "This batch is already being weighed by another operator",
    {
      status: 409,
      details: { batchId, operatorId: ownerId, operatorName: ownerName },
    },
  );
}

/** A component that is not in the session's recipe. */
export function componentNotFound(
  sessionId: string,
  chemicalId: string,
): AppError {
  return new AppError(
    "COMPONENT_NOT_FOUND",
    "This component is not part of the recipe",
    { status: 404, details: { sessionId, chemicalId } },
  );
}

/**
 * A component that may not be selected.
 *
 * A component that was weighed is finished: selecting it changes nothing, so the refusal carries
 * the state that says why.
 */
export function componentNotSelectable(
  sessionId: string,
  chemicalId: string,
  state: ComponentState,
): AppError {
  return new AppError(
    "COMPONENT_NOT_SELECTABLE",
    "This component cannot be selected",
    { status: 409, details: { sessionId, chemicalId, state } },
  );
}

/** A session that is not there, or is not the caller's. */
export function sessionNotFound(sessionId: string): AppError {
  return new AppError("SESSION_NOT_FOUND", "No weighing session has this id", {
    status: 404,
    details: { sessionId },
  });
}

/** A start with no operator to own the session. */
export function sessionOwnerMissing(): AppError {
  return new AppError(
    "SESSION_OWNER_MISSING",
    "A weighing session needs a signed-in operator",
    { status: 401 },
  );
}

/** A recipe with no components: nothing to weigh, so the session would be a lie. */
export function sessionRecipeEmpty(batchId: string): AppError {
  return new AppError("SESSION_RECIPE_EMPTY", "The recipe has no components", {
    status: 502,
    details: { batchId, reason: "the recipe has no components" },
  });
}

/**
 * A scan of a chemical that is not the active component's (FR-08).
 *
 * The refusal names both chemicals: the one the recipe asked for and the one that was scanned, so
 * the operator can see which label was in the reader.
 */
export function identityMismatch(
  sessionId: string,
  expectedChemicalId: string,
  scannedCode: string,
): AppError {
  return new AppError(
    "IDENTITY_MISMATCH",
    "This is not the dyestuff for the active component",
    {
      status: 422,
      details: { sessionId, expectedChemicalId, scannedCode },
    },
  );
}

/**
 * A component that is not the one the operator is working on.
 *
 * The identity, the lot and the container all belong to the active component, so a request for
 * another one has nothing to act on.
 */
export function componentNotActive(
  sessionId: string,
  chemicalId: string,
  activeChemicalId: string | null,
): AppError {
  return new AppError(
    "COMPONENT_NOT_ACTIVE",
    "This component is not the one being weighed",
    { status: 409, details: { sessionId, chemicalId, activeChemicalId } },
  );
}

/**
 * A dyestuff with no lot to confirm (FR-09's edge case).
 *
 * The message says so in words the operator can act on: the lot has to be obtained before this
 * component can be weighed.
 */
export function lotUnavailable(
  sessionId: string,
  chemicalId: string,
): AppError {
  return new AppError(
    "LOT_UNAVAILABLE",
    "No lot is available for this dyestuff",
    {
      status: 409,
      details: {
        sessionId,
        chemicalId,
        reason: "no lot is available for this dyestuff",
      },
    },
  );
}

/**
 * An override attempt with no reason.
 *
 * A reason of whitespace is no reason at all: the reason is the accountability, and an empty one
 * defeats the purpose of the whole flow.
 */
export function overrideReasonMissing(chemicalId: string): AppError {
  return new AppError("OVERRIDE_REASON_MISSING", "An override needs a reason", {
    status: 400,
    details: { chemicalId },
  });
}

/**
 * An override of a component that is already finished.
 *
 * A component that was weighed or overridden cannot be overridden a second time: the record would
 * carry two contradictory decisions about one weight.
 */
export function overrideNotPending(
  chemicalId: string,
  state: ComponentState,
): AppError {
  return new AppError(
    "OVERRIDE_NOT_PENDING",
    "This component is already finished and cannot be overridden",
    { status: 409, details: { chemicalId, state } },
  );
}

/**
 * Builds a new session from a recipe.
 *
 * Every component starts `PENDING`: nothing is active until the operator picks one, and the
 * suggestion is the first of them in recipe order.
 */
export function startSession(input: {
  sessionId: string;
  batchId: string;
  owner: SessionOwner;
  startedAt: string;
  components: readonly SessionComponentInput[];
}): WeighingSession {
  if (input.owner.operatorId.trim() === "") {
    throw sessionOwnerMissing();
  }
  if (input.components.length === 0) {
    throw sessionRecipeEmpty(input.batchId);
  }

  const components: SessionComponent[] = input.components.map((component) => ({
    ...component,
    state: "PENDING",
    preconditions: unmetPreconditions(),
    recordId: null,
    override: null,
  }));

  return {
    sessionId: input.sessionId,
    batchId: input.batchId,
    operatorId: input.owner.operatorId,
    operatorName: input.owner.operatorName,
    startedAt: input.startedAt,
    status: "ACTIVE",
    completedAt: null,
    components,
    activeChemicalId: null,
    measurement: null,
  };
}

/**
 * The component to suggest: the first pending one in recipe order.
 *
 * The suggestion is a hint, never a restriction (D-5). It is computed from the states every time
 * it is asked for, so it cannot go stale.
 */
export function suggestedComponent(
  session: WeighingSession,
): SessionComponent | null {
  const pending = session.components
    .filter((component) => component.state === "PENDING")
    .sort((left, right) => left.sequence - right.sequence);
  return pending[0] ?? null;
}

/**
 * Makes a component the active one.
 *
 * The previous active component goes back to `PENDING` — it was not weighed, so nothing about it
 * was lost — and the live measurement is cleared, because a reading taken for one chemical means
 * nothing for another.
 *
 * The previous active component's preconditions are cleared as well (ADR-3). The identity, the lot
 * and the container are evidence about one attempt at one bag of material; they do not outlive the
 * attempt, and they say nothing about the component the operator moves to. So does an override: a
 * supervisor's authorisation is about one weight of one chemical.
 *
 * A component that was already active is left alone: the operator tapped the row that was
 * already selected and nothing should change.
 */
export function selectComponent(
  session: WeighingSession,
  chemicalId: string,
): WeighingSession {
  const chosen = session.components.find(
    (component) => component.chemicalId === chemicalId,
  );
  if (chosen === undefined) {
    throw componentNotFound(session.sessionId, chemicalId);
  }
  if (chosen.state === "WEIGHED" || chosen.state === "OVERRIDDEN") {
    // A finished component is not a refusal the operator has to act on: it simply cannot be
    // selected, so the session stays exactly as it was.
    throw componentNotSelectable(session.sessionId, chemicalId, chosen.state);
  }
  if (chosen.state === "ACTIVE") {
    return session;
  }

  const components = session.components.map((component): SessionComponent => {
    if (component.chemicalId === chosen.chemicalId) {
      return { ...component, state: "ACTIVE" };
    }
    if (component.state === "ACTIVE") {
      // The component the operator leaves keeps its place in the recipe, but not the evidence
      // that was gathered for the attempt it was part of.
      return {
        ...component,
        state: "PENDING",
        preconditions: unmetPreconditions(),
        override: null,
      };
    }
    return component;
  });

  return {
    ...session,
    components,
    activeChemicalId: chosen.chemicalId,
    // The measurement belonged to the component that was active. It is cleared rather than
    // carried over: a reading is only ever about the chemical it was taken for.
    measurement: null,
  };
}

/**
 * Records the live measurement of the active component.
 *
 * The measurement is bound to the component it was taken for, so a later switch cannot leave a
 * reading attached to the wrong chemical.
 */
export function recordMeasurement(
  session: WeighingSession,
  chemicalId: string,
  isRunning: boolean,
  now: string,
): WeighingSession {
  if (session.activeChemicalId !== chemicalId) {
    throw componentNotFound(session.sessionId, chemicalId);
  }
  return {
    ...session,
    measurement: { chemicalId, isRunning, updatedAt: now },
  };
}

/** The component the session is working on, or null when there is none. */
export function activeComponent(
  session: WeighingSession,
): SessionComponent | null {
  if (session.activeChemicalId === null) {
    return null;
  }
  return (
    session.components.find(
      (component) => component.chemicalId === session.activeChemicalId,
    ) ?? null
  );
}

/**
 * The component the operator is working on, or a refusal saying why there is none.
 *
 * Every precondition and every confirmation belongs to the active component, so this is the guard
 * that stands in front of all of them.
 */
export function requireActiveComponent(
  session: WeighingSession,
  chemicalId: string,
): SessionComponent {
  const chosen = session.components.find(
    (component) => component.chemicalId === chemicalId,
  );
  if (chosen === undefined) {
    throw componentNotFound(session.sessionId, chemicalId);
  }
  if (session.activeChemicalId !== chemicalId) {
    throw componentNotActive(
      session.sessionId,
      chemicalId,
      session.activeChemicalId,
    );
  }
  return chosen;
}

/**
 * The code as it was scanned, compared the way a reader and a keyboard need it.
 *
 * A barcode reader and a keyboard differ far more often in the case and the surrounding spaces
 * than a chemical id genuinely differs, so the comparison ignores both. The same rule the batch
 * card uses for the batch id.
 */
function sameCode(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/**
 * Verifies the identity of the active component against a scanned barcode (FR-08).
 *
 * The scan must name the active component's own chemical. A scan of any other chemical is a
 * mismatch: it is refused with its own error and **nothing changes**. The identity of a component
 * that was already verified is not destroyed by a bad scan — the operator may scan a label twice,
 * and a wrong scan must not cost a good verification.
 */
export function verifyIdentity(
  session: WeighingSession,
  chemicalId: string,
  scannedCode: string,
): WeighingSession {
  const chosen = requireActiveComponent(session, chemicalId);
  if (!sameCode(chosen.chemicalId, scannedCode)) {
    throw identityMismatch(
      session.sessionId,
      chosen.chemicalId,
      scannedCode.trim(),
    );
  }

  return {
    ...session,
    components: session.components.map((component): SessionComponent =>
      component.chemicalId === chemicalId
        ? {
            ...component,
            preconditions: {
              ...component.preconditions,
              identity: {
                state: "VERIFIED",
                verifiedChemicalId: chosen.chemicalId,
              },
            },
          }
        : component,
    ),
  };
}

/**
 * Confirms the lot of the active component (FR-09).
 *
 * The lot is the operator's confirmation, so it is taken from the caller. The recipe proposes the
 * lot; the operator confirms it (D-10), and a component with no proposed lot has nothing to
 * confirm — the refusal says so in words the operator can act on.
 */
export function confirmLot(
  session: WeighingSession,
  chemicalId: string,
  lot: string,
): WeighingSession {
  const chosen = requireActiveComponent(session, chemicalId);
  if (chosen.proposedLot.trim() === "") {
    throw lotUnavailable(session.sessionId, chemicalId);
  }
  const confirmed = lot.trim();
  if (confirmed === "") {
    throw lotUnavailable(session.sessionId, chemicalId);
  }

  return {
    ...session,
    components: session.components.map((component): SessionComponent =>
      component.chemicalId === chemicalId
        ? {
            ...component,
            preconditions: {
              ...component.preconditions,
              lot: { state: "CONFIRMED", lot: confirmed },
            },
          }
        : component,
    ),
  };
}

/** The container as the container service answered, before it is held by the session. */
export interface ContainerConfirmation {
  readonly containerId: string;
  readonly tag: string;
  readonly type: string;
  /** The tare of the container, in whole milligrams. */
  readonly tareMg: number;
}

/**
 * Confirms the container of the active component (FR-10).
 *
 * The container is looked up by the container service, which owns the lookup by id and by tag, the
 * out-of-service refusal and the tare. The **confirmed** container's tare is the one that applies
 * to the readings from now on, so a scanned container that replaces the proposal replaces the tare
 * with it.
 */
export function confirmContainer(
  session: WeighingSession,
  chemicalId: string,
  container: ContainerConfirmation,
): WeighingSession {
  requireActiveComponent(session, chemicalId);

  return {
    ...session,
    components: session.components.map((component): SessionComponent =>
      component.chemicalId === chemicalId
        ? {
            ...component,
            preconditions: {
              ...component.preconditions,
              container: {
                state: "CONFIRMED",
                containerId: container.containerId,
                tag: container.tag,
                type: container.type,
                tareMg: container.tareMg,
              },
            },
          }
        : component,
    ),
  };
}

/**
 * A component that already has a weighing record.
 *
 * A second confirmation of the same component creates no second record. The refusal names the
 * record that stands, so the operator can see what happened rather than being asked to press
 * Confirm again.
 */
export function weighingRecordExists(
  sessionId: string,
  chemicalId: string,
  recordId: string,
): AppError {
  return new AppError(
    "WEIGHING_RECORD_EXISTS",
    "This component has already been weighed",
    { status: 409, details: { sessionId, chemicalId, recordId } },
  );
}

/**
 * A component that has already been weighed and may not be recorded again.
 *
 * The record's id is in the details: it is the record that stands.
 */
export function componentAlreadyWeighed(
  sessionId: string,
  chemicalId: string,
  recordId: string | null,
): AppError {
  return new AppError(
    "COMPONENT_ALREADY_WEIGHED",
    "This component has already been weighed",
    { status: 409, details: { sessionId, chemicalId, recordId } },
  );
}

/**
 * A quit with nothing to abandon.
 *
 * There is no attempt to give up when no component is being weighed.
 */
export function noAttemptToQuit(
  sessionId: string,
  chemicalId: string,
  activeChemicalId: string | null,
): AppError {
  return new AppError("NO_ATTEMPT_TO_QUIT", "There is no attempt to abandon", {
    status: 409,
    details: { sessionId, chemicalId, activeChemicalId },
  });
}

/**
 * Marks a component as weighed and gives it the id of its record (FR-25).
 *
 * The record is written **before** this operation is called (ADR-4). The component's state and its
 * record id are therefore two facts about the same event, and they are written together — there is
 * no window in which the station says "weighed" without a record, and none in which a record
 * exists for a component the station still calls `ACTIVE`.
 *
 * A component that already has a record is refused: a second confirmation creates no second
 * record.
 */
export function recordWeighing(
  session: WeighingSession,
  chemicalId: string,
  recordId: string,
): WeighingSession {
  const chosen = requireActiveComponent(session, chemicalId);
  if (chosen.recordId !== null) {
    throw weighingRecordExists(session.sessionId, chemicalId, chosen.recordId);
  }
  if (chosen.state === "WEIGHED" || chosen.state === "OVERRIDDEN") {
    throw componentAlreadyWeighed(
      session.sessionId,
      chemicalId,
      chosen.recordId,
    );
  }

  return {
    ...session,
    components: session.components.map((component): SessionComponent =>
      component.chemicalId === chemicalId
        ? { ...component, state: "WEIGHED", recordId }
        : component,
    ),
    // The measurement belonged to the component that was weighed. It is cleared: the reading is
    // now in the record, and a live measurement against a finished component means nothing.
    measurement: null,
  };
}

/**
 * Abandons the current attempt on the active component (FR-27).
 *
 * The component goes back to `PENDING`, its preconditions are cleared and the live measurement is
 * cleared. The evidence of the abandoned attempt goes with it: ADR-3 said the preconditions belong
 * to the attempt, and the quit ends the attempt.
 *
 * The quit does not leave the batch. The session stays open and every other component keeps its
 * state. **No** weighing record is written — a quit is not a weighing.
 */
export function quitComponent(
  session: WeighingSession,
  chemicalId: string,
): WeighingSession {
  const chosen = session.components.find(
    (component) => component.chemicalId === chemicalId,
  );
  if (chosen === undefined) {
    throw componentNotFound(session.sessionId, chemicalId);
  }
  if (session.activeChemicalId !== chemicalId) {
    throw noAttemptToQuit(
      session.sessionId,
      chemicalId,
      session.activeChemicalId,
    );
  }
  if (chosen.state === "WEIGHED" || chosen.state === "OVERRIDDEN") {
    // A finished component is not an abandoned attempt: it was weighed, and nothing about it is
    // pending any more.
    throw componentAlreadyWeighed(
      session.sessionId,
      chemicalId,
      chosen.recordId,
    );
  }

  const components = session.components.map((component): SessionComponent =>
    component.chemicalId === chemicalId
      ? {
          ...component,
          state: "PENDING",
          preconditions: unmetPreconditions(),
          recordId: null,
          override: null,
        }
      : component,
  );

  return {
    ...session,
    components,
    // The measurement belonged to the component the operator was working on. It is cleared rather
    // than carried over: a reading is only ever about the chemical it was taken for.
    measurement: null,
  };
}

/**
 * A session with nothing in progress to resume.
 *
 * The batch is open and no component is being weighed: there is no interrupted attempt to
 * restart, so there is nothing to resume. It is a 409 rather than a 404 because the session is
 * there and the operator's business is not being disclosed — only the state of the work is.
 */
export function noAttemptToResume(
  sessionId: string,
  activeChemicalId: string | null,
): AppError {
  return new AppError(
    "NO_ATTEMPT_TO_RESUME",
    "There is no interrupted weighing to resume",
    { status: 409, details: { sessionId, activeChemicalId } },
  );
}

/**
 * A handover to an operator with no name or no id.
 *
 * A session always has an owner. A handover that left the session without one would be a session
 * nobody can be held to.
 */
export function handoverOwnerMissing(): AppError {
  return new AppError(
    "HANDOVER_OWNER_MISSING",
    "A handover needs a signed-in operator",
    { status: 401 },
  );
}

/**
 * Resumes an interrupted session (FR-44).
 *
 * The resume is, in the domain, a **quit of the interrupted attempt followed by a re-selection of
 * the same component** (ADR-5). The interrupted attempt ends with the browser, so its evidence
 * goes with it:
 *
 * - the live measurement is cleared, because an interrupted weighing's weight is not a fact — the
 *   bag may have been moved and the scale may have been re-zeroed;
 * - the component's preconditions are cleared, because ADR-3 says they belong to the attempt, and
 *   the closed browser ended the attempt exactly as a quit ends it;
 * - the component's override is cleared, because a supervisor's authorisation is about one weight
 *   of one chemical.
 *
 * What **survives** is the component's identity — which chemical it is — and every other
 * component's state. The component is left `ACTIVE`, so the operator is put back on the chemical
 * they were working on rather than on the queue's suggestion (ADR-5).
 *
 * **No weighing record is written.** A record is a fact about a completed weighing, and an
 * interrupted attempt is not one.
 *
 * A session with no component in progress has nothing to resume and is refused.
 *
 * A session whose active component is already finished is refused the same way: the browser was
 * closed after the last weighing was confirmed, so there is no interrupted attempt to restart —
 * only work that is already done. The refusal is `NO_ATTEMPT_TO_RESUME` rather than
 * `COMPONENT_ALREADY_WEIGHED`, because the question here is "is there an attempt to resume?", not
 * "may this component be weighed a second time?".
 */
export function resume(session: WeighingSession): WeighingSession {
  const chemicalId = session.activeChemicalId;
  if (chemicalId === null) {
    throw noAttemptToResume(session.sessionId, null);
  }
  const chosen = session.components.find(
    (component) => component.chemicalId === chemicalId,
  );
  if (chosen === undefined) {
    throw noAttemptToResume(session.sessionId, chemicalId);
  }
  if (chosen.state === "WEIGHED" || chosen.state === "OVERRIDDEN") {
    // A finished component is not an interrupted attempt: it was weighed, and nothing about it is
    // pending any more. There is nothing to restart.
    throw noAttemptToResume(session.sessionId, chemicalId);
  }

  return {
    ...session,
    components: session.components.map((component): SessionComponent =>
      component.chemicalId === chemicalId
        ? {
            ...component,
            state: "ACTIVE",
            preconditions: unmetPreconditions(),
            recordId: null,
            override: null,
          }
        : component,
    ),
    // The measurement belonged to the interrupted attempt. It is cleared rather than carried over:
    // a reading is only ever about the chemical it was taken for, and an interrupted reading was
    // never about anything.
    measurement: null,
  };
}

/**
 * Hands the session over to another operator.
 *
 * The handover changes who holds the session. It touches **nothing else**: the components, their
 * states and their records are exactly as they were, because a change of operator is not a change
 * of what has been weighed.
 *
 * The session's owner is the operator working on it **now**. The previous holder is recorded in the
 * audit trail, not here: the session has one owner, and the trail keeps the history.
 */
export function handOver(
  session: WeighingSession,
  owner: SessionOwner,
): WeighingSession {
  if (owner.operatorId.trim() === "") {
    throw handoverOwnerMissing();
  }
  return {
    ...session,
    operatorId: owner.operatorId,
    operatorName: owner.operatorName,
  };
}

/**
 * Records a supervisor's authorisation of an out-of-tolerance weighing (FR-26).
 *
 * The component becomes `OVERRIDDEN` and carries the authorisation: who authorised it, why, when
 * and about which weight. The result of the weighing is `OVERRIDDEN` and never `ACCEPTABLE` — a
 * weighing that was out of tolerance was not acceptable, it was overridden.
 *
 * The authorisation is only ever applied to a component that is **active** and **not yet
 * finished**. A component that was already weighed or overridden cannot be overridden a second
 * time: the record would carry two contradictory decisions about one weight.
 *
 * The reason is mandatory here as well as at the route boundary, because the domain is the place
 * where the rule belongs: a reason of whitespace is no reason at all.
 */
export function applyOverride(
  session: WeighingSession,
  chemicalId: string,
  authorisation: OverrideAuthorisation,
): WeighingSession {
  const chosen = requireActiveComponent(session, chemicalId);

  if (chosen.state === "WEIGHED" || chosen.state === "OVERRIDDEN") {
    throw overrideNotPending(chemicalId, chosen.state);
  }
  if (authorisation.reason.trim() === "") {
    throw overrideReasonMissing(chemicalId);
  }

  return {
    ...session,
    components: session.components.map((component): SessionComponent =>
      component.chemicalId === chemicalId
        ? {
            ...component,
            state: "OVERRIDDEN",
            override: {
              supervisorId: authorisation.supervisorId,
              supervisorName: authorisation.supervisorName,
              reason: authorisation.reason.trim(),
              authorizedAt: authorisation.authorizedAt,
              netMg: authorisation.netMg,
            },
          }
        : component,
    ),
  };
}

/**
 * Whether a component is finished: weighed on its weight or accepted on a supervisor's judgement.
 *
 * A finished component is one the station need not weigh again, and it always has a weighing
 * record behind it.
 */
export function isFinishedComponent(component: SessionComponent): boolean {
  return component.state === "WEIGHED" || component.state === "OVERRIDDEN";
}

/**
 * The components of a session that are not finished yet.
 *
 * They are the ones that block the completion. The list is in recipe order, so the operator sees
 * what is left in the order the work is to be done.
 */
export function outstandingComponents(
  session: WeighingSession,
): readonly SessionComponent[] {
  return session.components
    .filter((component) => !isFinishedComponent(component))
    .sort((left, right) => left.sequence - right.sequence);
}

/**
 * A completion attempted while a component is still outstanding (FR-30).
 *
 * The refusal names the outstanding components, because "you are not finished" is not something the
 * operator can act on and "component 3 is still pending" is.
 */
export function sessionNotCompletable(
  sessionId: string,
  batchId: string,
  outstanding: readonly SessionComponent[],
): AppError {
  return new AppError(
    "SESSION_NOT_COMPLETABLE",
    "This batch cannot be completed yet: some components are not weighed",
    {
      status: 409,
      details: {
        sessionId,
        batchId,
        outstandingComponents: outstanding.map((component) => ({
          chemicalId: component.chemicalId,
          name: component.name,
          sequence: component.sequence,
          state: component.state,
        })),
      },
    },
  );
}

/**
 * A finished component that has no weighing record.
 *
 * ADR-4 promised that a component the station calls weighed always has a record behind it, and this
 * bolt extends that to an overridden component. A batch is never completed on the strength of a
 * weighing that was never recorded, so the completion is refused and the component is named.
 */
export function weighingRecordMissing(
  sessionId: string,
  chemicalId: string,
): AppError {
  return new AppError(
    "WEIGHING_RECORD_MISSING",
    "A component was weighed but its weighing record is missing",
    { status: 409, details: { sessionId, chemicalId } },
  );
}

/**
 * Completes the session (FR-30).
 *
 * The rule is "every component of the recipe is finished", and the recipe is the session's own
 * component list: a caller cannot complete a session by claiming a number. A component that is
 * still `PENDING` or `ACTIVE` blocks the completion and is named in the refusal.
 *
 * The completion is idempotent. A session that is already `COMPLETED` is returned exactly as it is,
 * with the moment it was completed, so the operator may press the button twice and the summary's
 * elapsed time does not change under their feet.
 *
 * The moment of the completion is **given**, not read: the caller owns the clock, so the rule is
 * testable and the station has one clock.
 */
export function completeSession(
  session: WeighingSession,
  completedAt: string,
): WeighingSession {
  if (session.status === "COMPLETED") {
    return session;
  }

  const outstanding = outstandingComponents(session);
  if (outstanding.length > 0) {
    throw sessionNotCompletable(
      session.sessionId,
      session.batchId,
      outstanding,
    );
  }

  return {
    ...session,
    status: "COMPLETED",
    completedAt,
    // The measurement belonged to the component that was weighed last. It is cleared: a live
    // measurement against a completed session means nothing.
    measurement: null,
  };
}
