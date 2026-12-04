import { randomUUID } from "node:crypto";

import { AppError } from "@weighingms/shared";

import type { BatchQueueService } from "../batches/batch-queue-service";
import { recipeView, type RecipeView } from "../batches/batch-recipe";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";

import type { SessionRepository } from "./session-repository";
import {
  selectComponent,
  sessionNotFound,
  sessionOwnedByAnotherOperator,
  startSession,
  suggestedComponent,
  type SessionComponent,
  type WeighingSession,
} from "./weighing-session";

/**
 * The use cases of the weighing session: opening a session and selecting a chemical.
 *
 * The service is where the domain meets the world. It reads the recipe from the outside system,
 * asks the outside system to move the batch to WEIGHING, and reads and writes the session through
 * the repository. It holds no rules of its own: every rule about what a session may be lives in
 * the aggregate.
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
}

export interface WeighingSessionDependencies {
  /** The sessions are stored here. */
  readonly sessions: SessionRepository;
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
}

function unknownBatch(batchId: string): AppError {
  return new AppError("BATCH_NOT_FOUND", "No batch has this id", {
    status: 404,
    details: { batchId },
  });
}

/** The session as the browser receives it, with the active and the suggested component. */
function viewOf(session: WeighingSession): WeighingSessionView {
  const suggested = suggestedComponent(session);
  const active =
    session.activeChemicalId === null
      ? null
      : (session.components.find(
          (component) => component.chemicalId === session.activeChemicalId,
        ) ?? null);
  return {
    session,
    active,
    suggested,
  };
}

export function createWeighingSessionService({
  sessions,
  orgatex,
  orgatexWrite,
  queue,
  clock,
  newSessionId = randomUUID,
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
      return viewOf(open);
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

    return viewOf(session);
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
    return viewOf(session);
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
  };
}
