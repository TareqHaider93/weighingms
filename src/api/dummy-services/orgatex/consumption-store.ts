import type { Measure } from "./seed-data";

export interface ConsumedComponent {
  code: string;
  actual: Measure;
}

export interface ConsumptionRecord {
  consumptionId: string;
  batchId: string;
  idempotencyKey: string;
  receivedAt: string;
  components: ConsumedComponent[];
}

export interface ConsumptionInput {
  batchId: string;
  idempotencyKey: string;
  components: readonly ConsumedComponent[];
}

/**
 * `created`: a new record. `replayed`: the same key again, the stored record comes back unchanged.
 * `conflict`: the batch already has consumption under another key, so nothing is stored.
 */
export interface SaveResult {
  outcome: "created" | "replayed" | "conflict";
  record: ConsumptionRecord;
}

export interface ConsumptionStore {
  save(input: ConsumptionInput): SaveResult;
  find(batchId: string): ConsumptionRecord | undefined;
  reset(): void;
}

export interface ConsumptionStoreOptions {
  now: () => Date;
}

/** Idempotent storage of the actual consumption: at most one record per batch, found again by its key. */
export function createConsumptionStore({
  now,
}: ConsumptionStoreOptions): ConsumptionStore {
  const records = new Map<string, ConsumptionRecord>();
  let counter = 0;

  return {
    save({ batchId, idempotencyKey, components }) {
      const existing = records.get(batchId);
      if (existing !== undefined) {
        return {
          outcome:
            existing.idempotencyKey === idempotencyKey
              ? "replayed"
              : "conflict",
          record: existing,
        };
      }

      counter += 1;
      const record: ConsumptionRecord = {
        consumptionId: `CONS-${String(counter).padStart(4, "0")}`,
        batchId,
        idempotencyKey,
        receivedAt: now().toISOString(),
        components: components.map(({ code, actual }) => ({
          code,
          actual: { ...actual },
        })),
      };
      records.set(batchId, record);
      return { outcome: "created", record };
    },
    find: (batchId) => records.get(batchId),
    reset() {
      records.clear();
      counter = 0;
    },
  };
}
