import { createBatchStore, type BatchStore } from "./orgatex/batch-store";
import {
  createConsumptionStore,
  type ConsumptionStore,
} from "./orgatex/consumption-store";
import {
  createScaleStore,
  type ScaleStore,
  type ScenarioTimer,
} from "./scales/scale-store";

/** Everything the dummy OrgaTEX remembers. Later dummy systems (scales, scanner, printer) add their own part. */
export interface OrgatexState {
  batches: BatchStore;
  consumptions: ConsumptionStore;
}

/** The in-memory state of the dummy external systems. */
export interface DummyState {
  orgatex: OrgatexState;
  scales: ScaleStore;
  /** Returns all state to the seed, exactly as after a fresh start. */
  reset(): void;
}

export interface DummyStateOptions {
  /** The clock for record timestamps. Tests pass a fixed one. */
  now?: () => Date;
  /** The timer the scale scenarios run on. Tests pass one they drive by hand. */
  scaleTimer?: ScenarioTimer;
}

/** The in-memory state of the dummy services. A restart or a reset gives the same deterministic seed. */
export function createDummyState(options: DummyStateOptions = {}): DummyState {
  const now = options.now ?? (() => new Date());
  const orgatex: OrgatexState = {
    batches: createBatchStore(),
    consumptions: createConsumptionStore({ now }),
  };
  const scales = createScaleStore({
    now,
    ...(options.scaleTimer === undefined ? {} : { timer: options.scaleTimer }),
  });

  return {
    orgatex,
    scales,
    reset() {
      orgatex.batches.reset();
      orgatex.consumptions.reset();
      scales.resetAll();
    },
  };
}
