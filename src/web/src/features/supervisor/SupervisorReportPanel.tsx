import { useState } from "react";

import type { SupervisorException } from "../../api/supervision";
import { useText } from "../../text/use-text";

import {
  dateTimeText,
  defaultRangeText,
  kilogramsText,
  toleranceRangeText,
} from "./supervisor-format";

export interface SupervisorReportPanelProps {
  /** The range the supervisor asked for, or null when nothing has been asked for yet. */
  readonly from: string;
  /** The range's last day, as the supervisor wrote it. */
  readonly to: string;
  /**
   * The instant the form's default range is worked out from.
   *
   * It is injected so a test can state the day it means, and it is a **default** and not a rule:
   * the range that is asked for is sent exactly as it is written in the fields.
   */
  readonly now?: Date;
  /** The report, as the API answered it, or null when there is none. */
  readonly report: {
    readonly from: string;
    readonly to: string;
    readonly toleranceFailureCount: number;
    readonly overrideCount: number;
    readonly exceptions: readonly SupervisorException[];
    readonly unauditedOverrideCount: number;
  } | null;
  /** Whether a read is in flight. */
  readonly isWorking: boolean;
  /**
   * The failure on screen, or null.
   *
   * It is the report flow's own case, and the panel does not read the failure itself.
   */
  readonly error: string | null;
  /** The reason the API gave, when it gave one. */
  readonly reason: string | null;
  /** Asks for the report of a range. */
  readonly onRequest: (from: string, to: string) => void;
}

/**
 * The period report: the date range, and the exceptions of that range.
 *
 * **The range is entered as two local dates.** Both ends are inclusive and both are the station's
 * own local days — "the weighings of Tuesday" is what the supervisor means. The dates are sent
 * exactly as written, because the range is the server's rule and the server resolves it in the
 * station's local time.
 *
 * **"Impossible" and "nothing happened" are shown differently, and this is the whole risk on this
 * screen.** A range that is inverted or is not a pair of calendar days is a **failure**: it is put
 * up as an error, with the reason beside it, and **no report is shown**. A range that is perfectly
 * good and holds no exceptions is a **report**: it is put up as an empty notice, with the counts
 * beside it. The two are never on the screen at once, and the empty state is never reached by
 * way of a failure.
 *
 * **The weight is in kilograms, and the column says so.** The report's exception carries whole
 * milligrams and does not carry the chemical's kind, so the screen shows the station-wide unit
 * (D-1) and names it in the column rather than guessing a unit the API did not send.
 */
