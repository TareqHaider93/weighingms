import type { ApiClient } from "./api-client";
import { WeightClassification } from "./live-weight";
import {
  readConfirmationVerdict,
  readOverrideVerdict,
  type ConfirmationVerdict,
  type OverrideVerdict,
} from "./weighing-session-gate";
import {
  readSurplusReport,
  type SurplusReport,
} from "./weighing-session-overshoot";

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

/** Whether the dyestuff's identity has been established for the current attempt (FR-08). */
export const IDENTITY_STATES = ["UNVERIFIED", "VERIFIED"] as const;

export type IdentityState = (typeof IDENTITY_STATES)[number];

/** Whether the lot has been confirmed by the operator (FR-09). */
export const LOT_STATES = ["UNCONFIRMED", "CONFIRMED"] as const;

export type LotState = (typeof LOT_STATES)[number];

/** Whether a container has been confirmed for the component (FR-10). */
export const CONTAINER_STATES = ["UNCONFIRMED", "CONFIRMED"] as const;

export type ContainerState = (typeof CONTAINER_STATES)[number];

/** The identity of a component, and the chemical whose barcode was scanned for it. */
export interface Identity {
  readonly state: IdentityState;
  /** The chemical whose barcode established the identity. Null while it is unverified. */
  readonly verifiedChemicalId: string | null;
}

/** The lot of a component, and the lot the operator confirmed for it. */
export interface Lot {
  readonly state: LotState;
  /** The confirmed lot. Null while the lot is unconfirmed. */
  readonly lot: string | null;
}

/** The container in use for a component, and the tare that applies to its readings. */
export interface ConfirmedContainer {
  readonly state: ContainerState;
  /** The container's own id. Null while no container is confirmed. */
  readonly containerId: string | null;
  /** The tag the container carries, as a scanner reads it. */
  readonly tag: string | null;
  /** The kind of container, for the operator's display. */
  readonly type: string | null;
  /** The tare of the confirmed container, in whole milligrams. */
  readonly tareMg: number | null;
}

/**
 * The three preconditions of a weighing: the identity, the lot and the container.
 *
 * They are independent of one another, and meeting one never implies another — so the confirmation
 * gate asks about all three separately and can name the one that is missing.
 */
export interface Preconditions {
  readonly identity: Identity;
  readonly lot: Lot;
  readonly container: ConfirmedContainer;
}

/**
 * A supervisor's authorisation of an out-of-tolerance weighing.
 *
 * It is the fact that a weighing was accepted on a judgement rather than on its weight: who said
 * so, why, when and about which weight. All four travel together, because an authorisation without
 * a supervisor, without a reason or without a reading would say nothing.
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
 * The preconditions a component starts with: nothing has been established yet.
 *
 * It is used when the session view carries no preconditions at all, so a session from an older
 * station still shows the three checks as unmet rather than as met by accident.
 */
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
   * operator switches away. The field is optional so a session view from a station that does not
   * send it still reads as three unmet checks.
   */
  readonly preconditions?: Preconditions;
  /**
   * The supervisor's authorisation of this component's weighing, or null when there is none.
   *
   * It is **not** the measurement's verdict. The weighing record's own `result` stays the
   * classification of the reading (`ACCEPTABLE`, `UNDER` or `OVER`), and the supervisor's decision
   * lives here beside it (ADR-1).
   */
  readonly override?: OverrideAuthorisation | null;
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

/* ── The preconditions (FR-08, FR-09, FR-10) ──────────────────────── */

/** The path of one component of a session. */
function componentPath(sessionId: string, chemicalId: string): string {
  return `${sessionPath(sessionId)}/components/${encodeURIComponent(chemicalId)}`;
}

/**
 * Verifies the identity of the active component against a scanned dyestuff barcode (FR-08).
 *
 * **A scan of the wrong dyestuff is refused with `IDENTITY_MISMATCH`**, and the identity stays
 * unverified. The refusal is an `ApiError` carrying the station's own code, so the caller can tell
 * a mismatch apart from any other failure — the mismatch gets its own message, and the identity is
 * not quietly marked as verified.
 */
export async function verifyIdentity(
  client: ApiClient,
  sessionId: string,
  chemicalId: string,
  code: string,
): Promise<WeighingSessionView> {
  return await client.post<WeighingSessionView>(
    `${componentPath(sessionId, chemicalId)}/identity`,
    { code },
  );
}

/**
 * Confirms the lot of the active component (FR-09).
 *
 * A component with no proposed lot is refused with `LOT_UNAVAILABLE`, so the operator is told why
 * the lot cannot be confirmed rather than being left to guess.
 */
export async function confirmLot(
  client: ApiClient,
  sessionId: string,
  chemicalId: string,
  lot: string,
): Promise<WeighingSessionView> {
  return await client.post<WeighingSessionView>(
    `${componentPath(sessionId, chemicalId)}/lot`,
    { lot },
  );
}

/**
 * Confirms the container of the active component (FR-10).
 *
 * The container is named by its id or by its tag, because the operator may type the id or scan the
 * tag. The station accepts either, so the caller says which one it has.
 */
export async function confirmContainer(
  client: ApiClient,
  sessionId: string,
  chemicalId: string,
  container: { readonly containerId?: string; readonly tag?: string },
): Promise<WeighingSessionView> {
  return await client.post<WeighingSessionView>(
    `${componentPath(sessionId, chemicalId)}/container`,
    container,
  );
}

