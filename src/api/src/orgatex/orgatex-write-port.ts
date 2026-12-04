import type { OrgatexPort } from "./orgatex-port";
import type {
  OrgatexBatchState,
  OrgatexConsumption,
  OrgatexConsumptionResult,
} from "./orgatex-write-types";

/**
 * The write side of the port, added beside the read side.
 *
 * `OrgatexPort` itself is untouched: bolt 011 promised its three read methods to unit 008's
 * bolt 017, which fakes the port in its tests. This interface extends that port with the two
 * write calls, so the read side and the write side can be faked separately and the existing
 * promises stand.
 *
 * Like the read side, it speaks business terms only: no wire format, no units, no status codes.
 * The adapter behind it may be replaced (the real OrgaTEX, the dummy, a fake) without any caller
 * changing.
 */
export interface OrgatexWritePort extends OrgatexPort {
  /**
   * Posts one consumption under its idempotency key.
   *
   * The same key posted twice creates no second record: the outside system replays the record it
   * already holds and answers `isReplay`.
   */
  postConsumption(
    consumption: OrgatexConsumption,
  ): Promise<OrgatexConsumptionResult>;
  /**
   * Advances the outside system's state of one batch.
   *
   * A batch that already has the requested state is not an error; the outside system decides which
   * transitions it allows.
   */
  updateBatchStatus(batchId: string, status: OrgatexBatchState): Promise<void>;
}