export function SupervisorReportPanel({
  from,
  to,
  now,
  report,
  isWorking,
  error,
  reason,
  onRequest,
}: SupervisorReportPanelProps) {
  const { t, tf } = useText();

  /**
   * The range the form starts out with.
   *
   * A range that has already been asked for is kept, so that a second look at the report shows the
   * same range. A range that has not is **today's date, twice**: one day is a perfectly good
   * question, and a form that opens empty asks for nothing at all.
   */
  const opening = defaultRangeText(now ?? new Date());
  const [askedFrom, setAskedFrom] = useState(from === "" ? opening.from : from);
  const [askedTo, setAskedTo] = useState(to === "" ? opening.to : to);

  /**
   * The word of the failure on screen.
   *
   * A refusal of the **range** has its own word, and it is a different word from every other
   * failure: the request was understood and turned down, and the answer is about the range rather
   * than about the station.
   */
  const errorText =
    error === null
      ? null
      : error === "invalidRange"
        ? t("supervisor.errors.rangeInvalid")
        : error === "forbidden"
          ? t("supervisor.errors.forbidden")
          : error === "unavailable"
            ? t("supervisor.errors.reportUnavailable")
            : t("supervisor.errors.reportFailed");

  /**
   * The notice on the report.
   *
   * It is a **notice** and not an error, because it is not a failure: it is the answer to a good
   * question. The wording says the period held no exceptions, so it cannot be read as a refusal.
   */
  const emptyText =
    report !== null && report.exceptions.length === 0
      ? t("supervisor.emptyReport")
      : null;

  return (
    <section
      className="supervisor-report"
      aria-labelledby="supervisor-report-heading"
    >
      <h2 id="supervisor-report-heading" className="supervisor-subtitle">
        {t("supervisor.reportTitle")}
      </h2>

      <form
        className="supervisor-range"
        onSubmit={(event) => {
          event.preventDefault();
          onRequest(askedFrom, askedTo);
        }}
      >
        <label className="field-label" htmlFor="supervisor-from">
          {t("supervisor.fromLabel")}
        </label>
        <input
          id="supervisor-from"
          className="field-input"
          type="date"
          value={askedFrom}
          onChange={(event) => {
            setAskedFrom(event.target.value);
          }}
        />

        <label className="field-label" htmlFor="supervisor-to">
          {t("supervisor.toLabel")}
        </label>
        <input
          id="supervisor-to"
          className="field-input"
          type="date"
          value={askedTo}
          onChange={(event) => {
            setAskedTo(event.target.value);
          }}
        />

        <button type="submit" className="key key-primary" disabled={isWorking}>
          {isWorking ? t("supervisor.loading") : t("supervisor.showReport")}
        </button>
      </form>

      {errorText === null ? null : (
        <p className="error supervisor-range-error" role="alert">
          {errorText}
          {reason === null ? null : (
            <span className="queue-refusal"> {reason}</span>
          )}
        </p>
      )}

      {/*
       * The report is shown only when there is no failure.
       *
       * The flow already clears the report when a read fails, so the two cannot normally be on
       * the screen together. The check is here anyway, because the rule is the important one:
       * **a failure never shows a report**. A report beside a refusal would be read as the answer
       * to the range that was just asked for, and it was not.
       */}
      {report === null || error !== null ? null : (
        <>
          <div className="supervisor-counts">
            <span className="summary-key">{t("supervisor.failures")}</span>
            <span className="summary-value">
              {String(report.toleranceFailureCount)}
            </span>
            <span className="summary-key">{t("supervisor.overrides")}</span>
            <span className="summary-value">
              {String(report.overrideCount)}
            </span>
          </div>

          {report.unauditedOverrideCount > 0 ? (
            <p className="notice supervisor-unaudited" role="status">
              {tf("supervisor.unaudited", {
                count: String(report.unauditedOverrideCount),
              })}
            </p>
          ) : null}

          {emptyText === null ? null : (
            <p className="notice supervisor-empty" role="status">
              {emptyText}
            </p>
          )}

          {report.exceptions.length === 0 ? null : (
            <div className="queue-table-scroll">
              <table className="queue-table">
                <caption className="visually-hidden">
                  {t("supervisor.reportTableCaption")}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t("supervisor.columns.when")}</th>
                    <th scope="col">{t("supervisor.columns.batch")}</th>
                    <th scope="col">{t("supervisor.columns.chemical")}</th>
                    <th scope="col">{t("supervisor.columns.operator")}</th>
                    <th scope="col">{t("supervisor.columns.result")}</th>
                    <th scope="col">{t("supervisor.columns.actualKg")}</th>
                    <th scope="col">{t("supervisor.columns.toleranceKg")}</th>
                    <th scope="col">{t("supervisor.columns.supervisor")}</th>
                    <th scope="col">{t("supervisor.columns.reason")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.exceptions.map((exception) => (
                    <tr key={exception.recordId}>
                      <td className="mono">
                        {dateTimeText(exception.confirmedAt) ?? ""}
                      </td>
                      <td className="mono">{exception.batchId}</td>
                      <td>{exception.chemicalName}</td>
                      <td>{exception.operatorName}</td>
                      <td>
                        <span
                          className={
                            exception.result === "OVER"
                              ? "tag tag-over"
                              : "tag tag-under"
                          }
                        >
                          {t(`supervisor.result.${exception.result}`)}
                        </span>
                      </td>
                      <td className="mono">
                        {kilogramsText(exception.actualMg)}
                      </td>
                      <td className="mono">
                        {toleranceRangeText(
                          exception.toleranceMinMg,
                          exception.toleranceMaxMg,
                        )}
                      </td>
                      <td>{exception.supervisorName ?? ""}</td>
                      <td>{exception.reason ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
