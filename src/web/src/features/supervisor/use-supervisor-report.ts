import { useCallback, useState } from "react";

import { ApiError, type ApiClient } from "../../api/api-client";
import {
  readSupervisorReport,
  type SupervisorException,
} from "../../api/supervision";

import { isCalendarDayShape, isInvertedRange } from "./supervisor-format";

/**
 * The period report's flow, kept out of the component.
 *
 * **The report is not asked for until a range is given.** A report for a range nobody has named is
 * not a question, and sending one would put a question on the screen that nobody asked.
 *
 * **The range is the server's rule.** The two dates are sent verbatim, exactly as the supervisor
 * wrote them: the range is resolved in the station's own local time by the server, and a screen
 * that widened, narrowed or re-interpreted it would be answering a different question.
 *
 * **"Impossible" and "nothing happened" are different answers.** This is the whole risk on this
 * screen. A range that is inverted, or that is not a pair of calendar days, is a request the
 * server refuses with `SUPERVISOR_DATE_RANGE_INVALID`; a range that is perfectly good but holds no
 * exceptions is a report with an empty list. The first is a **failure** and the second is a
 * **report**, and the screen shows them in different words, in different places, with different
 * shapes. A supervisor must never read "you asked for something impossible" as "nothing happened
 * in that period".
 */

/** The failure the screen is showing, if any. */
export type SupervisorReportError =
  "unavailable" | "failed" | "forbidden" | "invalidRange";

/** What the report view shows and what it can do. */
export interface SupervisorReportState {
  /** The report, as the API last answered it. Null before a range has been asked for. */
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
  /** The failure on screen, or null. */
  readonly error: SupervisorReportError | null;
  /**
   * The reason behind the failure, when the API gave one.
   *
   * The API's own wording, so the screen and the refusal say the same thing.
   */
  readonly reason: string | null;
  /** The range that was asked for, or null when nothing has been asked for yet. */
  readonly range: { readonly from: string; readonly to: string } | null;
  /** Asks for the report of a range. */
  readonly requestReport: (from: string, to: string) => Promise<void>;
}

/** The report flow's dependencies. */
export interface UseSupervisorReportOptions {
  readonly client: ApiClient;
  /**
   * Whether the report may be asked for at all.
   *
   * It is false for an operator, who is not offered the screen. The request is **not started**
   * then — not merely left unanswered — so an operator's session causes no call at all.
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

/**
 * Whether a failure is the API refusing the **range**.
 *
 * The API answers an impossible range with `SUPERVISOR_DATE_RANGE_INVALID` (400). That is a
 * different failure from every other one: the request was understood and refused, and the answer
 * is about the range rather than about the station. It is recognised by its code and, as a
 * fallback, by its status — the code is the authority and the status only covers the case where a
 * caller saw the status without the body.
 */
function isInvalidRange(cause: unknown): boolean {
  if (!(cause instanceof ApiError)) {
    return false;
  }
  return (
    cause.code === "SUPERVISOR_DATE_RANGE_INVALID" ||
    cause.code === "VALIDATION_ERROR"
  );
}

/**
 * Builds the report flow.
 */
export function useSupervisorReport({
  client,
  isEnabled = true,
}: UseSupervisorReportOptions): SupervisorReportState {
  const [report, setReport] = useState<SupervisorReportState["report"]>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<SupervisorReportError | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [range, setRange] = useState<SupervisorReportState["range"]>(null);

  /**
   * Asks for the report of a range.
   *
   * The two refusals are told apart here, and the difference is the point of the screen:
   *
   * - A range the **screen** can see is impossible — an empty field, a date that is not written as
   *   a calendar day, or a range that ends before it starts — is refused **before** the request is
   *   made, and it is refused as `invalidRange`. The screen's own words are used, because the
   *   server was never asked.
   * - A range the **server** refuses is refused as `invalidRange` too, with the API's own reason.
   *   The screen does not re-derive what the server decided; it shows what the server said.
   * - Everything else — an unreachable station, a 403, any other failure — is its own case, and
   *   **none of them shows a report**. A failed read leaves no report behind, so a refusal can
   *   never be mistaken for an empty period.
   */
  const requestReport = useCallback(
    async (from: string, to: string): Promise<void> => {
      if (!isEnabled) {
        return;
      }

      const asked = { from, to };

      // The shape of a day is checked here, because an empty field is not a question the server
      // can be asked about.
      if (!isCalendarDayShape(from) || !isCalendarDayShape(to)) {
        setRange(asked);
        setReport(null);
        setError("invalidRange");
        setReason(null);
        return;
      }

      // An inverted range is refused here as well, and it is refused in the screen's own words.
      // The server refuses it too — this only saves the supervisor a round trip and gives the
      // message at the moment it was typed.
      if (isInvertedRange(from, to)) {
        setRange(asked);
        setReport(null);
        setError("invalidRange");
        setReason(null);
        return;
      }

      setIsWorking(true);
      setRange(asked);
      try {
        const answered = await readSupervisorReport(client, asked);
        setReport(answered);
        setError(null);
        setReason(null);
      } catch (cause) {
        // A failed read **leaves no report behind**. A report that stayed on the screen after a
        // refusal would be read as the answer to the range that was just asked for, and it was
        // not.
        setReport(null);
        if (cause instanceof ApiError && cause.status === 403) {
          setError("forbidden");
        } else if (isInvalidRange(cause)) {
          setError("invalidRange");
        } else {
          setError(
            cause instanceof ApiError && cause.isUnreachable
              ? "unavailable"
              : "failed",
          );
        }
        setReason(refusalReason(cause));
      } finally {
        setIsWorking(false);
      }
    },
    [client, isEnabled],
  );

  return {
    report,
    isWorking,
    error,
    reason,
    range,
    requestReport,
  };
}
