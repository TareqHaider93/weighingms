import { useCallback, useEffect, useState } from "react";

import {
  printTicket,
  readBatchPrintJobs,
  readBatchSummary,
  reprintTicket,
  retryWriteback as requestWritebackRetry,
  type CompletionSummary,
  type PrintResult,
} from "../../api/completion";
import { ApiError, type ApiClient } from "../../api/api-client";
import { useText } from "../../text/use-text";
import { ticketOfBatch } from "./ticket-from-job";

/**
 * The completion screen's logic, kept out of the component.
 *
 * Everything the screen can do lives here: the read of the summary, the print, the reprint, the
 * write-back's retry, and the failure each of them can end in. Keeping it here means all of it is
 * testable without a DOM, and the component is left with nothing but the rendering.
 *
 * **The screen re-derives nothing.** The summary is the API's read model over the stored weighing
 * records, so the components, the total, the elapsed time and the "all within tolerance" answer are
 * all read from it and shown as they came. This hook never adds the components up and never works
 * the tolerance answer out for itself.
 *
 * **The screen is a reader.** The only writes it makes are the print and the write-back's retry,
 * and both of them are the story's own acts. Nothing here weighs anything.
 */

/** The failure the screen is showing, if any. */
export type CompletionError = "unavailable" | "failed";

/**
 * The failure of a **write** the screen offered, if any.
 *
 * It is separate from the read's failure on purpose. A read that fails means the summary is not
 * available; a write that fails means the summary is on the screen and the write did not happen.
 * One error for both would tell the operator that a summary he is looking at could not be read.
 */
export type CompletionWriteError = "unavailable" | "failed";

/** What the completion screen shows and what it can do. */
export interface CompletionState {
  /** The summary, as the API last answered it. Null before the answer arrives. */
  readonly summary: CompletionSummary | null;
  /** Whether the summary has been read at least once. */
  readonly isLoaded: boolean;
  /** Whether a request is in flight. */
  readonly isWorking: boolean;
  /** The failure on screen, or null. */
  readonly error: CompletionError | null;
  /**
   * The failure of the last write the screen offered, or null.
   *
   * It is a separate thing from `error`, because a failed write does not take the summary away:
   * the batch is still weighed and still shown, and only the act that failed is reported.
   */
  readonly writeError: CompletionWriteError | null;
  /**
   * The ticket the printer was last sent, or null.
   *
   * It is the API's own ticket — the one the printer received — so the preview shows what was
   * printed rather than a second copy the screen made up.
   *
   * It is read from the batch's print jobs when the screen opens, so a ticket that was printed
   * before the operator arrived is still shown. Before the read lands it is null, and the preview
   * says the ticket is not printed yet.
   */
  readonly ticket: PrintResult["ticket"] | null;
  /** The state of the last print, or null. */
  readonly printState: "PRINTED" | "FAILED" | null;
  /** Why the last print failed, when it did. */
  readonly printFailure: string | null;
  /** The time the printer printed, when it did. */
  readonly printedAt: string | null;
  /** Reads the summary again. */
  readonly refresh: () => Promise<void>;
  /** Prints the ticket, or prints a failed print again. */
  readonly print: () => Promise<void>;
  /** Prints a replacement for a ticket that was lost. */
  readonly reprint: () => Promise<void>;
  /** Retries a pending write-back. */
  readonly retryWriteback: () => Promise<void>;
}

/** The completion flow's dependencies. */
export interface UseCompletionOptions {
  /** The API the summary is read from. */
  readonly client: ApiClient;
  /** The batch the screen is showing. */
  readonly batchId: string;
}

/**
 * Whether a failure means the station could not be reached, or that it refused.
 *
 * They are different problems for the operator: an unreachable station is about the station, and a
 * refusal is about the batch they named.
 */
function failureOf(cause: unknown): CompletionError {
  return cause instanceof ApiError && cause.isUnreachable
    ? "unavailable"
    : "failed";
}

/**
 * The completion flow.
 *
 * The summary is read once when the screen opens, and again when the operator asks for a refresh.
 * It is not polled: the summary is read from the stored records, so it cannot go stale on the
 * server side, and a station terminal that is left on all shift should not carry an always-on timer
 * for it.
 */
