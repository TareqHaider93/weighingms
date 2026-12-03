import { describe, expect, it } from "vitest";

import {
  createConsumptionStore,
  type ConsumedComponent,
} from "./consumption-store";

const NOW = new Date("2026-12-01T08:00:00.000Z");

function components(): ConsumedComponent[] {
  return [
    { code: "DYE-4471", actual: { value: "94.2", unit: "g" } },
    { code: "AUX-0107", actual: { value: "9.621", unit: "kg" } },
  ];
}

function request(batchId: string, idempotencyKey: string) {
  return { batchId, idempotencyKey, components: components() };
}

describe("createConsumptionStore", () => {
  it("stores a first consumption and reads it back", () => {
    const store = createConsumptionStore({ now: () => NOW });

    const result = store.save(request("B-24187", "key-1"));

    expect(result).toEqual({
      outcome: "created",
      record: {
        consumptionId: "CONS-0001",
        batchId: "B-24187",
        idempotencyKey: "key-1",
        receivedAt: "2026-12-01T08:00:00.000Z",
        components: components(),
      },
    });
    expect(store.find("B-24187")).toEqual(result.record);
  });

  it("returns the stored record for the same key without a second record", () => {
    const store = createConsumptionStore({ now: () => NOW });
    const first = store.save(request("B-24187", "key-1"));

    const second = store.save(request("B-24187", "key-1"));

    expect(second).toEqual({ outcome: "replayed", record: first.record });
    expect(store.find("B-24187")?.consumptionId).toBe("CONS-0001");
  });

  it("reports a conflict for another key and keeps the first record", () => {
    const store = createConsumptionStore({ now: () => NOW });
    const first = store.save(request("B-24187", "key-1"));

    const second = store.save(request("B-24187", "key-2"));

    expect(second).toEqual({ outcome: "conflict", record: first.record });
    expect(store.find("B-24187")).toEqual(first.record);
  });

  it("keeps consumption per batch and numbers the records in order", () => {
    const store = createConsumptionStore({ now: () => NOW });

    store.save(request("B-24187", "key-1"));
    const other = store.save(request("B-24190", "key-1"));

    expect(other.outcome).toBe("created");
    expect(other.record.consumptionId).toBe("CONS-0002");
  });

  it("is not changed by later edits to the input", () => {
    const store = createConsumptionStore({ now: () => NOW });
    const input = request("B-24187", "key-1");
    store.save(input);

    input.components.length = 0;

    expect(store.find("B-24187")?.components).toEqual(components());
  });

  it("finds nothing for a batch without consumption", () => {
    const store = createConsumptionStore({ now: () => NOW });

    expect(store.find("B-24187")).toBeUndefined();
  });

  it("forgets everything and restarts the numbering on reset", () => {
    const store = createConsumptionStore({ now: () => NOW });
    store.save(request("B-24187", "key-1"));

    store.reset();

    expect(store.find("B-24187")).toBeUndefined();
    expect(store.save(request("B-24187", "key-9")).record.consumptionId).toBe(
      "CONS-0001",
    );
  });
});
