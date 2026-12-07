import type { SupervisorProgressBatch } from "../../api/supervision";
import { useText } from "../../text/use-text";

export interface SupervisorProgressTableProps {
  /** The batches, as the API answered them. */
  readonly batches: readonly SupervisorProgressBatch[];
}

/**
 * The progress table: one row per batch, with how far it has got and where its write-back stands.
 *
 * **Every figure on the table is the API's.** The "n of N" is the read model's own count, taken
 * from the stored records and the session's recipe; the screen writes the two numbers side by side
 * and derives nothing. A screen that re-counted them would be a second rule that could disagree
 * with the server's.
 *
 * **The write-back's reason is written out, not hidden.** A pending write-back that only said
 * "PENDING" would leave the supervisor guessing, and a reason in a `title` is invisible on a touch
 * terminal — so the reason sits under the tag where it can be read.
 */
export function SupervisorProgressTable({
  batches,
}: SupervisorProgressTableProps) {
  const { t, tf } = useText();

  return (
    <div className="queue-table-scroll">
      <table className="queue-table">
        <caption className="visually-hidden">
          {t("supervisor.progressTableCaption")}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("supervisor.columns.batch")}</th>
            <th scope="col">{t("supervisor.columns.order")}</th>
            <th scope="col">{t("supervisor.columns.machine")}</th>
            <th scope="col">{t("supervisor.columns.shade")}</th>
            <th scope="col">{t("supervisor.columns.progress")}</th>
            <th scope="col">{t("supervisor.columns.writeback")}</th>
          </tr>
        </thead>
        <tbody>
          {batches.map((batch) => (
            <tr key={batch.batchId}>
              <td className="mono">{batch.batchId}</td>
              <td className="mono">{batch.orderNumber}</td>
              <td className="mono">{batch.machine}</td>
              <td>{batch.shade}</td>
              <td className="mono">
                {tf("supervisor.progressCount", {
                  weighed: String(batch.weighed),
                  total: String(batch.total),
                })}
              </td>
              <td>
                <div className="queue-status">
                  <span
                    className={
                      batch.status === "WEIGHING" ? "tag tag-now" : "tag"
                    }
                  >
                    {t(`supervisor.batchStatus.${batch.status}`)}
                  </span>
                  <span
                    className={
                      batch.writeback.state === "CONFIRMED"
                        ? "tag tag-ok"
                        : "tag tag-warn"
                    }
                  >
                    {t(`supervisor.writebackState.${batch.writeback.state}`)}
                  </span>
                  {batch.writeback.failureReason === null ? null : (
                    <span className="queue-reason">
                      {batch.writeback.failureReason}
                    </span>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
