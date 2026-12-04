import { describe, expect, it } from "vitest";

import { createDummyState } from "./state";

const NOW = new Date("2026-12-01T08:00:00.000Z");

describe("createDummyState", () => {
  it("starts with the seed", () => {
    const state = createDummyState({ now: () => NOW });

    expect(state.orgatex.batches.list()).toHaveLength(4);
    expect(state.orgatex.batches.find("B-24187")?.status).toBe("RELEASED");
    expect(state.orgatex.consumptions.find("B-24187")).toBeUndefined();
    expect(state.devices.scanner.list()).toEqual([]);
    expect(state.devices.printer.list()).toEqual([]);
  });

  it("returns all state to the seed on reset", () => {
    const state = createDummyState({ now: () => NOW });
    const batch = state.orgatex.batches.find("B-24187");
    if (batch === undefined) {
      throw new Error("expected B-24187");
    }
    state.orgatex.batches.changeStatus(batch, "WEIGHING");
    state.orgatex.consumptions.save({
      batchId: "B-24187",
      idempotencyKey: "key-1",
      components: [{ code: "DYE-4471", actual: { value: "94.2", unit: "g" } }],
    });
    state.scales.startScenario("precision", "dispense", 1_240_000, 6_000);
    state.devices.scanner.deliver({ type: "BATCH_CARD", code: "B-24187" });
    state.devices.printer.print(
      {
        batchId: "B-24187",
        orderNumber: "SO-9931",
        machine: "JET-04",
        shade: "Teal 4C",
        date: "2026-08-04 07:48",
        operator: "R. Karim",
        statusLine: "ALL WITHIN TOLERANCE",
        components: [],
      },
      "PRINTED",
    );

    state.reset();

    expect(state.orgatex.batches.find("B-24187")?.status).toBe("RELEASED");
    expect(state.orgatex.consumptions.find("B-24187")).toBeUndefined();
    expect(state.scales.read("precision").grossMg).toBe(0);
    expect(state.scales.read("precision").tareMg).toBe(0);
    expect(state.devices.scanner.list()).toEqual([]);
    expect(state.devices.printer.list()).toEqual([]);
  });

  it("holds the two dummy scales", () => {
    const state = createDummyState({ now: () => NOW });

    expect(state.scales.list().map((scale) => scale.scaleId)).toEqual([
      "precision",
      "heavy-duty",
    ]);
  });

  it("gives the same numbering after every reset", () => {
    const state = createDummyState({ now: () => NOW });
    const save = () =>
      state.orgatex.consumptions.save({
        batchId: "B-24187",
        idempotencyKey: "key-1",
        components: [],
      }).record.consumptionId;

    const first = save();
    state.reset();

    expect(save()).toBe(first);
  });

  it("uses the real clock when none is given", () => {
    const state = createDummyState();

    const { record } = state.orgatex.consumptions.save({
      batchId: "B-24187",
      idempotencyKey: "key-1",
      components: [],
    });

    expect(Number.isNaN(Date.parse(record.receivedAt))).toBe(false);
  });
});
