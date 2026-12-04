import { useCallback, useEffect, useMemo, useState } from "react";

import type { ApiClient } from "../../api/api-client";
import {
  attemptConfirmation,
  printTicket,
  readConfirmationGate,
  readPendingWritebacks,
  readScaleStatus,
  retryPrint,
  retryWriteback,
  type ConfirmationGate,
  type PrintResult,
  type ScaleStatus,
  type TicketSummary,
  type WritebackResult,
} from "../../api/device-failures";
import {
  composeFailureBanners,
  confirmationBanners,
  failureBannerForCode,
  printBanners,
  scaleBanners,
  writebackBanners,
} from "./degraded-states";
import type { FailureBanner } from "./banner-model";

/**
 * The failure states a screen holds, and the retries it offers.
 *
 * **The screen does not decide anything.** It asks the API for the scale's status, for the
 * confirmation gate, for the pending write-backs, and it renders what comes back. The retries are the
 * API's own retry routes, called under the API's own idempotency keys.
 *
 * **The states are read on a timer, and the timer is injected.** A scale can fall quiet between two
 * operator actions, and the operator has to be told within seconds rather than at the next press of a
 * key. The timer is injected so the test fires the read by hand: **no test waits, and none of them can
 * be flaky.**
 */

/** How often the failure states are read, in milliseconds. */
export const DEGRADED_STATES_POLL_MS = 2_000;

