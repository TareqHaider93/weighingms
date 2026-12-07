import { useStationClient, useScreenSwitcher } from "../../App";
import type { ApiClient } from "../../api/api-client";
import type { BatchSelection } from "../../api/batch-queue";
import { useSession } from "../../session/session-context";
import { useText } from "../../text/use-text";
import { createRealTimer, type Timer } from "../app-shell/timer";
import { BatchQueueTable } from "./BatchQueueTable";
import { useBatchQueue } from "./use-batch-queue";

/** The name the weighing screen is known by in the route table. */
export const WEIGHING_SCREEN = "weigh";

/** The name the completion screen is known by in the route table. */
export const COMPLETION_SCREEN = "completion";

export interface BatchQueueScreenProps {
  /**
   * The API the queue is read from.
   *
   * It is optional: a screen that is given as an element in the route table reads the client from
   * the app instead, so the route table can stay a table of elements.
   */
  readonly client?: ApiClient;
  /**
   * What to do when a batch has been chosen.
   *
   * The caller puts the batch into the session — so the header shows it — and shows the weighing
   * screen. The queue screen itself does not know what the weighing screen is.
   */
  readonly onSelected?: (selection: BatchSelection) => void;
  /**
   * What to do when a finished batch is opened for a review.
   *
   * It is added beside the other callback and changes nothing about it. The review is a **read** of
   * the batch's stored summary, and it opens the completion view — the same view the operator sees
   * when a batch of their own is completed.
   */
  readonly onReview?: (batchId: string) => void;
  /** The timer the scanner is read on. */
  readonly timer?: Timer;
  /** How often the scanner is read, in milliseconds. */
  readonly scanPollIntervalMs?: number;
}

/**
 * The batch queue screen: the operator's work list.
 *
 * The screen shows the batches the outside system knows, with the reason on every row the operator
 * may not touch, and a scan prompt for the batch card. It carries **no batch data of its own** —
 * every row came from the API, and a failed read leaves no rows behind rather than a stale list.
 *
 * The screen **decides nothing about the work**. Whether a batch may be started is the server's
 * rule, and the reason on a disabled row is the server's own wording, so the row and a refused
 * scan say the same thing.
 */
export function BatchQueueScreen({
  client,
  onSelected,
  onReview,
  timer = createRealTimer(),
  scanPollIntervalMs,
}: BatchQueueScreenProps) {
  const { t } = useText();
  const stationClient = useStationClient();
  const switcher = useScreenSwitcher();
  const { setBatch, batch } = useSession();
  const api = client ?? stationClient;

  if (api === null) {
    // A screen with no API cannot show a queue, and saying so is better than reading from
    // nowhere. The app always publishes the client, so this is a wiring mistake, not a state the
    // operator can reach.
    throw new Error("The batch queue screen has no API client");
  }

  /**
   * What happens when a batch has been chosen.
   *
   * The batch goes into the session, so the header shows it, and the operator is handed on to the
   * weighing screen. The handover is the screen's own last act: the weighing screen is another
   * bolt's work, so this bolt wires the way across and does not build the other side of it.
   */
  const handleSelected = (selection: BatchSelection): void => {
    setBatch({
      batchId: selection.batch.batchId,
      orderNumber: selection.batch.orderNumber,
      machine: selection.batch.machine,
      shade: selection.batch.shade,
    });
    onSelected?.(selection);
    switcher.onScreenChange(WEIGHING_SCREEN);
  };

  const queue = useBatchQueue({
    client: api,
    onSelected: handleSelected,
    ...(onReview === undefined ? {} : { onReview }),
    timer,
    ...(scanPollIntervalMs === undefined ? {} : { scanPollIntervalMs }),
  });

  const errorText =
    queue.error === null
      ? null
      : queue.error === "unavailable"
        ? t("errors.queueUnavailable")
        : t("errors.selectionFailed");

  /**
   * What happens when a finished batch is opened for a review.
   *
   * The batch goes into the session, so the header shows it and the completion screen knows which
   * batch it is showing, and the operator is handed on to the completion screen — **the same
   * screen** the operator sees when a batch of their own is completed. The review is a read of the
   * stored summary, and nothing may be weighed from it.
   *
   * The review is driven from the queue's own row, and **not** from the selection route: the API
   * refuses to select a batch that has already been weighed, and it is right to refuse it.
   */
  const handleReview = (batchId: string): void => {
    const row = queue.rows.find((candidate) => candidate.batchId === batchId);
    setBatch({
      batchId,
      ...(row === undefined
        ? {}
        : {
            orderNumber: row.orderNumber,
            machine: row.machine,
            shade: row.shade,
          }),
    });
    onReview?.(batchId);
    switcher.onScreenChange(COMPLETION_SCREEN);
  };

  return (
    <section className="queue" aria-labelledby="queue-heading">
      <h1 id="queue-heading" className="queue-title">
        {t("queue.title")}
      </h1>

      <div className="scan-prompt">
        <div className="beam" aria-hidden="true" />
        <div>
          <div className="big">{t("queue.scanPrompt")}</div>
          <div className="sm">{t("queue.scanHint")}</div>
        </div>
      </div>

      {queue.error === null ? null : (
        <p className="error" role="alert">
          {errorText}
          {queue.reason === null ? null : (
            <span className="queue-refusal"> {queue.reason}</span>
          )}
        </p>
      )}

      {queue.isLoaded && queue.rows.length === 0 && queue.error === null ? (
        <p className="notice" role="status">
          {t("queue.empty")}
        </p>
      ) : null}

      {queue.rows.length === 0 ? null : (
        <BatchQueueTable
          rows={queue.rows}
          onChoose={(batchId) => {
            void queue.chooseBatch(batchId);
          }}
          onReview={(batchId: string) => {
            handleReview(batchId);
          }}
          isWorking={queue.isWorking}
          selectedBatchId={batch?.batchId ?? null}
        />
      )}

      <div className="queue-actions">
        <button
          type="button"
          className="key key-ghost"
          onClick={() => {
            void queue.refresh();
          }}
          disabled={queue.isWorking}
        >
          {t("queue.refresh")}
        </button>
      </div>
    </section>
  );
}
