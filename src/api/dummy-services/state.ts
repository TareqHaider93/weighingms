import { createBatchStore, type BatchStore } from "./orgatex/batch-store";
import {
  createConsumptionStore,
  type ConsumptionStore,
} from "./orgatex/consumption-store";

/** Everything the dummy OrgaTEX remembers. Later dummy systems (scales, scanner, printer) add their own part. */
export interface OrgatexState {
  batches: BatchStore;
  consumptions: ConsumptionStore;
}

export interface DummyState {
  orgatex: OrgatexState;
  /** Returns all state to the seed, exactly as after a fresh start. */
  reset(): void;
}

export interface DummyStateOptions {
  /** The clock for record timestamps. Tests pass a fixed one. */
  now?: () => Date;
}

/** The in-memory state of the dummy services. A restart or a reset gives the same deterministic seed. */
export function createDummyState(options: DummyStateOptions = {}): DummyState {
  const now = options.now ?? (() => new Date());
  const orgatex: OrgatexState = {
    batches: createBatchStore(),
    consumptions: createConsumptionStore({ now }),
  };

  return {
    orgatex,
    reset() {
      orgatex.batches.reset();
      orgatex.consumptions.reset();
    },
  };
}