/** The timer the poll runs on. */
export interface DegradedTimer {
  /** Runs the callback every `intervalMs` and returns a handle to stop it with. */
  start(callback: () => void, intervalMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
}

/** The clock the states are read against. */
export interface DegradedClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** What the hook holds. */
export interface DegradedState {
  /** The scale's health, as the status route last answered it. */
  readonly scaleStatus: ScaleStatus | null;
  /** The confirmation gate, as the gate route last answered it. */
  readonly gate: ConfirmationGate | null;
  /** The write-back that is waiting, when one is. */
  readonly writeback: WritebackResult | null;
  /** The print attempt that failed, when one did. */
  readonly print: PrintResult | null;
  /** Whether the last read failed. */
  readonly isFailed: boolean;
  /** Whether a retry is in flight. */
  readonly isWorking: boolean;
  /** The banners, composed. Every failure is shown; none hides another. */
  readonly banners: readonly FailureBanner[];
  /** Whether the confirmation may go ahead, as the gate last answered it. */
  readonly canConfirm: boolean;
  /** Reads the states now, without waiting for the timer. */
  readonly refresh: () => Promise<void>;
  /** Reads the pending write-backs now, without waiting for anything. */
  readonly refreshWriteback: () => Promise<void>;
  /** Retries the pending write-back. */
  readonly retryWriteback: () => Promise<void>;
  /** Prints the ticket for the first time. */
  readonly printTicket: () => Promise<void>;
  /** Prints the ticket again. */
  readonly retryPrint: () => Promise<void>;
  /** Attempts the confirmation and reads the verdict. */
  readonly confirm: () => Promise<void>;
}

export interface UseDegradedStatesOptions {
  /** The API the states are read from. */
  readonly client: ApiClient;
  /** The scale the states are read for. When it is null, no scale is being weighed. */
  readonly scaleId: string | null;
  /** The batch the write-back and the print belong to. */
  readonly batchId?: string | null;
  /**
   * The summary the ticket is printed from.
   *
   * **It is needed only to print for the first time.** A retry repeats the stored job and needs
   * nothing but the batch id, so a screen that is only retrying never has one.
   */
  readonly ticketSummary?: TicketSummary | null;
  /** The timer the poll runs on. */
  readonly timer?: DegradedTimer;
  /** How often the poll runs, in milliseconds. */
  readonly pollIntervalMs?: number;
  /** Whether the poll is running. It does not run when there is no scale. */
  readonly isActive?: boolean;
}

/**
 * Reads the failure states and keeps them fresh.
 *
 * **A read that fails keeps the last known states and marks the read as failed.** A scale that has just
 * gone quiet has not yet been noticed by the station, and a screen that blanked would hide a working
 * scale behind a failure.
 */
export function useDegradedStates({
  client,
  scaleId,
  batchId = null,
  ticketSummary = null,
  timer,
  pollIntervalMs = DEGRADED_STATES_POLL_MS,
  isActive = true,
}: UseDegradedStatesOptions): DegradedState {
  const [scaleStatus, setScaleStatus] = useState<ScaleStatus | null>(null);
  const [gate, setGate] = useState<ConfirmationGate | null>(null);
  const [writeback, setWriteback] = useState<WritebackResult | null>(null);
  const [print, setPrint] = useState<PrintResult | null>(null);
  const [isFailed, setIsFailed] = useState(false);
  const [isWorking, setIsWorking] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    if (scaleId === null) {
      return;
    }
    try {
      const status = await readScaleStatus(client, scaleId);
      const gateAnswer = await readConfirmationGate(client, scaleId);
      setScaleStatus(status);
      setGate(gateAnswer);
      setIsFailed(false);
    } catch {
      // **The last known states are kept.** A scale that has just gone quiet has not yet been noticed
      // by the station, and a screen that blanked the reading would hide a working scale behind a
      // failure. The failure is a banner of its own, and it is **added to** the stack rather than
      // replacing it: a scale that has gone quiet and a printer that is down are two facts, and the
      // operator needs both.
      setIsFailed(true);
    }
  }, [client, scaleId]);

  /**
   * Reads the write-backs that are waiting.
   *
   * **This is a read of its own, and it is not part of the poll.** The pending list is the station's
   * own record of what it could not post, and it survives the scale's silence: a batch whose posting
   * is waiting is waiting whatever the scale is doing. So it is read when the caller asks for it —
   * after a weighing completes, and again after a retry.
   */
  const refreshWriteback = useCallback(async (): Promise<void> => {
    if (batchId === null) {
      return;
    }
    try {
      const pending = await readPendingWritebacks(client);
      setWriteback(pending.find((item) => item.batchId === batchId) ?? null);
    } catch {
      // **The last known write-back is kept.** The write-back is an outcome the API reported with a
      // `200`; losing the read of it must not turn a pending posting into a red failure.
    }
  }, [client, batchId]);

  useEffect(() => {
    if (!isActive || scaleId === null || timer === undefined) {
      return;
    }

    let isRunning = true;

    const poll = async (): Promise<void> => {
      if (!isRunning) {
        return;
      }
      await refresh();
    };

    void poll();
    const handle = timer.start(() => {
      void poll();
    }, pollIntervalMs);

    return () => {
      isRunning = false;
      timer.stop(handle);
    };
  }, [client, scaleId, timer, pollIntervalMs, isActive, refresh]);

  /**
   * Retries the pending write-back.
   *
   * The retry repeats the stored posting under the stored idempotency key, so the outside system sees a
   * posting it already knows and no second record appears.
   */
  const retryWritebackAction = useCallback(async (): Promise<void> => {
    if (batchId === null) {
      return;
    }
    setIsWorking(true);
    try {
      const result = await retryWriteback(client, batchId);
      setWriteback(result);
    } catch {
      // **The retry's own failure leaves the state as it was.** The batch may have nothing pending,
      // and the operator has to be told rather than left with a spinner; the banner for that is
      // raised by the screen that called this, from the error's code.
    } finally {
      setIsWorking(false);
    }
  }, [client, batchId]);

  /** Prints the ticket again, under the same idempotency key. */
  const retryPrintAction = useCallback(async (): Promise<void> => {
    if (batchId === null) {
      return;
    }
    setIsWorking(true);
    try {
      const result = await retryPrint(client, batchId);
      setPrint(result);
    } catch {
      // The retry's own failure leaves the state as it was, for the same reason as the write-back's.
    } finally {
      setIsWorking(false);
    }
  }, [client, batchId]);

  /**
   * Prints the ticket for the first time.
   *
   * **A printer that is down is an outcome, not a failed call.** The API answers `200` with
   * `state: "FAILED"`, so the print is recorded, the banner is raised and the operator is offered the
   * retry — the batch stays weighed.
   */
  const printAction = useCallback(async (): Promise<void> => {
    if (ticketSummary === null) {
      return;
    }
    setIsWorking(true);
    try {
      const result = await printTicket(client, ticketSummary);
      setPrint(result);
    } catch {
      // The print's own failure leaves the state as it was, for the same reason as the write-back's.
    } finally {
      setIsWorking(false);
    }
  }, [client, ticketSummary]);

  /**
   * Attempts the confirmation and reads the verdict.
   *
   * The attempt is refused with **every** condition that is missing, so the banners after a refused
   * attempt name all of them.
   */
  const confirm = useCallback(async (): Promise<void> => {
    if (scaleId === null) {
      return;
    }
    setIsWorking(true);
    try {
      const verdict = await attemptConfirmation(client, scaleId);
      setGate(verdict);
    } catch {
      // **A refused attempt leaves the gate as it was.** The gate's own reasons are what the banners
      // are built from, and a failed attempt is not a verdict.
    } finally {
      setIsWorking(false);
    }
  }, [client, scaleId]);

  const banners = useMemo(
    () =>
      composeFailureBanners([
        scaleBanners(scaleStatus),
        confirmationBanners(gate),
        writebackBanners(writeback),
        printBanners(print),
        isFailed ? failureBannerForCode("STATION_UNREACHABLE") : [],
      ]),
    [scaleStatus, gate, writeback, print, isFailed],
  );

  return {
    scaleStatus,
    gate,
    writeback,
    print,
    isFailed,
    isWorking,
    banners,
    canConfirm: gate?.canConfirm === true,
    refresh,
    refreshWriteback,
    retryWriteback: retryWritebackAction,
    printTicket: printAction,
    retryPrint: retryPrintAction,
    confirm,
  };
}
