import type { BatchQueueEntry } from "../../api/batch-queue";
import { useText } from "../../text/use-text";
import { statusTextKey } from "./queue-status";

export interface BatchQueueTableProps {
  /** The rows, as the API answered them. */
  readonly rows: readonly BatchQueueEntry[];
  /** The operator touched a row. */
  readonly onChoose: (batchId: string) => void;
  /**
   * The operator opened a finished batch for a review.
   *
   * It is added beside `onChoose` and is used for the rows the API says may **not** be started
   * again: a weighed batch opens its stored summary, read-only, and nothing may be weighed from it.
   */
  readonly onReview?: (batchId: string) => void;
  /** Whether a choice is in flight. The rows are held while it is. */
  readonly isWorking?: boolean;
  /**
   * The batch the station has open, when there is one.
   *
   * The row of the open batch is marked, so the operator coming back to the queue can see where
   * they were. The mark is a raised ground **and** `aria-current`, so the row is named as the
   * current one and not only tinted.
   */
  readonly selectedBatchId?: string | null;
}

/**
 * The batch table: one row per batch, and the reason on the row that may not be touched.
 *
 * **The reason is on the row itself, in words, not in a tooltip.** A disabled row has to say why it
 * is disabled, and the operator has to be able to read that with the screen's own colours — a
 * reason in a `title` attribute is invisible until a mouse is put over it, and this is a touch
 * terminal.
 *
 * A row the operator may not start is a **real disabled button**, not a `div` with a click handler:
 * it is announced as unavailable, and it cannot be activated by touch or by keyboard.
 *
 * The **status tag** carries the status as a word. The word is the text table's own for the
 * statuses the station knows, and the outside system's own spelling for one it does not — the
 * outside system's vocabulary is not closed, and an operator still has to see what it said.
 */
export function BatchQueueTable({
  rows,
  onChoose,
  onReview,
  isWorking = false,
  selectedBatchId = null,
}: BatchQueueTableProps) {
  const { t } = useText();

  return (
    <div className="queue-table-scroll">
      <table className="queue-table">
        <caption className="visually-hidden">{t("queue.tableCaption")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("queue.columns.batch")}</th>
            <th scope="col">{t("queue.columns.order")}</th>
            <th scope="col">{t("queue.columns.machine")}</th>
            <th scope="col">{t("queue.columns.fabric")}</th>
            <th scope="col">{t("queue.columns.shade")}</th>
            <th scope="col">{t("queue.columns.components")}</th>
            <th scope="col">{t("queue.columns.status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <QueueRow
              key={row.batchId}
              row={row}
              onChoose={onChoose}
              {...(onReview === undefined ? {} : { onReview })}
              isWorking={isWorking}
              isSelected={row.batchId === selectedBatchId}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface QueueRowProps {
  readonly row: BatchQueueEntry;
  readonly onChoose: (batchId: string) => void;
  readonly onReview?: (batchId: string) => void;
  readonly isWorking: boolean;
  /** Whether this row is the batch the station has open. */
  readonly isSelected: boolean;
}

/**
 * One row of the queue.
 *
 * The row's button carries the batch's own fields, so the whole row is the touch target: an
 * operator with a gloved hand aims at the row, not at a word inside it.
 *
 * **A finished batch opens for a review instead of being dead.** The API says a weighed batch may
 * not be started again, and it is right to say so — but the batch's own summary can still be read.
 * The row's button therefore stays live for a weighed batch and opens the review, which is a read
 * of the stored records and weighs nothing.
 */
function QueueRow({
  row,
  onChoose,
  onReview,
  isWorking,
  isSelected,
}: QueueRowProps) {
  const { t } = useText();
  const statusKey = statusTextKey(row.status);
  const statusWord = statusKey === null ? row.status : t(statusKey);
  const reason = row.selectable ? null : (row.reason ?? null);
  const isReviewable = row.status === "WEIGHED";

  const classes = ["queue-row"];
  if (!row.selectable) {
    classes.push("queue-row-blocked");
  }
  if (isSelected) {
    classes.push("queue-row-selected");
  }

  return (
    <tr
      className={classes.join(" ")}
      {...(isSelected ? { "aria-current": "true" } : {})}
    >
      <td className="mono">
        <button
          type="button"
          className="queue-pick"
          disabled={(!row.selectable && !isReviewable) || isWorking}
          onClick={() => {
            if (isReviewable) {
              onReview?.(row.batchId);
              return;
            }
            onChoose(row.batchId);
          }}
        >
          {row.batchId}
        </button>
      </td>
      <td className="mono">{row.orderNumber}</td>
      <td className="mono">{row.machine}</td>
      <td>{row.fabricDescription}</td>
      <td>{row.shade}</td>
      <td className="mono">{row.componentCount}</td>
      <td>
        <span className="queue-status">
          <span className={row.status === "WEIGHING" ? "tag tag-now" : "tag"}>
            {statusWord}
          </span>
          {reason === null ? null : (
            <span className="queue-reason">{reason}</span>
          )}
          {isReviewable ? (
            <span className="queue-review">{t("queue.review")}</span>
          ) : null}
        </span>
      </td>
    </tr>
  );
}
