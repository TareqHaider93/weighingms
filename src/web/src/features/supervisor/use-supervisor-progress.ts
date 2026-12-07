import { useCallback, useEffect, useState } from "react";

import { ApiError, type ApiClient } from "../../api/api-client";
import {
  readSupervisorProgress,
  type SupervisorProgressBatch,
} from "../../api/supervision";

/**
 * The progress view's flow, kept out of the component.
 *
 * The screen decides nothing about the work. It reads the progress the API sends, shows the "n of N"
 * and the write-back's state exactly as they came, and reports the reason the API gave when the API
 * refused. **Every figure on the screen is the server's.**
 *
 * **The read happens once, on open, and again when the supervisor asks for a refresh.** It is not
 * polled: the API's progress route reads through the outside system on every call and holds
 * nothing, so the list cannot go stale on the server side, and a station terminal that is left on
 * all shift should not carry a second always-on timer.
 */

/** The failure the screen is showing, if any. */
export type SupervisorProgressError = "unavailable" | "failed" | "forbidden";

/** What the progress view shows and what it can do. */
export interface SupervisorProgressState {
  /** The batches, as the API last answered them. Empty before the first answer arrives. */
  readonly batches: readonly SupervisorProgressBatch[];
  /** Whether the progress has been read at least once. */
  readonly isLoaded: boolean;
  /** Whether a read is in flight. */
  readonly isWorking: boolean;
  /** The failure on screen, or null. */
  readonly error: SupervisorProgressError | null;
  /**
   * The reason behind the failure, when the API gave one.
   *
   * The API's own wording, so the screen and the refusal say the same thing.
   */
  readonly reason: string | null;
  /** Reads the progress now. */
  readonly refresh: () => Promise<void>;
}

/** The progress flow's dependencies. */
export interface UseSupervisorProgressOptions {
  readonly client: ApiClient;
  /**
   * Whether the read may be made at all.
   *
   * It is false for an operator, who is not offered the screen. The read is **not started** then —
   * not merely left unanswered — so an operator's session causes no call at all.
   */
  readonly isEnabled?: boolean;
}

/**
 * Why the API refused.
 *
 * A refusal with a reason is the API telling the supervisor what is wrong with the request, and
 * that reason is worth showing. A refusal without one gets the screen's own generic message.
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

/** What one read of the progress found. */
interface ProgressAnswer {
  /** The batches the API answered with, or none when the read failed. */
  readonly batches: readonly SupervisorProgressBatch[];
  /** The failure, or null when the read succeeded. */
  readonly error: SupervisorProgressError | null;
  /** The reason behind the failure, or null. */
  readonly reason: string | null;
}

/**
 * Reads the progress and says what it found.
 *
 * The read never throws: a failure is an answer, not an exception, because "the progress could not
 * be read" is a state the screen has to show rather than a fault to propagate.
 *
 * A **403** is its own case. It means the session was refused for its role, and the API's own
 * comment says the person is signed in and must not be confused with being signed out. The screen
 * shows a refusal and **signs nobody out**: the session is not the screen's to end.
 */
async function readProgress(client: ApiClient): Promise<ProgressAnswer> {
  try {
    const progress = await readSupervisorProgress(client);
    return { batches: progress.batches, error: null, reason: null };
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 403) {
      return { batches: [], error: "forbidden", reason: refusalReason(cause) };
    }
    return {
      batches: [],
      error:
        cause instanceof ApiError && cause.isUnreachable
          ? "unavailable"
          : "failed",
      reason: refusalReason(cause),
    };
  }
}

/**
 * Builds the progress flow.
 */
export function useSupervisorProgress({
  client,
  isEnabled = true,
}: UseSupervisorProgressOptions): SupervisorProgressState {
  const [batches, setBatches] = useState<readonly SupervisorProgressBatch[]>(
    [],
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<SupervisorProgressError | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  /**
   * Puts a read's answer on the screen.
   *
   * This is the one place that says what a read does to the screen, so the first read and the
   * supervisor's own refresh cannot drift apart.
   *
   * A failed read **clears the batches**: the supervisor must not be shown a list that may be out
   * of date, and a stale list is worse than an empty one.
   */
  const applyRead = useCallback((answer: ProgressAnswer): void => {
    setBatches(answer.batches);
    setIsLoaded(true);
    setError(answer.error);
    setReason(answer.reason);
  }, []);

  /**
   * Reads the progress now, showing that a read is in flight while it is.
   */
  const refresh = useCallback(async (): Promise<void> => {
    if (!isEnabled) {
      return;
    }
    setIsWorking(true);
    try {
      applyRead(await readProgress(client));
    } finally {
      setIsWorking(false);
    }
  }, [applyRead, client, isEnabled]);

  /**
   * The first read.
   *
   * It happens when the screen opens, so the supervisor does not have to ask for the progress to
   * see it.
   *
   * **It is not started at all when the screen is not enabled.** An operator's session causes no
   * call: the effect returns before the read is written out, so no request is ever made rather
   * than one being made and ignored.
   *
   * The read is written out here rather than called through `refresh`, because the effect's own body
   * must not set the screen's state synchronously. The answer is written only once it has arrived,
   * and the running flag keeps an answer that lands after the screen has gone from setting state on
   * a screen that is no longer there.
   */
  useEffect(() => {
    if (!isEnabled) {
      return;
    }

    let isRunning = true;

    const read = async (): Promise<void> => {
      const answer = await readProgress(client);
      if (!isRunning) {
        return;
      }
      applyRead(answer);
    };

    void read();

    return () => {
      isRunning = false;
    };
  }, [client, applyRead, isEnabled]);

  return {
    batches,
    isLoaded,
    isWorking,
    error,
    reason,
    refresh,
  };
}