/* ── The gate, the overshoot and the attempts ──────────────────────── */

/**
 * Reports whether a confirmation would be accepted right now (FR-24).
 *
 * It writes nothing, so the browser may ask as often as it likes. The verdict is the server's own
 * rule; the UI does not re-derive it.
 */
export async function readGate(
  client: ApiClient,
  sessionId: string,
): Promise<ConfirmationVerdict> {
  const body = await client.get<unknown>(`${sessionPath(sessionId)}/gate`);
  return readConfirmationVerdict(body);
}

/**
 * Reports the overshoot of a live reading against the active component (FR-28).
 *
 * The reading comes from the query, because the browser asks this on every streamed reading. With
 * no reading the report states the session's own facts and no surplus.
 */
export async function readOvershoot(
  client: ApiClient,
  sessionId: string,
  netMg: number | null,
): Promise<SurplusReport> {
  const path =
    netMg === null
      ? `${sessionPath(sessionId)}/overshoot`
      : `${sessionPath(sessionId)}/overshoot?netMg=${String(netMg)}`;
  const body = await client.get<unknown>(path);
  return readSurplusReport(body);
}

/** The answer to a confirmation attempt. */
export interface ConfirmationOutcome {
  /** Whether the confirmation was accepted. */
  readonly accepted: boolean;
  /** The gate's verdict, with every condition that was missing. */
  readonly verdict: ConfirmationVerdict;
}

/**
 * Attempts a confirmation (FR-24, FR-25).
 *
 * **The submitted reading is the one judged.** The attempt is refused with every condition that is
 * missing, and the refusal names them one by one, so the operator sees the whole picture rather
 * than the first thing that happens to be wrong.
 */
export async function confirmWeighing(
  client: ApiClient,
  sessionId: string,
  netMg: number,
): Promise<ConfirmationOutcome> {
  const body = await client.post<unknown>(`${sessionPath(sessionId)}/confirm`, {
    netMg,
  });
  const record = asRecord(body);
  return {
    accepted: record["accepted"] === true,
    verdict: readConfirmationVerdict(record["verdict"]),
  };
}

/**
 * Abandons the current attempt on the active component (FR-27).
 *
 * The component goes back to `PENDING`, the measurement and the preconditions are cleared, **no**
 * weighing record is written and an `ABANDON` audit event is. The session stays open and the
 * batch is not left.
 */
export async function quitComponent(
  client: ApiClient,
  sessionId: string,
  chemicalId: string,
): Promise<WeighingSessionView> {
  return await client.post<WeighingSessionView>(
    `${componentPath(sessionId, chemicalId)}/quit`,
  );
}

/** The answer to an override attempt. */
export interface OverrideOutcome {
  /** Whether the override was accepted. */
  readonly accepted: boolean;
  /** The result of the weighing: `OVERRIDDEN` when accepted, null otherwise. */
  readonly result: "OVERRIDDEN" | null;
  /** The authorisation, when the attempt was accepted. */
  readonly override: OverrideAuthorisation | null;
  /** The classification of the authorised reading, so the record can show it was under or over. */
  readonly classification: WeightClassification | null;
  /** The gate's verdict, with every condition that was missing. */
  readonly verdict: OverrideVerdict;
}

/**
 * Attempts a supervisor override of an out-of-tolerance weighing (FR-26).
 *
 * The body carries the supervisor's badge and PIN, the reason and the reading. **The PIN goes to
 * this route and nowhere else**: it is not stored, not logged and not put in the session. An
 * operator's PIN is refused with the same 403 as any other bad badge, and an empty reason is
 * refused with 400.
 */
export async function overrideWeighing(
  client: ApiClient,
  sessionId: string,
  chemicalId: string,
  request: {
    readonly badgeId: string;
    readonly pin: string;
    readonly reason: string;
    readonly netMg: number;
  },
): Promise<OverrideOutcome> {
  const body = await client.post<unknown>(
    `${componentPath(sessionId, chemicalId)}/override`,
    {
      badgeId: request.badgeId,
      pin: request.pin,
      reason: request.reason,
      netMg: request.netMg,
    },
  );
  const record = asRecord(body);
  return {
    accepted: record["accepted"] === true,
    result: record["result"] === "OVERRIDDEN" ? "OVERRIDDEN" : null,
    override: readAuthorisation(record["override"]),
    classification: readClassification(record["classification"]),
    verdict: readOverrideVerdict(record["verdict"]),
  };
}

/** A record of an unknown shape. */
function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

/** The supervisor's authorisation, or null when the answer carried none. */
function readAuthorisation(value: unknown): OverrideAuthorisation | null {
  const record = asRecord(value);
  const supervisorId = record["supervisorId"];
  const reason = record["reason"];
  const netMg = record["netMg"];
  if (
    typeof supervisorId !== "string" ||
    typeof reason !== "string" ||
    typeof netMg !== "number"
  ) {
    return null;
  }
  return {
    supervisorId,
    supervisorName:
      typeof record["supervisorName"] === "string"
        ? record["supervisorName"]
        : "",
    reason,
    authorizedAt:
      typeof record["authorizedAt"] === "string" ? record["authorizedAt"] : "",
    netMg,
  };
}

/** The three-state verdict of a reading, or null when the answer carried none. */
function readClassification(value: unknown): WeightClassification | null {
  return value === WeightClassification.UNDER ||
    value === WeightClassification.ACCEPTABLE ||
    value === WeightClassification.OVER
    ? value
    : null;
}
