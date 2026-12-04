import {
  FAULT_TARGETS,
  type FaultRequest,
  type FaultTarget,
} from "./fault-target";

/** A fault that is currently active on a dummy. */
export type Fault = FaultRequest;

export interface FaultStore {
  /** Injects a fault on a target. A second fault on the same target replaces the first. */
  inject(fault: FaultRequest): Fault;
  /** Clears the fault on a target. A target without a fault is left alone. */
  clear(target: FaultTarget): void;
  /** The fault on a target, if it has one. */
  find(target: FaultTarget): Fault | undefined;
  /** The active faults, in a fixed target order. */
  list(): Fault[];
  /** False while the target has an active fault. */
  isAvailable(target: FaultTarget): boolean;
  /** Forgets every fault. */
  reset(): void;
}

/**
 * The injected faults, one per dummy. A fault makes its dummy unavailable until it is cleared, and
 * the faults of different dummies do not touch one another: the presenter can take the OrgaTEX
 * down and the printer down at the same time and then bring one of them back.
 */
export function createFaultStore(): FaultStore {
  const faults = new Map<FaultTarget, Fault>();

  return {
    inject(fault) {
      const stored: Fault = {
        target: fault.target,
        kind: fault.kind,
        message: fault.message,
      };
      faults.set(fault.target, stored);
      return stored;
    },
    clear(target) {
      faults.delete(target);
    },
    find: (target) => faults.get(target),
    list() {
      return FAULT_TARGETS.flatMap((target) => {
        const fault = faults.get(target);
        return fault === undefined ? [] : [fault];
      });
    },
    isAvailable: (target) => !faults.has(target),
    reset() {
      faults.clear();
    },
  };
}
