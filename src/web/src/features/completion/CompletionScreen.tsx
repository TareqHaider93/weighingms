import { useStationClient, useScreenSwitcher } from "../../App";
import type { ApiClient } from "../../api/api-client";
import { useSession } from "../../session/session-context";
import { useText } from "../../text/use-text";
import { CompletionSummaryPanel } from "./CompletionSummaryPanel";
import { TicketPreview } from "./TicketPreview";
import { useCompletion } from "./use-completion";

/** The name the batch queue screen is known by in the route table. */
export const QUEUE_SCREEN = "queue";

export interface CompletionScreenProps {
  /**
   * The API the summary is read from.
   *
   * It is optional: a screen that is given as an element in the route table reads the client from
   * the app instead, so the route table can stay a table of elements.
   */
  readonly client?: ApiClient;
  /**
   * The batch the screen is showing.
   *
   * It is optional: when it is not given, the screen shows the **open batch** from the session —
   * the same batch the header shows. The review of a completed batch therefore opens this same
   * screen with the batch in the session, and there is only one view of a finished batch.
   */
  readonly batchId?: string;
  /**
   * Whether the screen is showing a batch that was already weighed, for a review.
   *
   * The review is the **same view** — the same summary, the same write-back status and the same
   * ticket — with the heading and the notice changed. There is no second screen and no duplicated
   * summary, which is what story 011 asks for.
   */
  readonly isReview?: boolean;
  /** What to do when the operator asks for the next batch. */
  readonly onNextBatch?: () => void;
}

/**
 * The completion screen: what was weighed, where it went, and the ticket that was printed.
 *
 * **Nothing on this screen is static.** The mockup's summary is written in the HTML as literal text
 * — "5 of 5", "YES", "35.322 kg", "CONFIRMED 07:48:22" — and none of those figures is in the
 * source here. Every one of them is read from the API's summary, which is itself a read model over
 * the stored weighing records.
 *
 * **There is no weighing control on this screen, in either mode.** The keys are **Print ticket**,
 * **Reprint** and **Next batch**, and the first two are about the ticket rather than the weighing.
 * The review of a completed batch is therefore read-only by construction rather than by a flag: the
 * screen has nothing that could weigh anything.
 *
 * **The screen is a reader.** The only writes it makes are the print and the write-back's retry,
 * and both of them are the story's own acts. Nothing here completes a session or records a weight.
 */
export function CompletionScreen({
  client,
  batchId,
  isReview = false,
  onNextBatch,
}: CompletionScreenProps) {
  const { t, tf } = useText();
  const stationClient = useStationClient();
  const switcher = useScreenSwitcher();
  const { batch } = useSession();
  const api = client ?? stationClient;

  if (api === null) {
    // A screen with no API cannot show a summary, and saying so is better than reading from
    // nowhere. The app always publishes the client, so this is a wiring mistake, not a state the
    // operator can reach.
    throw new Error("The completion screen has no API client");
  }

  // The batch comes from the session when the screen is not told one, so the review of a finished
  // batch and the completion of the operator's own batch are the same screen.
  const shownBatchId = batchId ?? batch?.batchId ?? "";

  const completion = useCompletion({ client: api, batchId: shownBatchId });

  const errorText =
    completion.error === null
      ? null
      : completion.error === "unavailable"
        ? t("errors.summaryUnavailable")
        : t("errors.summaryFailed");

  // A write that failed is told apart from a read that failed. The summary is still on the screen
  // when a write fails, so saying the summary could not be read would be a lie.
  const writeErrorText =
    completion.writeError === null
      ? null
      : completion.writeError === "unavailable"
        ? t("errors.writeUnavailable")
        : t("errors.writeFailed");

  /** The operator asks for the next batch, so the queue is shown again. */
  const goToQueue = (): void => {
    onNextBatch?.();
    switcher.onScreenChange(QUEUE_SCREEN);
  };

  const isPrinted = completion.printState === "PRINTED";

  return (
    <section className="completion" aria-labelledby="completion-heading">
      <div className="completion-main">
        <h1 id="completion-heading" className="completion-title">
          {isReview ? t("completion.reviewTitle") : t("completion.title")}
        </h1>

        {isReview ? (
          <p className="notice" role="status">
            {t("completion.reviewNotice")}
          </p>
        ) : null}

        {errorText === null ? null : (
          <p className="error" role="alert">
            {errorText}
          </p>
        )}

        {completion.summary === null ? (
          <p className="notice" role="status">
            {t("completion.loading")}
          </p>
        ) : (
          <CompletionSummaryPanel
            summary={completion.summary}
            onRetryWriteback={() => {
              void completion.retryWriteback();
            }}
            isWorking={completion.isWorking}
          />
        )}

        <div className="completion-actions">
          <button
            type="button"
            className="key key-primary"
            onClick={() => {
              void completion.print();
            }}
            disabled={completion.isWorking}
          >
            {t("completion.printTicket")}
            <span className="key-fn">{t("completion.fnF1")}</span>
          </button>
          <button
            type="button"
            className="key"
            onClick={() => {
              void completion.reprint();
            }}
            disabled={completion.isWorking || !isPrinted}
          >
            {t("completion.reprint")}
          </button>
          <button
            type="button"
            className="key"
            onClick={goToQueue}
            disabled={completion.isWorking}
          >
            {t("completion.nextBatch")}
            <span className="key-fn">{t("completion.fnF3")}</span>
          </button>
        </div>

        {writeErrorText === null ? null : (
          <p className="error" role="alert">
            {writeErrorText}
          </p>
        )}

        {completion.printState === null ? null : (
          <p className="completion-print-status" role="status">
            {completion.printState === "PRINTED"
              ? tf("completion.printedStatus", {
                  time: completion.printedAt ?? "",
                })
              : t("completion.printFailedStatus")}
            {completion.printFailure === null
              ? null
              : ` ${completion.printFailure}`}
          </p>
        )}
      </div>

      <div className="completion-side">
        <TicketPreview
          ticket={completion.ticket}
          {...(completion.summary === null
            ? {}
            : { components: completion.summary.components })}
        />
      </div>
    </section>
  );
}
