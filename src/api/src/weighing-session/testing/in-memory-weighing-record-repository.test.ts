import { WeightClassification } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import { PROTECTED_MODELS } from "../../persistence/prisma-client";

import { InMemoryWeighingRecordRepository } from "./in-memory-weighing-record-repository";
import type { WeighingRecord } from "../weighing-record";

/** A record of a weighing of Yellow RGB. */
function record(overrides: Partial<WeighingRecord> = {}): WeighingRecord {
  return {
    recordId: "rec-1",
    sessionId: "session-1",
    batchId: "B-24187",
    recipeId: "B-24187",
    recipeName: "Teal 4C",
    chemicalId: "DYE-4471",
    chemicalName: "Remazol Yellow RGB",
    targetMg: 94_000,
    actualMg: 94_000,
    toleranceMinMg: 93_500,
    toleranceMaxMg: 94_500,
    scaleId: "precision",
    scaleName: "Precision Scale",
    result: WeightClassification.ACCEPTABLE,
    lot: "2026-0387",
    containerId: "C-12",
    containerTag: "CT-C-12",
    tareMg: 214_000,
    operatorId: "op-1",
    operatorName: "R. Karim",
    confirmedAt: "2026-12-04T09:12:33.000Z",
    correctsRecordId: null,
    override: null,
    ...overrides,
  };
}

describe("the in-memory weighing record repository", () => {
  it("finds a record by its id", async () => {
    const store = new InMemoryWeighingRecordRepository();
    await store.append(record());

    expect((await store.findById("rec-1"))?.chemicalId).toBe("DYE-4471");
  });

  it("finds nothing for an unknown id", async () => {
    const store = new InMemoryWeighingRecordRepository();

    expect(await store.findById("rec-9")).toBeNull();
  });

  it("finds the records of a session in the order they were written", async () => {
    const store = new InMemoryWeighingRecordRepository();
    await store.append(
      record({
        recordId: "rec-2",
        chemicalId: "AUX-0101",
        confirmedAt: "2026-12-04T09:14:00.000Z",
      }),
    );
    await store.append(record());

    const found = await store.findBySessionId("session-1");
    expect(found.map((entry) => entry.recordId)).toEqual(["rec-1", "rec-2"]);
  });

  it("finds the record of one component of one session", async () => {
    const store = new InMemoryWeighingRecordRepository();
    await store.append(record());

    expect(
      (await store.findBySessionAndChemicalId("session-1", "DYE-4471"))
        ?.recordId,
    ).toBe("rec-1");
  });

  it("finds nothing for a component that has no record", async () => {
    const store = new InMemoryWeighingRecordRepository();
    await store.append(record());

    expect(
      await store.findBySessionAndChemicalId("session-1", "AUX-0101"),
    ).toBeNull();
  });

  it("finds nothing for another session's component", async () => {
    const store = new InMemoryWeighingRecordRepository();
    await store.append(record());

    expect(
      await store.findBySessionAndChemicalId("session-2", "DYE-4471"),
    ).toBeNull();
  });

  it("copies the record on the way in, so a caller cannot change the store", async () => {
    const store = new InMemoryWeighingRecordRepository();
    const written = record();
    await store.append(written);

    // The stored record is a copy, so the object the caller still holds is not the one in the
    // store.
    expect(store.all()[0]).not.toBe(written);
    expect(store.all()[0]?.actualMg).toBe(94_000);
  });

  it("copies the record on the way out", async () => {
    const store = new InMemoryWeighingRecordRepository();
    await store.append(record());

    const found = await store.findById("rec-1");
    expect(found).not.toBe(store.all()[0]);
  });
});

describe("the protected models", () => {
  it("hold the weighing records, so a record can never be changed", () => {
    // The second layer of the immutability: the port has no update and no delete, and the model
    // is protected so the client refuses one as well.
    expect(PROTECTED_MODELS.has("WeighingRecord")).toBe(true);
  });

  it("do not hold the weighing sessions, which are working state", () => {
    expect(PROTECTED_MODELS.has("WeighingSession")).toBe(false);
  });
});
