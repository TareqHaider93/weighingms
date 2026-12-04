import { createBatchStore, type BatchStore } from "./orgatex/batch-store";
import {
  createConsumptionStore,
  type ConsumptionStore,
} from "./orgatex/consumption-store";
import { createPrintStore, type PrintStore } from "./printer/print-store";
import { createScanStore, type ScanStore } from "./scanner/scan-store";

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
  devices: DevicesState;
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
  const devices: DevicesState = {
    scanner: createScanStore({ now }),
    printer: createPrintStore({ now }),
  };

  return {
    orgatex,
    devices,
    reset() {
      orgatex.batches.reset();
      orgatex.consumptions.reset();
      devices.scanner.reset();
      devices.printer.reset();
    },
  };
}
