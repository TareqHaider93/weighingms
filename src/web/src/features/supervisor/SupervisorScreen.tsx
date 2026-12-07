import { useState } from "react";

import { useStationClient } from "../../App";
import type { ApiClient } from "../../api/api-client";
import { useSession } from "../../session/session-context";
import { useText } from "../../text/use-text";

import { maySeeSupervisorScreens } from "./supervision-role";
import { SupervisorProgressTable } from "./SupervisorProgressTable";
import { SupervisorReportPanel } from "./SupervisorReportPanel";
import { useSupervisorProgress } from "./use-supervisor-progress";
import { useSupervisorReport } from "./use-supervisor-report";

/** The name the supervisor screen is known by in the route table. */
export const SUPERVISOR_SCREEN = "supervisor";

/** The two views the screen holds. */
export type SupervisorView = "progress" | "report";

export interface SupervisorScreenProps {
  /**
   * The API the views are read from.
   *
   * It is optional: a screen that is given as an element in the route table reads the client from
   * the app instead, so the route table can stay a table of elements.
   */
  readonly client?: ApiClient;
  /** The view the screen opens on. */
  readonly initialView?: SupervisorView;
  /**
   * The instant the report form's default range is worked out from.
   *
   * It is injected so a test can state the day it means. It is a **default** and not a rule: the
   * range that is asked for is sent exactly as it is written in the fields.
   */
  readonly now?: Date;
}

/**
 * The supervisor screen: the progress of the batches, and the exceptions of a period.
 *
 * **The server is the authority on who may see this.** `requireRole("SUPERVISOR")` on the API
 * answers **403 `FORBIDDEN`** to an operator's session, and that decision is the one that matters.
 * The screen's own check reads **the session that already exists** — `operator.role`, which came
 * from `GET /auth/me` and is already on `SignedInOperator` — and its only job is to decide that an
 * operator is not *offered* a view they would be refused anyway.
 *
 * **There is no second auth mechanism here.** No new sign-in, no new token, no new role store: the
 * screen reads a value the session already holds and compares it. The rule is a pure function in
 * `supervision-role.ts`, and it is the only role check in the UI.
 *
 * **An operator's session causes no call at all.** The role check happens *before* either hook is
 * given a client, and the hooks are given `isEnabled: false`, so the reads are never started — not
 * merely left unanswered.
 *
 * **A 403 is a refusal, not a sign-out.** The API's own comment says it: the person is signed in at
 * the station, and the screen must not treat a refused view as an expired session. So a 403 is
 * shown as a refusal notice, and **the session is not cleared**. The app's own guard owns the 401.
 */
export function SupervisorScreen({
  client,
  initialView = "progress",
  now,
}: SupervisorScreenProps) {
  const { t } = useText();
  const stationClient = useStationClient();
  const { operator } = useSession();
  const api = client ?? stationClient;
  const [view, setView] = useState<SupervisorView>(initialView);

  if (api === null) {
    // A screen with no API cannot show a view, and saying so is better than reading from nowhere.
    // The app always publishes the client, so this is a wiring mistake, not a state the supervisor
    // can reach.
    throw new Error("The supervisor screen has no API client");
  }

  /** Whether the views may be offered to this operator. */
  const isAllowed = maySeeSupervisorScreens(operator);

  const progress = useSupervisorProgress({ client: api, isEnabled: isAllowed });
  const report = useSupervisorReport({ client: api, isEnabled: isAllowed });

  if (!isAllowed) {
    return (
      <section className="supervisor" aria-labelledby="supervisor-heading">
        <h1 id="supervisor-heading" className="supervisor-title">
          {t("supervisor.title")}
        </h1>
        <p className="notice supervisor-refused" role="status">
          {t("supervisor.notPermitted")}
        </p>
      </section>
    );
  }

  const progressErrorText =
    progress.error === null
      ? null
      : progress.error === "forbidden"
        ? t("supervisor.errors.forbidden")
        : progress.error === "unavailable"
          ? t("supervisor.errors.progressUnavailable")
          : t("supervisor.errors.progressFailed");

  return (
    <section className="supervisor" aria-labelledby="supervisor-heading">
      <div className="supervisor-head">
        <h1 id="supervisor-heading" className="supervisor-title">
          {t("supervisor.title")}
        </h1>
        <div className="supervisor-views">
          <button
            type="button"
            className={
              view === "progress" ? "key key-primary" : "key key-ghost"
            }
            onClick={() => {
              setView("progress");
            }}
          >
            {t("supervisor.viewProgress")}
          </button>
          <button
            type="button"
            className={view === "report" ? "key key-primary" : "key key-ghost"}
            onClick={() => {
              setView("report");
            }}
          >
            {t("supervisor.viewReport")}
          </button>
        </div>
      </div>

      {view === "progress" ? (
        <>
          <h2 className="supervisor-subtitle">
            {t("supervisor.progressTitle")}
          </h2>

          {progressErrorText === null ? null : (
            <p className="error" role="alert">
              {progressErrorText}
              {progress.reason === null ? null : (
                <span className="queue-refusal"> {progress.reason}</span>
              )}
            </p>
          )}

          {!progress.isLoaded && progress.error === null ? (
            <p className="notice" role="status">
              {t("supervisor.loading")}
            </p>
          ) : null}

          {progress.isLoaded &&
          progress.batches.length === 0 &&
          progress.error === null ? (
            <p className="notice supervisor-empty" role="status">
              {t("supervisor.emptyProgress")}
            </p>
          ) : null}

          {progress.batches.length === 0 ? null : (
            <SupervisorProgressTable batches={progress.batches} />
          )}

          <div className="queue-actions">
            <button
              type="button"
              className="key key-ghost"
              onClick={() => {
                void progress.refresh();
              }}
              disabled={progress.isWorking}
            >
              {t("supervisor.refresh")}
            </button>
          </div>
        </>
      ) : (
        <SupervisorReportPanel
          from={report.range?.from ?? ""}
          to={report.range?.to ?? ""}
          {...(now === undefined ? {} : { now })}
          report={report.report}
          isWorking={report.isWorking}
          error={report.error}
          reason={report.reason}
          onRequest={(from, to) => {
            void report.requestReport(from, to);
          }}
        />
      )}
    </section>
  );
}
