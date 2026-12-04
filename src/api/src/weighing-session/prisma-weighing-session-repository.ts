import { AppError } from "@weighingms/shared";

import type { AppPrismaClient } from "../persistence/prisma-client";
import type { SessionRepository } from "./session-repository";
import {
  isComponentState,
  isContainerState,
  isIdentityState,
  isLotState,
  isSessionStatus,
  unmetPreconditions,
  type ConfirmedContainer,
  type ContainerState,
  type Identity,
  type IdentityState,
  type LiveMeasurement,
  type Lot,
  type LotState,
  type OverrideAuthorisation,
  type Preconditions,
  type SessionComponent,
  type SessionStatus,
  type WeighingSession,
} from "./weighing-session";

/**
 * Stores the weighing sessions in MongoDB through Prisma.
 *
 * The session and its components are one document: the components have no life outside their
 * session, so they are never read or written on their own.
 *
 * Everything that comes back from the database is validated before it is used. A stored session
 * with an unknown state or a component that is not in the recipe would break every rule that
 * reads it, so a malformed record is refused rather than trusted.
 */

interface SessionRow {
  id: string;
  batchId: string;
  operatorId: string;
  operatorName: string;
  startedAt: Date;
  status: string;
  components: unknown;
  activeChemicalId: string | null;
  measurement: unknown;
  completedAt: Date | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidRecord(reason: string): AppError {
  return new AppError(
    "SESSION_RECORD_INVALID",
    "The stored session is not valid",
    {
      status: 500,
      details: { reason },
    },
  );
}

/** Reads a whole number of milligrams out of a stored component. */
function storedMg(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw invalidRecord("a quantity is not a whole number of milligrams");
  }
  return value;
}

/** Reads the stored identity, refusing a state the station does not know. */
function toIdentity(value: unknown, index: number): Identity {
  if (!isRecord(value)) {
    throw invalidRecord(`component ${String(index + 1)} has no identity state`);
  }
  const state = value["state"];
  if (!isIdentityState(state)) {
    throw invalidRecord(
      `component ${String(index + 1)} has an identity state the station does not know`,
    );
  }
  const verifiedChemicalId = value["verifiedChemicalId"];
  if (verifiedChemicalId !== null && typeof verifiedChemicalId !== "string") {
    throw invalidRecord(
      `component ${String(index + 1)} has a malformed identity`,
    );
  }
  const identity: Identity = {
    state: state as IdentityState,
    verifiedChemicalId,
  };
  return identity;
}

/** Reads the stored lot, refusing a state the station does not know. */
function toLot(value: unknown, index: number): Lot {
  if (!isRecord(value)) {
    throw invalidRecord(`component ${String(index + 1)} has no lot state`);
  }
  const state = value["state"];
  if (!isLotState(state)) {
    throw invalidRecord(
      `component ${String(index + 1)} has a lot state the station does not know`,
    );
  }
  const lot = value["lot"];
  if (lot !== null && typeof lot !== "string") {
    throw invalidRecord(`component ${String(index + 1)} has a malformed lot`);
  }
  const read: Lot = { state: state as LotState, lot };
  return read;
}

/** Reads the stored container, refusing a state the station does not know. */
function toContainer(value: unknown, index: number): ConfirmedContainer {
  if (!isRecord(value)) {
    throw invalidRecord(
      `component ${String(index + 1)} has no container state`,
    );
  }
  const state = value["state"];
  if (!isContainerState(state)) {
    throw invalidRecord(
      `component ${String(index + 1)} has a container state the station does not know`,
    );
  }
  const containerId = value["containerId"];
  const tag = value["tag"];
  const type = value["type"];
  if (
    (containerId !== null && typeof containerId !== "string") ||
    (tag !== null && typeof tag !== "string") ||
    (type !== null && typeof type !== "string")
  ) {
    throw invalidRecord(
      `component ${String(index + 1)} has a malformed container`,
    );
  }
  const tareMg = value["tareMg"];
  if (tareMg !== null) {
    // The tare is a whole number of milligrams, like every other quantity (ADR-1).
    storedMg(tareMg);
  }
  const container: ConfirmedContainer = {
    state: state as ContainerState,
    containerId,
    tag,
    type,
    tareMg: tareMg === null ? null : (tareMg as number),
  };
  return container;
}

