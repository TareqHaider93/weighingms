import { describe, expect, it } from "vitest";

import { createScanStore, MAX_SCAN_EVENTS } from "./scan-store";

function build() {
  const base = Date.parse("2026-12-01T08:00:00.000Z");
  let clock = 0;
  const store = createScanStore({
    now: () => {
      clock += 1;
      return new Date(base + clock * 1000);
    },
  });
  return store;
}

describe("createScanStore", () => {
  it("delivers an event carrying the type and the code", () => {
    const store = build();

    const event = store.deliver({ type: "BATCH_CARD", code: "B-24187" });

    expect(event.type).toBe("BATCH_CARD");
    expect(event.code).toBe("B-24187");
    expect(event.eventId).toBe("SCAN-00001");
    expect(event.scannedAt).toBe("2026-12-01T08:00:01.000Z");
  });

  it("delivers an unknown code like any other scan", () => {
    const store = build();

    const event = store.deliver({ type: "CONTAINER_TAG", code: "C-99999" });

    expect(event.code).toBe("C-99999");
    expect(event.type).toBe("CONTAINER_TAG");
  });

  it("keeps the events in the order they arrived", () => {
    const store = build();

    store.deliver({ type: "BATCH_CARD", code: "B-24187" });
    store.deliver({ type: "DYESTUFF_BARCODE", code: "DYE-1180" });
    store.deliver({ type: "OPERATOR_BADGE", code: "OP-12" });

    expect(store.list().map((event) => event.code)).toEqual([
      "B-24187",
      "DYE-1180",
      "OP-12",
    ]);
  });

  it("numbers the events in order", () => {
    const store = build();

    store.deliver({ type: "BATCH_CARD", code: "B-24187" });
    const second = store.deliver({ type: "BATCH_CARD", code: "B-24188" });

    expect(second.eventId).toBe("SCAN-00002");
  });

  it("keeps only the newest events once the cap is reached", () => {
    const store = build();
    for (let index = 0; index < MAX_SCAN_EVENTS + 5; index += 1) {
      store.deliver({ type: "BATCH_CARD", code: `B-${String(index)}` });
    }

    const events = store.list();

    expect(events).toHaveLength(MAX_SCAN_EVENTS);
    expect(events[0]?.code).toBe("B-5");
    expect(events[events.length - 1]?.code).toBe(
      `B-${String(MAX_SCAN_EVENTS + 4)}`,
    );
  });

  it("forgets every event on reset", () => {
    const store = build();
    store.deliver({ type: "BATCH_CARD", code: "B-24187" });

    store.reset();

    expect(store.list()).toEqual([]);
    expect(store.deliver({ type: "BATCH_CARD", code: "B-24187" }).eventId).toBe(
      "SCAN-00001",
    );
  });
});
