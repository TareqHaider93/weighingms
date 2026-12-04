import type { CompletionSummary } from "../../api/completion";
import { useText } from "../../text/use-text";
import { elapsedText, totalText } from "./completion-format";
import { printTextKey, stateWord, writebackTextKey } from "./completion-status";

/** The summary panel, as the mockup draws it. */
export interface CompletionSummaryPanelProps {
  /** The summary, exactly as the API answered it. */
  readonly summary: CompletionSummary;
  /** Whether the operator may retry the pending write-back. */
  readonly onRetryWriteback?: () => void;
  /** Whether a request is in flight. */
  readonly isWorking?: boolean;
}

/**
 * The summary: what was weighed, and where it went.
 *
 * **Every number here is the API's.** The components are the ones the summary carries, the total is
 * the summary's own `totalDispensedMg`, the elapsed time is the summary's own `elapsedMs` and the
 * operator is the summary's own `operatorName`. The panel adds the **units** and nothing else: a
 * milligram becomes a gram or a kilogram at the screen edge, and a duration becomes minutes and
 * seconds.
 *
 * **"All within tolerance" is the API's answer, not the panel's.** The summary carries
 * `allWithinTolerance`, and it is `false` for a batch that was accepted on a supervisor's
 * judgement. The panel shows `NO` when the API says so, and it does not work the answer out from
 * the components: a component outside its band is a different fact from a component that was
 * overridden, and only the server knows which one happened.
 */
export function CompletionSummaryPanel({
  summary,
  onRetryWriteback,
  isWorking = false,
}: CompletionSummaryPanelProps) {
  const { t, tf } = useText();

  const writebackWord = stateWord(
    summary.writeback.state,
    writebackTextKey(summary.writeback.state),
    t,
  );
  const printWord = stateWord(
    summary.print.state,
    printTextKey(summary.print.state),
    t,
  );

  const componentCount = summary.components.length;
  const weighedCount = summary.components.filter(
    (component) =>
      component.status === "WEIGHED" || component.status === "OVERRIDDEN",
  ).length;

  return (
    <div className="summary">
      <div className="summary-row">
        <span className="summary-key">{t("completion.components")}</span>
        <span className="summary-value">
          {tf("completion.componentsCount", {
            count: String(weighedCount),
            total: String(componentCount),
          })}
        </span>
      </div>

      <div className="summary-row">
        <span className="summary-key">{t("completion.withinTolerance")}</span>
        <span
          className={
            summary.allWithinTolerance
              ? "summary-value summary-good"
              : "summary-value summary-warn"
          }
        >
          {summary.allWithinTolerance
            ? t("completion.yes")
            : t("completion.no")}
        </span>
      </div>

      <div className="summary-row">
        <span className="summary-key">{t("completion.total")}</span>
        <span className="summary-value">
          {totalText(summary.totalDispensedMg)} {t("completion.kilograms")}
        </span>
      </div>

      <div className="summary-row">
        <span className="summary-key">{t("completion.elapsed")}</span>
        <span className="summary-value">{elapsedText(summary.elapsedMs)}</span>
      </div>

      <div className="summary-row">
        <span className="summary-key">{t("completion.operator")}</span>
        <span className="summary-value">{summary.operatorName}</span>
      </div>

      <div className="summary-row">
        <span className="summary-key">{t("completion.writeback")}</span>
        <span className="summary-value summary-status">
          {writebackWord}
          {summary.writeback.confirmedAt === null
            ? null
            : ` ${summary.writeback.confirmedAt}`}
          {summary.writeback.state === "PENDING" &&
          onRetryWriteback !== undefined ? (
            <button
              type="button"
              className="summary-retry"
              onClick={onRetryWriteback}
              disabled={isWorking}
            >
              {t("completion.retryWriteback")}
            </button>
          ) : null}
        </span>
      </div>

      <div className="summary-row">
        <span className="summary-key">{t("completion.print")}</span>
        <span className="summary-value summary-status">
          {printWord}
          {summary.print.printedAt === null
            ? null
            : ` ${summary.print.printedAt}`}
        </span>
      </div>
    </div>
  );
}
