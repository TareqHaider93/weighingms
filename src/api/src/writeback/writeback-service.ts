import { AppError, isAppError } from "@weighingms/shared";
import type { Logger } from "pino";

import type { OrgatexWritePort } from "../orgatex/orgatex-write-port";
import type { OrgatexBatchState } from "../orgatex/orgatex-write-types";
import { idempotencyKeyFor } from "./idempotency-key";
import type { PendingWritebackRepository } from "./pending-writeback-repository";
import type { WritebackConfirmationRepository } from "./writeback-confirmation-repository";
import type {
  ConsumptionPosting,
  PendingWriteback,
  WritebackResult,
  WeighedComponent,
} from "./writeback-types";

/**
 * The station's side of the OrgaTEX boundary: it posts a weighing, keeps it when the outside
 * system is down, and retries it when the outside system comes back.
 *
 * The rule that shapes everything here: **the operator's work is never blocked by the outside
 * system.** A batch that was weighed is weighed. If the posting fails, the write-back becomes
 * PENDING and the reason is logged; it is not an exception that stops the batch.
 */

export interface WritebackService {
  /**
   * Posts one weighing to OrgaTEX and reports what happened.
   *
   * CONFIRMED only when the outside system answered with success. Anything else is PENDING, and
   * the posting is kept so it can be retried.
   */
  postConsumption(
    sessionId: string,
    posting: ConsumptionPosting,
  ): Promise<WritebackResult>;
  /**
   * Posts the pending write-back of a batch again, under the same key.
   *
   * A retry that fails leaves the write-back PENDING and keeps everything it needs.
   */
  retryPending(batchId: string): Promise<WritebackResult>;
  /**
   * Moves the outside system's state of a batch on.
   *
   * A batch that already has the requested state is not an error. A refused transition is, so the
   * caller knows the local state must not change.
   */
  updateBatchStatus(batchId: string, status: OrgatexBatchState): Promise<void>;
  /**
   * The write-back state of a batch, or null when the batch has no write-back at all.
   *
   * It is CONFIRMED for a batch the outside system took and PENDING for a batch it did not. A
   * confirmed write-back stays confirmed: the fact is remembered, so the summary can show it long
   * after the posting (FR-31, FR-33).
   */
  getWritebackState(batchId: string): Promise<WritebackResult | null>;
  /** Every batch with a pending write-back, oldest first. */
  listPending(): Promise<WritebackResult[]>;
}

export interface WritebackServiceDependencies {
  orgatex: OrgatexWritePort;
  pending: PendingWritebackRepository;
  /**
   * Where a confirmed write-back is remembered.
   *
   * It is a separate store from the pending one, because the pending store is emptied the moment
   * the outside system confirms. Without a place to remember the confirmation, the summary of a
   * confirmed batch would fall back to "no write-back" and report PENDING for a posting the outside
   * system accepted.
   */
  confirmations: WritebackConfirmationRepository;
  logger: Logger;
  clock: { now(): Date };
}

/** The reason a failure is written down with, in a form that can be read without OrgaTEX access. */
function describeFailure(error: unknown): string {
  if (isAppError(error)) {
    const reason = error.details["reason"];
    const detail = typeof reason === "string" ? `: ${reason}` : "";
    return `${error.code}${detail}`;
  }
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return "unknown failure";
}

