import { createBatchStore, type BatchStore } from "./orgatex/batch-store";
import {
  createConsumptionStore,
  type ConsumptionStore,
} from "./orgatex/consumption-store";
import { createPrintStore, type PrintStore } from "./printer/print-store";
import { createScanStore, type ScanStore } from "./scanner/scan-store";
import {
  createScaleStore,
  type ScaleStore,
  type ScenarioTimer,
} from "./scales/scale-store";
import { createFaultStore, type FaultStore } from "./simulator/fault-store";

/** Everything the dummy OrgaTEX remembers. */
export interface OrgatexState {
  batches: BatchStore;
  consumptions: ConsumptionStore;
}

/** The scanner and the printer of the dummy services. */
export interface DevicesState {
  scanner: ScanStore;
  printer: PrintStore;
}

export interface DummyState {
  orgatex: OrgatexState;
  scales: ScaleStore;
  devices: DevicesState;
  /** The faults the presenter has injected. A fault makes its dummy unavailable. */
  faults: FaultStore;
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
  const devices: DevicesState = {
    scanner: createScanStore({ now }),
    printer: createPrintStore({ now }),
  };
  const faults = createFaultStore();

  return {
    orgatex,
    scales,
    devices,
    faults,
    reset() {
      orgatex.batches.reset();
      orgatex.consumptions.reset();
      scales.resetAll();
      devices.scanner.reset();
      devices.printer.reset();
      faults.reset();
    },
  };
}
