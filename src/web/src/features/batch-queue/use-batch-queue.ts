import { useCallback, useEffect, useState } from "react";

import {
  readBatchQueue,
  selectBatch as selectBatchRequest,
  selectBatchByCode,
  type BatchQueueEntry,
  type BatchSelection,
} from "../../api/batch-queue";
import { ApiError, type ApiClient } from "../../api/api-client";
import { readScans, type ScanEvent } from "../../api/scanner";
import { createRealTimer, type Timer } from "../app-shell/timer";

/**
 * The batch queue screen's logic, kept out of the component.
 *
 * Everything the screen can do lives here: the read of the queue, the choice of a row, the scan of a
 * card, and the failures each of them can end in. Keeping it here means all of it is testable
 * without a DOM, and the component is left with nothing but the rendering.
 *
 * **The screen decides nothing about the work.** It reads the queue and shows what the API says,
 * it asks the API to select a batch and reports what came back, and it reports the reason the API
 * gave when the API refused. The eligibility rule — which batch may be started — is the server's,
 * and the reason on a disabled row is the server's own wording.
 */

/** How often the scanner is read for a batch card, in milliseconds. */
export const BATCH_SCAN_POLL_MS = 2_000;

/** The failure the screen is showing, if any. */
export type QueueError = "unavailable" | "refused" | "failed";

/** What the queue screen shows and what it can do. */
export interface BatchQueueState {
  /** The rows, as the API last answered them. Empty before the first answer arrives. */
  readonly rows: readonly BatchQueueEntry[];
  /** Whether the queue has been read at least once. */
  readonly isLoaded: boolean;
  /** Whether a read or a selection is in flight. */
  readonly isWorking: boolean;
  /** The failure on screen, or null. */
  readonly error: QueueError | null;
  /**
   * The reason behind the failure, when the API gave one.
   *
   * A refused selection carries the reason the operator needs — "Not released" — and that wording is
   * the API's own, so the row and the refusal say the same thing.
   */
  readonly reason: string | null;
  /** Reads the queue now. */
  readonly refresh: () => Promise<void>;
  /** Chooses a batch by touching its row. */
  readonly chooseBatch: (batchId: string) => Promise<void>;
  /** Chooses a batch by the code on its card. */
  readonly chooseByCode: (code: string) => Promise<void>;
  /**
   * Opens a finished batch for a review.
   *
   * It is a read and not a selection: the batch's stored summary is opened, and nothing may be
   * weighed from it.
   */
  readonly reviewBatch: (batchId: string) => void;
  /** The selection that was made, or null. */
  readonly selection: BatchSelection | null;
  /** Called when a batch has been chosen, so the app can show the weighing screen. */
  readonly onSelected: (selection: BatchSelection) => void;
  /**
   * Called when a finished batch is opened for a review.
   *
   * It is added beside the other callback and changes nothing about it: a batch that may be started
   * is still chosen, and a batch that has already been weighed is opened for a **read** instead. The
   * rule that says which is which is still the API's — the queue reads `selectable`, not the status.
   */
  readonly onReview: (batchId: string) => void;
}

/** The queue flow's dependencies. */
export interface UseBatchQueueOptions {
  readonly client: ApiClient;
  /**
   * What to do when a batch has been chosen.
   *
   * It is called with the selection the API made, so the caller can put the batch into the session
   * and show the weighing screen without a second call.
   */
  readonly onSelected?: (selection: BatchSelection) => void;
  /**
   * What to do when a finished batch is opened for a review.
   *
   * It is called with the batch's id, and the review is a **read**: the batch is not selected and
   * nothing is weighed from it.
   */
  readonly onReview?: (batchId: string) => void;
  /** The timer the scanner is read on. */
  readonly timer?: Timer;
  /** How often the scanner is read, in milliseconds. */
  readonly scanPollIntervalMs?: number;
}

/**
 * The batch card scans in a read of the scanner.
 *
 * Only a batch card is a batch card. A dyestuff barcode or a container tag is another unit's
 * business, and taking one as a batch would select the wrong work.
 */
function batchCardScans(scans: readonly ScanEvent[]): string[] {
  return scans
    .filter((scan) => scan.type === "BATCH_CARD")
    .map((scan) => scan.code.trim())
    .filter((code) => code !== "");
}

/**
 * Why the API refused.
 *
 * A refusal with a reason is the API telling the operator what is wrong with the batch they named,
 * and that reason is worth showing. A refusal without one gets the screen's own generic message.
 */
function refusalReason(cause: unknown): string | null {
  if (cause instanceof ApiError) {
    const reason = cause.details["reason"];
    if (typeof reason === "string" && reason !== "") {
      return reason;
    }
  }
  return null;
}

/** What one read of the queue found. */
export interface QueueAnswer {
  /** The rows the API answered with, or none when the read failed. */
  readonly rows: readonly BatchQueueEntry[];
  /** The failure, or null when the read succeeded. */
  readonly error: QueueError | null;
}

/**
 * Reads the queue and says what it found.
 *
 * The read never throws: a failure is an answer, not an exception, because "the queue could not be
 * read" is a state the screen has to show rather than a fault to propagate.
 */
async function readQueue(client: ApiClient): Promise<QueueAnswer> {
  try {
    const queue = await readBatchQueue(client);
    return { rows: queue.batches, error: null };
  } catch (cause) {
    return {
      rows: [],
      error:
        cause instanceof ApiError && cause.isUnreachable
          ? "unavailable"
          : "failed",
    };
  }
}

