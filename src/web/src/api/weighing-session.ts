import type { ApiClient } from "./api-client";

/**
 * The weighing session, as the station's session routes report it.
 *
 * The types mirror `src/api/src/weighing-session/weighing-session-routes.ts` exactly. The UI reads
 * the session, the active component and the suggestion, and it does not decide any of them: the
 * session aggregate owns the rules about which component is active and which is suggested.
 */

/** The four states a component of a recipe can be in. */
export const COMPONENT_STATES = [
  "PENDING",
  "ACTIVE",
  "WEIGHED",
  "OVERRIDDEN",
] as const;

/** Where a component of the recipe is in its life. */
export type ComponentState = (typeof COMPONENT_STATES)[number];

/** Whether a value names one of the four states. */
export function isComponentState(value: unknown): value is ComponentState {
  return (COMPONENT_STATES as readonly unknown[]).includes(value);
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
  /**
   * The weight that was actually weighed, in whole milligrams, when the session view carries one.
   *
   * The session aggregate does not carry it yet — the weighed record belongs to the confirmation
   * unit — so the field is optional and the rail shows an actual only when there is one. A null
   * means the same as an absent field: the component was not weighed.
   */
  readonly actualMg?: number | null;
}

/** The session as it is stored and as the browser receives it. */
export interface WeighingSession {
  readonly sessionId: string;
  readonly batchId: string;
  readonly operatorId: string;
  readonly operatorName: string;
  readonly startedAt: string;
  readonly status: "ACTIVE" | "COMPLETED";
  /** The components of the recipe, in recipe order. */
  readonly components: readonly SessionComponent[];
  /** The component the operator is working on, or null when there is none. */
  readonly activeChemicalId: string | null;
}

/** The session as the browser receives it. */
export interface WeighingSessionView {
  readonly session: WeighingSession;
  /** The component the operator is working on, or null when there is none. */
  readonly active: SessionComponent | null;
  /** The component to suggest next, or null when nothing is left. */
  readonly suggested: SessionComponent | null;
}

/** The path of one session. */
function sessionPath(sessionId: string): string {
  return `/weighing-session/sessions/${encodeURIComponent(sessionId)}`;
}

/** Reads the session of one batch. */
export async function startSession(
  client: ApiClient,
  batchId: string,
): Promise<WeighingSessionView> {
  return await client.post<WeighingSessionView>("/weighing-session/sessions", {
    batchId,
  });
}

/** Reads a session by its id. */
export async function readSession(
  client: ApiClient,
  sessionId: string,
): Promise<WeighingSessionView> {
  return await client.get<WeighingSessionView>(sessionPath(sessionId));
}

/**
 * Makes a component the active one.
 *
 * The station refuses a component that was already weighed, and refuses a component that is not
 * part of the recipe. The refusal is an `ApiError` carrying the station's own code, so the caller
 * shows the station's reason rather than one of its own.
 */
export async function selectComponent(
  client: ApiClient,
  sessionId: string,
  chemicalId: string,
): Promise<WeighingSessionView> {
  return await client.post<WeighingSessionView>(
    `${sessionPath(sessionId)}/components/${encodeURIComponent(chemicalId)}/select`,
  );
}