/**
 * Reads the stored preconditions.
 *
 * A component stored before the preconditions existed has none, and is read as a component whose
 * nothing has been established yet — which is exactly what it was. Anything else malformed is
 * refused rather than trusted, because a precondition the station cannot read would silently
 * unblock a confirmation.
 */
function toPreconditions(value: unknown, index: number): Preconditions {
  if (value === undefined || value === null) {
    return unmetPreconditions();
  }
  if (!isRecord(value)) {
    throw invalidRecord(
      `component ${String(index + 1)} has malformed preconditions`,
    );
  }
  return {
    identity: toIdentity(value["identity"], index),
    lot: toLot(value["lot"], index),
    container: toContainer(value["container"], index),
  };
}

/**
 * Reads the stored override, or null when the component carries none.
 *
 * A component stored before the override existed has none, and is read as a component that was
 * never overridden — which is exactly what it was. Anything else malformed is refused rather than
 * trusted, because an authorisation the station cannot read would silently unblock a component
 * that was never finished.
 */
function toOverride(
  value: unknown,
  index: number,
): OverrideAuthorisation | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    throw invalidRecord(
      `component ${String(index + 1)} has a malformed override`,
    );
  }
  const supervisorId = value["supervisorId"];
  const supervisorName = value["supervisorName"];
  const reason = value["reason"];
  const authorizedAt = value["authorizedAt"];
  if (
    typeof supervisorId !== "string" ||
    typeof supervisorName !== "string" ||
    typeof reason !== "string" ||
    typeof authorizedAt !== "string"
  ) {
    throw invalidRecord(
      `component ${String(index + 1)} has a malformed override`,
    );
  }
  return {
    supervisorId,
    supervisorName,
    reason,
    authorizedAt,
    netMg: storedMg(value["netMg"]),
  };
}

/** Reads one stored component, refusing anything the domain cannot use. */
function toComponent(value: unknown, index: number): SessionComponent {
  if (!isRecord(value)) {
    throw invalidRecord(`component ${String(index + 1)} is not an object`);
  }
  const chemicalId = value["chemicalId"];
  if (typeof chemicalId !== "string" || chemicalId === "") {
    throw invalidRecord(`component ${String(index + 1)} has no chemical id`);
  }
  const state = value["state"];
  if (!isComponentState(state)) {
    throw invalidRecord(
      `component ${String(index + 1)} has a state the station does not know`,
    );
  }
  const sequence = value["sequence"];
  if (typeof sequence !== "number" || !Number.isInteger(sequence)) {
    throw invalidRecord(`component ${String(index + 1)} has no sequence`);
  }
  const name = value["name"];
  const kind = value["kind"];
  const proposedLot = value["proposedLot"];
  if (
    typeof name !== "string" ||
    typeof kind !== "string" ||
    typeof proposedLot !== "string"
  ) {
    throw invalidRecord(`component ${String(index + 1)} is incomplete`);
  }
  // A component stored before the weighing records existed has no record id, and is read as a
  // component that has never been weighed — which is exactly what it was.
  const recordId = value["recordId"];
  if (
    recordId !== null &&
    recordId !== undefined &&
    typeof recordId !== "string"
  ) {
    throw invalidRecord(
      `component ${String(index + 1)} has a malformed record id`,
    );
  }
  return {
    chemicalId,
    name,
    kind,
    sequence,
    targetMg: storedMg(value["targetMg"]),
    toleranceMg: storedMg(value["toleranceMg"]),
    proposedLot,
    state,
    preconditions: toPreconditions(value["preconditions"], index),
    recordId: recordId === null || recordId === undefined ? null : recordId,
    override: toOverride(value["override"], index),
  };
}

/** Reads the stored measurement, or null when there is none. */
function toMeasurement(value: unknown): LiveMeasurement | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (!isRecord(value)) {
    throw invalidRecord("the stored measurement is not an object");
  }
  const chemicalId = value["chemicalId"];
  const isRunning = value["isRunning"];
  const updatedAt = value["updatedAt"];
  if (
    typeof chemicalId !== "string" ||
    typeof isRunning !== "boolean" ||
    typeof updatedAt !== "string"
  ) {
    throw invalidRecord("the stored measurement is incomplete");
  }
  return { chemicalId, isRunning, updatedAt };
}