export function createWritebackService({
  orgatex,
  pending,
  confirmations,
  logger,
  clock,
}: WritebackServiceDependencies): WritebackService {
  /**
   * Posts the weighing and turns the answer into a result.
   *
   * The failure is caught here, not passed on: the batch is already weighed, and a posting that
   * cannot be made right now is a pending write-back, not a failed batch.
   */
  async function post(
    sessionId: string,
    batchId: string,
    components: readonly WeighedComponent[],
    idempotencyKey: string,
  ): Promise<WritebackResult> {
    try {
      const result = await orgatex.postConsumption({
        batchId,
        components: components.map((component) => ({
          code: component.code,
          kind: component.kind,
          actual: component.actualMg,
        })),
        idempotencyKey,
      });
      const confirmedAt = clock.now();
      // The pending item goes, and the confirmation takes its place. The two are not the same fact:
      // the pending item is what a retry needs, and there is nothing to retry once the outside
      // system has taken the posting. The confirmation is what the summary reads, so a confirmed
      // batch still says CONFIRMED when the summary is read again later (FR-31, FR-33).
      await pending.remove(batchId);
      await confirmations.save({ batchId, idempotencyKey, confirmedAt });
      logger.info(
        {
          batchId,
          idempotencyKey,
          consumptionId: result.consumptionId,
          isReplay: result.isReplay,
        },
        "consumption written to OrgaTEX",
      );
      return {
        batchId,
        state: "CONFIRMED",
        confirmedAt,
        idempotencyKey,
      };
    } catch (error) {
      const reason = describeFailure(error);
      const failedAt = clock.now();
      const existing = await pending.findByBatchId(batchId);
      // A batch that was confirmed and is now failing again is pending again, and the old
      // confirmation is no longer true. The summary must not keep showing CONFIRMED for a posting
      // the outside system has just refused.
      await confirmations.remove(batchId);
      await pending.save({
        batchId,
        sessionId,
        components,
        idempotencyKey,
        failureReason: reason,
        failedAt,
        attempts: (existing?.attempts ?? 0) + 1,
      });
      // The log has to carry enough to diagnose the failure without access to OrgaTEX: the batch,
      // the key, the code and the reason the adapter gave.
      logger.error(
        {
          err: error,
          batchId,
          idempotencyKey,
          sessionId,
          code: isAppError(error) ? error.code : undefined,
          reason,
          componentCount: components.length,
          attempts: (existing?.attempts ?? 0) + 1,
        },
        "the consumption could not be written to OrgaTEX",
      );
      return {
        batchId,
        state: "PENDING",
        confirmedAt: null,
        idempotencyKey,
        failureReason: reason,
      };
    }
  }

  return {
    async postConsumption(sessionId, posting) {
      return post(
        sessionId,
        posting.batchId,
        posting.components,
        idempotencyKeyFor(sessionId, posting.batchId),
      );
    },

    async retryPending(batchId) {
      const stored = await pending.findByBatchId(batchId);
      if (!stored) {
        // There is nothing to retry: this is a failure, not an outcome, so it is a typed error.
        throw new AppError(
          "WRITEBACK_NOT_PENDING",
          "This batch has no pending write-back",
          { status: 404, details: { batchId } },
        );
      }
      // The retry repeats the stored posting under the stored key, so the outside system sees a
      // posting it already knows and creates no second record.
      return post(
        stored.sessionId,
        stored.batchId,
        stored.components,
        stored.idempotencyKey,
      );
    },

    async updateBatchStatus(batchId, status) {
      try {
        await orgatex.updateBatchStatus(batchId, status);
        logger.info({ batchId, status }, "the OrgaTEX batch status updated");
      } catch (error) {
        logger.error(
          {
            err: error,
            batchId,
            status,
            code: isAppError(error) ? error.code : undefined,
            reason: describeFailure(error),
          },
          "the OrgaTEX batch status could not be updated",
        );
        throw error;
      }
    },

    async getWritebackState(batchId) {
      // The pending item comes first: a batch that is pending is pending, whatever an earlier
      // confirmation said. The confirmation is only consulted when there is nothing pending, and
      // it is what keeps a confirmed batch from being reported as "no write-back" — which the
      // summary would show as PENDING for a posting the outside system accepted (FR-33).
      const stored = await pending.findByBatchId(batchId);
      if (stored) {
        return {
          batchId: stored.batchId,
          state: "PENDING",
          confirmedAt: null,
          idempotencyKey: stored.idempotencyKey,
          failureReason: stored.failureReason,
        };
      }
      const confirmed = await confirmations.findByBatchId(batchId);
      if (!confirmed) {
        return null;
      }
      return {
        batchId: confirmed.batchId,
        state: "CONFIRMED",
        confirmedAt: confirmed.confirmedAt,
        idempotencyKey: confirmed.idempotencyKey,
      };
    },

    async listPending() {
      const stored = await pending.list();
      return stored.map((item: PendingWriteback) => ({
        batchId: item.batchId,
        state: "PENDING" as const,
        confirmedAt: null,
        idempotencyKey: item.idempotencyKey,
        failureReason: item.failureReason,
      }));
    },
  };
}
