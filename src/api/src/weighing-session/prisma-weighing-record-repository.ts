import { AppError } from "@weighingms/shared";

import type { AppPrismaClient } from "../persistence/prisma-client";
import type { WeighingRecordRepository } from "./weighing-record-repository";
import {
  isWeighingResult,
  type RecordOverride,
  type WeighingRecord,
  type WeighingResult,
} from "./weighing-record";

/**
 * Stores the weighing records in MongoDB through Prisma.
 *
 * The record is append-only. This repository has **no** update and **no** delete, and the model is
 * in the protected set, so the client extension refuses `update`, `upsert` and `delete` on it as
 * well. A correction is a new record that names the original.
 *
 * Everything that comes back from the database is validated before it is used. A stored record the
 * domain cannot use would break every rule that reads it, so a malformed record is refused rather
 * than trusted.
 */

interface RecordRow {
  id: string;
  sessionId: string;
  batchId: string;
  recipeId: string;
  recipeName: string;
  chemicalId: string;
  chemicalName: string;
  targetMg: number;
  actualMg: number;
  toleranceMinMg: number;
  toleranceMaxMg: number;
  scaleId: string;
  scaleName: string;
  result: string;
  lot: string;
  containerId: string;
  containerTag: string;
  tareMg: number;
  operatorId: string;
  operatorName: string;
  confirmedAt: Date;
  correctsRecordId: string | null;
  override: unknown;
}

function invalidRecord(reason: string): AppError {
  return new AppError(
    "WEIGHING_RECORD_INVALID",
    "The stored weighing record is not valid",
    {
      status: 500,
      details: { reason },
    },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a whole number of milligrams out of a stored record. */
function storedMg(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw invalidRecord("a quantity is not a whole number of milligrams");
  }
  return value;
}

/** Reads a text value out of a stored record, refusing one that is missing. */
function storedText(value: unknown, what: string): string {
  if (typeof value !== "string" || value === "") {
    throw invalidRecord(`the stored record has no ${what}`);
  }
  return value;
}

/**
 * Reads the stored override, or null when the record carries none.
 *
 * A record stored before the override existed carries none, and is read as a weighing that was
 * accepted on its weight — which is exactly what it was. Anything else malformed is refused rather
 * than trusted: an authorisation the station cannot read would leave the summary claiming that a
 * batch was within tolerance when it was not.
 */
function toOverride(value: unknown): RecordOverride | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    throw invalidRecord("the stored record has a malformed override");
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
    throw invalidRecord("the stored record has a malformed override");
  }
  return {
    supervisorId,
    supervisorName,
    reason,
    authorizedAt,
  };
}

function toRecord(row: RecordRow): WeighingRecord {
  const result = row.result;
  if (!isWeighingResult(result)) {
    throw invalidRecord(
      "the stored record has a result the station does not know",
    );
  }
  if (
    !(row.confirmedAt instanceof Date) ||
    Number.isNaN(row.confirmedAt.getTime())
  ) {
    throw invalidRecord("the stored record has no moment it was confirmed");
  }
  const correctsRecordId = row.correctsRecordId;
  if (correctsRecordId !== null && typeof correctsRecordId !== "string") {
    throw invalidRecord("the stored record has a malformed correction");
  }

  return {
    recordId: row.id,
    sessionId: storedText(row.sessionId, "session id"),
    batchId: storedText(row.batchId, "batch id"),
    recipeId: storedText(row.recipeId, "recipe id"),
    recipeName: typeof row.recipeName === "string" ? row.recipeName : "",
    chemicalId: storedText(row.chemicalId, "chemical id"),
    chemicalName: typeof row.chemicalName === "string" ? row.chemicalName : "",
    targetMg: storedMg(row.targetMg),
    actualMg: storedMg(row.actualMg),
    toleranceMinMg: storedMg(row.toleranceMinMg),
    toleranceMaxMg: storedMg(row.toleranceMaxMg),
    scaleId: storedText(row.scaleId, "scale id"),
    scaleName: typeof row.scaleName === "string" ? row.scaleName : "",
    result: result as WeighingResult,
    lot: typeof row.lot === "string" ? row.lot : "",
    containerId: typeof row.containerId === "string" ? row.containerId : "",
    containerTag: typeof row.containerTag === "string" ? row.containerTag : "",
    tareMg: storedMg(row.tareMg),
    operatorId: storedText(row.operatorId, "operator id"),
    operatorName: typeof row.operatorName === "string" ? row.operatorName : "",
    confirmedAt: row.confirmedAt.toISOString(),
    correctsRecordId,
    override: toOverride(row.override),
  };
}

