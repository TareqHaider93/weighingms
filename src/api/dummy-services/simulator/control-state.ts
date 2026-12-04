import type { DummyState } from "../state";

import type { FaultStore } from "./fault-store";
import type { FaultTarget } from "./fault-target";

/**
 * The parts of the dummy state the control API drives. Keeping them in one place lets the router
 * read the whole panel state without knowing how the dummies are wired together.
 */
export interface ControlState {
  faults: FaultStore;
  scales: DummyState["scales"];
  orgatex: DummyState["orgatex"];
  devices: DummyState["devices"];
}

/**
 * Applies a fault to the dummy it names. A scale fault is a disconnection: the scale already had
 * that concept, and story 004 of unit 006 reads it. The other three dummies gain an availability
 * flag, because they had none.
 */
export function applyFault(
  state: ControlState,
  target: FaultTarget,
  isAvailable: boolean,
): void {
  switch (target) {
    case "scale":
      for (const scale of state.scales.list()) {
        state.scales.setConnected(scale.scaleId, isAvailable);
      }
      return;
    case "orgatex":
      state.orgatex.batches.setAvailable(isAvailable);
      return;
    case "scanner":
      state.devices.scanner.setAvailable(isAvailable);
      return;
    case "printer":
      state.devices.printer.setAvailable(isAvailable);
      return;
  }
}