/**
 * Builds the batch queue flow.
 *
 * The queue is read once when the screen opens and again when the operator asks for a refresh. It
 * is not polled: the API's queue route reads through the outside system on every call and holds
 * nothing, so the list cannot go stale on the server side, and a station terminal that is left on
 * all shift should not carry a second always-on timer.
 *
 * The **scanner**, on the other hand, is polled. A card is read at the device and the station has
 * to ask for it, and the same two-second cadence the badge prompt and the status strip use is
 * enough. The timer is injected, so the test fires the poll by hand: no test waits, and no test can
 * be flaky because of how fast the machine is.
 */
export function useBatchQueue({
  client,
  onSelected,
  onReview,
  timer = createRealTimer(),
  scanPollIntervalMs = BATCH_SCAN_POLL_MS,
}: UseBatchQueueOptions): BatchQueueState {
  const [rows, setRows] = useState<readonly BatchQueueEntry[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<QueueError | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [selection, setSelection] = useState<BatchSelection | null>(null);

  /**
   * Puts a read's answer on the screen.
   *
   * This is the one place that says what a read does to the screen, so the first read and the
   * operator's own refresh cannot drift apart.
   *
   * A failed read **clears the rows**: the story's edge case says an unreachable API shows an error
   * and no stale rows, and the API's own queue service says the same thing — the operator must not
   * be shown a list that the outside system may have changed.
   */
  const applyRead = useCallback((answer: QueueAnswer): void => {
    setRows(answer.rows);
    setIsLoaded(true);
    setError(answer.error);
    setReason(null);
  }, []);

  /**
   * Reads the queue now, showing that a read is in flight while it is.
   *
   * The operator's own refresh goes through here, so the key is held while the queue is read.
   */
  const refresh = useCallback(async (): Promise<void> => {
    setIsWorking(true);
    try {
      applyRead(await readQueue(client));
    } finally {
      setIsWorking(false);
    }
  }, [applyRead, client]);

  /**
   * Chooses a batch, by whatever route the operator took.
   *
   * The two routes answer with the same body and the same failures, so they share one path: the
   * selection is made, the batch goes into the session through the caller, and the screen says
   * nothing about which route was taken.
   */
  const choose = useCallback(
    async (request: () => Promise<BatchSelection>): Promise<void> => {
      setIsWorking(true);
      setError(null);
      setReason(null);
      try {
        const made = await request();
        setSelection(made);
        onSelected?.(made);
      } catch (cause) {
        setError(
          cause instanceof ApiError && cause.isUnreachable
            ? "unavailable"
            : "refused",
        );
        setReason(refusalReason(cause));
      } finally {
        setIsWorking(false);
      }
    },
    [onSelected],
  );

  const chooseBatch = useCallback(
    async (batchId: string): Promise<void> => {
      await choose(() => selectBatchRequest(client, batchId));
    },
    [client, choose],
  );

  const chooseByCode = useCallback(
    async (code: string): Promise<void> => {
      await choose(() => selectBatchByCode(client, code));
    },
    [client, choose],
  );

  /**
   * Opens a finished batch for a review.
   *
   * A `WEIGHED` batch is **not selectable** — the API's own eligibility rule refuses it, and it is
   * right to refuse it, because nothing may be weighed from a finished batch. The review is
   * therefore a **read**: the batch's stored summary is opened, and the completion view shows it
   * without a single weighing control.
   *
   * No request is made here. The review screen reads the summary itself, so the queue's own reads
   * stay exactly what they were.
   */
  const reviewBatch = useCallback(
    (batchId: string): void => {
      onReview?.(batchId);
    },
    [onReview],
  );

  /**
   * The first read.
   *
   * It happens when the screen opens, so the operator does not have to ask for the queue to see it.
   *
   * The read is written out here rather than called through `refresh`, because the effect's own
   * body must not set the screen's state synchronously. The answer is written only once it has
   * arrived, and the running flag keeps an answer that lands after the screen has gone from setting
   * state on a screen that is no longer there.
   */
  useEffect(() => {
    let isRunning = true;

    const read = async (): Promise<void> => {
      const answer = await readQueue(client);
      if (!isRunning) {
        return;
      }
      applyRead(answer);
    };

    void read();

    return () => {
      isRunning = false;
    };
  }, [client, applyRead]);

  /**
   * The scan poll.
   *
   * The loop lives here rather than in the component so that the choice it makes goes through the
   * same path a touch does. The loop keeps its own running flag, so an answer that arrives after the
   * screen has gone does not set state on a screen that is no longer there.
   */
  useEffect(() => {
    let isRunning = true;

    const poll = async (): Promise<void> => {
      let read: { scans: readonly ScanEvent[] };
      try {
        read = await readScans(client);
      } catch {
        // The scanner could not be read. The operator can still touch a row, so this is not an
        // error the screen puts in front of them.
        return;
      }
      if (!isRunning) {
        return;
      }
      const cards = batchCardScans(read.scans);
      const first = cards[0];
      if (first === undefined) {
        return;
      }
      await chooseByCode(first);
    };

    const handle = timer.start(() => {
      void poll();
    }, scanPollIntervalMs);

    return () => {
      isRunning = false;
      timer.stop(handle);
    };
  }, [client, timer, scanPollIntervalMs, chooseByCode]);

  return {
    rows,
    isLoaded,
    isWorking,
    error,
    reason,
    refresh,
    chooseBatch,
    chooseByCode,
    reviewBatch,
    selection,
    onSelected: onSelected ?? (() => undefined),
    onReview: onReview ?? (() => undefined),
  };
}