/** Turns a record into the document that is stored. */
function toDocument(record: WeighingRecord) {
  return {
    sessionId: record.sessionId,
    batchId: record.batchId,
    recipeId: record.recipeId,
    recipeName: record.recipeName,
    chemicalId: record.chemicalId,
    chemicalName: record.chemicalName,
    targetMg: record.targetMg,
    actualMg: record.actualMg,
    toleranceMinMg: record.toleranceMinMg,
    toleranceMaxMg: record.toleranceMaxMg,
    scaleId: record.scaleId,
    scaleName: record.scaleName,
    result: record.result,
    lot: record.lot,
    containerId: record.containerId,
    containerTag: record.containerTag,
    tareMg: record.tareMg,
    operatorId: record.operatorId,
    operatorName: record.operatorName,
    confirmedAt: new Date(record.confirmedAt),
    correctsRecordId: record.correctsRecordId,
    override:
      record.override === null
        ? null
        : {
            supervisorId: record.override.supervisorId,
            supervisorName: record.override.supervisorName,
            reason: record.override.reason,
            authorizedAt: record.override.authorizedAt,
          },
  };
}

export class PrismaWeighingRecordRepository implements WeighingRecordRepository {
  constructor(private readonly prisma: AppPrismaClient) {}

  async append(record: WeighingRecord): Promise<void> {
    await this.prisma.weighingRecord.create({
      data: { id: record.recordId, ...toDocument(record) },
    });
  }

  async findById(recordId: string): Promise<WeighingRecord | null> {
    const row = await this.prisma.weighingRecord.findUnique({
      where: { id: recordId },
    });
    return row === null ? null : toRecord(row);
  }

  async findBySessionId(sessionId: string): Promise<WeighingRecord[]> {
    const rows = await this.prisma.weighingRecord.findMany({
      where: { sessionId },
      orderBy: { confirmedAt: "asc" },
    });
    return rows.map(toRecord);
  }

  async findByBatchId(batchId: string): Promise<WeighingRecord[]> {
    const rows = await this.prisma.weighingRecord.findMany({
      where: { batchId },
      orderBy: { confirmedAt: "asc" },
    });
    return rows.map(toRecord);
  }

  async findBySessionAndChemicalId(
    sessionId: string,
    chemicalId: string,
  ): Promise<WeighingRecord | null> {
    const rows = await this.prisma.weighingRecord.findMany({
      where: { sessionId, chemicalId },
    });
    // A component has at most one record. If the store somehow holds two, the oldest is the one
    // that was written first, and the other is a duplicate rather than a second record.
    const oldest = rows
      .slice()
      .sort(
        (left, right) =>
          left.confirmedAt.getTime() - right.confirmedAt.getTime() ||
          left.id.localeCompare(right.id),
      )[0];
    return oldest === undefined ? null : toRecord(oldest);
  }

  async findWithinRange(from: Date, to: Date): Promise<WeighingRecord[]> {
    const rows = await this.prisma.weighingRecord.findMany({
      where: { confirmedAt: { gte: from, lt: to } },
      orderBy: { confirmedAt: "asc" },
    });
    return rows.map(toRecord);
  }
}
