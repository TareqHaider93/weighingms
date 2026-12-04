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

/** The two states a session can be in. `COMPLETED` belongs to the completion bolt. */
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
  }));

  return {
    sessionId: input.sessionId,
    batchId: input.batchId,
    operatorId: input.owner.operatorId,
    operatorName: input.owner.operatorName,
    startedAt: input.startedAt,
    status: "ACTIVE",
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
      return { ...component, state: "PENDING" };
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