export function useCompletion({
  client,
  batchId,
}: UseCompletionOptions): CompletionState {
  // The ticket's status line is the label's own words, so the reader is needed to build it.
  const text = useText();
  const [summary, setSummary] = useState<CompletionSummary | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<CompletionError | null>(null);
  const [writeError, setWriteError] = useState<CompletionWriteError | null>(
    null,
  );
  const [ticket, setTicket] = useState<PrintResult["ticket"] | null>(null);
  const [printState, setPrintState] = useState<"PRINTED" | "FAILED" | null>(
    null,
  );
  const [printFailure, setPrintFailure] = useState<string | null>(null);
  const [printedAt, setPrintedAt] = useState<string | null>(null);

  /**
   * Puts a read's answer on the screen.
   *
   * This is the one place that says what a read does to the screen, so the first read and the
   * operator's own refresh cannot drift apart.
   */
  const applyRead = useCallback((read: CompletionSummary | null): void => {
    setSummary(read);
    setIsLoaded(true);
    setError(read === null ? "failed" : null);
  }, []);

  /**
   * Reads the summary now, showing that a read is in flight while it is.
   *
   * The ticket is read again with it, so a refresh picks up a ticket that was printed in the
   * meantime. A failure to read the jobs leaves the preview as it was: the refresh is about the
   * summary, and the preview is not worth failing it for.
   */
  const refresh = useCallback(async (): Promise<void> => {
    setIsWorking(true);
    try {
      applyRead(await readBatchSummary(client, batchId));
      try {
        const jobs = await readBatchPrintJobs(client, batchId);
        setTicket(ticketOfBatch(jobs.printJobs, text));
      } catch {
        // The preview stays as it was.
      }
    } catch (cause) {
      applyRead(null);
      setError(failureOf(cause));
    } finally {
      setIsWorking(false);
    }
  }, [applyRead, batchId, client, text]);

  /**
   * The first read.
   *
   * It happens when the screen opens, so the operator does not have to ask for the summary to see
   * it. The answer is written only once it has arrived, and the running flag keeps an answer that
   * lands after the screen has gone from setting state on a screen that is no longer there.
   *
   * **The ticket is read separately, and a failure to read it does not fail the screen.** The
   * summary is the fact the operator needs; the ticket is a preview beside it. A station that
   * cannot answer "what jobs did this batch have" can still answer "what was weighed", and a
   * summary that vanished because a preview could not be read would be a worse answer than no
   * preview at all.
   */
  useEffect(() => {
    let isRunning = true;

    const read = async (): Promise<void> => {
      let answer: CompletionSummary | null = null;
      let failure: CompletionError | null = null;
      try {
        answer = await readBatchSummary(client, batchId);
      } catch (cause) {
        failure = failureOf(cause);
      }
      if (!isRunning) {
        return;
      }
      applyRead(answer);
      setError(failure);
    };

    const readTicket = async (): Promise<void> => {
      try {
        const jobs = await readBatchPrintJobs(client, batchId);
        if (!isRunning) {
          return;
        }
        setTicket(ticketOfBatch(jobs.printJobs, text));
      } catch {
        // The preview stays empty. The summary is what the operator acts on, and a missing preview
        // must not take the summary down with it.
      }
    };

    void read();
    void readTicket();

    return () => {
      isRunning = false;
    };
  }, [client, batchId, applyRead, text]);

  /**
   * Runs a write that the screen offers.
   *
   * A failure is a state the screen has to show, not a fault to propagate: a printer that is down
   * leaves the batch weighed, and the operator has to be told that.
   *
   * **The failure is a write failure, not a read failure.** The summary is on the screen and stays
   * there: a printer that could not print did not take the weighing away. Reporting it as a failed
   * read would tell the operator that a summary he is looking at could not be read.
   */
  const run = useCallback(async (act: () => Promise<void>): Promise<void> => {
    setIsWorking(true);
    try {
      await act();
    } catch (cause) {
      setWriteError(failureOf(cause));
    } finally {
      setIsWorking(false);
    }
  }, []);

  /**
   * Prints the ticket.
   *
   * The route is idempotent under the session's own key, so a double press is one print job: a job
   * that already printed is returned as it is, and a job that failed is printed again.
   */
  const print = useCallback(async (): Promise<void> => {
    await run(async () => {
      const result = await printTicket(client, batchId);
      setTicket(result.ticket);
      setPrintState(result.state);
      setPrintFailure(result.failureReason ?? null);
      setPrintedAt(result.printedAt ?? null);
      setWriteError(null);
    });
  }, [batchId, client, run]);

  /**
   * Prints a replacement for a ticket that was lost.
   *
   * A reprint is its own job and carries the reprint marker, so a replacement can never be mistaken
   * for the original on the container.
   */
  const reprint = useCallback(async (): Promise<void> => {
    await run(async () => {
      const result = await reprintTicket(client, batchId);
      setTicket(result.ticket);
      setPrintState(result.state);
      setPrintFailure(result.failureReason ?? null);
      setPrintedAt(result.printedAt ?? null);
      setWriteError(null);
    });
  }, [batchId, client, run]);

  /**
   * Retries a pending write-back.
   *
   * The retry repeats the stored posting under the stored key, so the outside system sees a posting
   * it already knows and creates no second record.
   */
  const retryWriteback = useCallback(async (): Promise<void> => {
    await run(async () => {
      const result = await requestWritebackRetry(client, batchId);
      setSummary((current) =>
        current === null
          ? current
          : {
              ...current,
              writeback: {
                state: result.state,
                confirmedAt: result.confirmedAt,
                failureReason: result.failureReason ?? null,
              },
            },
      );
      setWriteError(null);
    });
  }, [batchId, client, run]);

  return {
    summary,
    isLoaded,
    isWorking,
    error,
    writeError,
    ticket,
    printState,
    printFailure,
    printedAt,
    refresh,
    print,
    reprint,
    retryWriteback,
  };
}
