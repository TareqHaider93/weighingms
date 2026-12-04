import { AppError } from "@weighingms/shared";

import type { AppPrismaClient } from "../persistence/prisma-client";
import type { SessionRepository } from "./session-repository";
import {
  isComponentState,
  isSessionStatus,
  type LiveMeasurement,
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
  return {
    chemicalId,
    name,
    kind,
    sequence,
    targetMg: storedMg(value["targetMg"]),
    toleranceMg: storedMg(value["toleranceMg"]),
    proposedLot,
    state,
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
    components,
    activeChemicalId: row.activeChemicalId,
    measurement: toMeasurement(row.measurement),
  };
}

/** Turns a session into the document that is stored. */
function toDocument(session: WeighingSession) {
  return {
    batchId: session.batchId,
    operatorId: session.operatorId,
    operatorName: session.operatorName,
    startedAt: new Date(session.startedAt),
    status: session.status,
    components: session.components.map((component) => ({ ...component })),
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