/**
 * Reads the stored completion moment, or null when the session has none.
 *
 * A session stored before the completion existed has none, and is read as a session that has not
 * been completed — which is exactly what it was.
 */
function toCompletedAt(value: Date | null): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw invalidRecord("the stored session has a malformed completion moment");
  }
  return value.toISOString();
}

function toSession(row: SessionRow): WeighingSession {
  if (!isSessionStatus(row.status)) {
    throw invalidRecord("the stored status is not one the station knows");
  }
  if (!Array.isArray(row.components)) {
    throw invalidRecord("the stored components are not a list");
  }
  const components = row.components.map(toComponent);
  if (components.length === 0) {
    throw invalidRecord("the stored session has no components");
  }
  const status: SessionStatus = row.status;
  return {
    sessionId: row.id,
    batchId: row.batchId,
    operatorId: row.operatorId,
    operatorName: row.operatorName,
    startedAt: row.startedAt.toISOString(),
    status,
    completedAt: toCompletedAt(row.completedAt),
    components,
    activeChemicalId: row.activeChemicalId,
    measurement: toMeasurement(row.measurement),
  };
}

/**
 * Turns a session into the document that is stored.
 *
 * The components are stored as plain JSON: the preconditions are nested inside them, and Prisma's
 * JSON type wants an index signature that the domain's own interfaces do not have. The shape is
 * the same either way — the domain's types are structural, and the values are all strings, numbers
 * and nulls.
 */
function toDocument(session: WeighingSession) {
  return {
    batchId: session.batchId,
    operatorId: session.operatorId,
    operatorName: session.operatorName,
    startedAt: new Date(session.startedAt),
    status: session.status,
    completedAt:
      session.completedAt === null ? null : new Date(session.completedAt),
    components: session.components.map((component) => ({
      chemicalId: component.chemicalId,
      name: component.name,
      kind: component.kind,
      sequence: component.sequence,
      targetMg: component.targetMg,
      toleranceMg: component.toleranceMg,
      proposedLot: component.proposedLot,
      state: component.state,
      recordId: component.recordId,
      preconditions: {
        identity: {
          state: component.preconditions.identity.state,
          verifiedChemicalId:
            component.preconditions.identity.verifiedChemicalId,
        },
        lot: {
          state: component.preconditions.lot.state,
          lot: component.preconditions.lot.lot,
        },
        container: {
          state: component.preconditions.container.state,
          containerId: component.preconditions.container.containerId,
          tag: component.preconditions.container.tag,
          type: component.preconditions.container.type,
          tareMg: component.preconditions.container.tareMg,
        },
      },
      override:
        component.override === null
          ? null
          : {
              supervisorId: component.override.supervisorId,
              supervisorName: component.override.supervisorName,
              reason: component.override.reason,
              authorizedAt: component.override.authorizedAt,
              netMg: component.override.netMg,
            },
    })),
    activeChemicalId: session.activeChemicalId,
    measurement:
      session.measurement === null ? null : { ...session.measurement },
  };
}

export class PrismaWeighingSessionRepository implements SessionRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async findOpenByBatchId(batchId: string): Promise<WeighingSession | null> {
    const rows = await this.prisma.weighingSession.findMany({
      where: { batchId, status: "ACTIVE" },
    });
    // A batch has at most one open session. If the store somehow holds two, the oldest is the one
    // that was opened first, and the other is a duplicate rather than a second session.
    const oldest = rows
      .slice()
      .sort(
        (left, right) =>
          left.startedAt.getTime() - right.startedAt.getTime() ||
          left.id.localeCompare(right.id),
      )[0];
    return oldest === undefined ? null : toSession(oldest);
  }

  async findById(sessionId: string): Promise<WeighingSession | null> {
    const row = await this.prisma.weighingSession.findUnique({
      where: { id: sessionId },
    });
    return row === null ? null : toSession(row);
  }

  async save(session: WeighingSession): Promise<void> {
    const data = toDocument(session);
    await this.prisma.weighingSession.upsert({
      where: { id: session.sessionId },
      create: { id: session.sessionId, ...data },
      update: data,
    });
  }
}
