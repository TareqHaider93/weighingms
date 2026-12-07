import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, type ApiClient } from "../../api/api-client";
import {
  confirmContainer as confirmContainerRequest,
  confirmLot as confirmLotRequest,
  confirmWeighing,
  overrideWeighing,
  quitComponent,
  readGate,
  readOvershoot,
  readSession,
  selectComponent,
  verifyIdentity,
  type ConfirmationOutcome,
  type OverrideOutcome,
  type SessionComponent,
  type WeighingSessionView,
} from "../../api/weighing-session";
import type { ConfirmationVerdict } from "../../api/weighing-session-gate";
import type { SurplusReport } from "../../api/weighing-session-overshoot";
import { tareScale } from "../../api/scales";
import type { WeighingContext } from "../../api/live-weight";
import {
  emptyOverrideDraft,
  overrideRequest,
  type OverrideDraft,
} from "./override-model";
import { confirmRefusal } from "./action-model";

/**
 * The weighing screen's logic, kept out of the component.
 *
 * Everything the screen can do lives here: reading the session, reading the gate, reading the
 * surplus, the three precondition calls, the tare, the confirmation, the quit and the override.
 * Keeping it here means all of it is testable without a DOM, and the component is left with
 * nothing but the rendering.
 *
 * **The screen decides nothing about the work.** Every rule — whether a confirmation may go
 * ahead, whether a weighing is over its target, whether an override is allowed — belongs to the
 * station, and this hook reports what the station answered. The one thing it owns is the
 * **operator-safety rule** of a double press: an in-flight flag, so that a second press of OK
 * while the first is still travelling makes no second call. The station refuses the second
 * confirmation with `WEIGHING_RECORD_EXISTS` as well, and both are needed.
 */

/** The failure the screen is showing, if any. */
export type WeighingFailure =
  | "unreachable"
  | "identityMismatch"
  | "confirmRefused"
  | "overrideRefused"
  | "tareFailed"
  | "failed";

/** What the screen shows and what it can do. */
export interface WeighingActionsState {
  /** The session, as the station last answered it. */
  readonly view: WeighingSessionView | null;
  /** The server's gate verdict, or null when it has not answered. */
  readonly verdict: ConfirmationVerdict | null;
  /** The surplus report for the live reading, or null. */
  readonly report: SurplusReport | null;
  /** The failure on screen, or null. */
  readonly failure: WeighingFailure | null;
  /**
   * The reasons the station refused a confirmation, one per line.
   *
   * **Every reason the station gave is kept.** A refusal that showed only the first condition would
   * send the operator round the loop once per missing scan, and the second condition would look
   * like a new problem.
   */
  readonly refusalReasons: readonly string[];
  /** The station's own sentence for the refusal, when it gave one. */
  readonly refusalMessage: string | null;
  /** Whether a call is in flight. */
  readonly isWorking: boolean;
  /** Which action is in flight, so only that key shows as working. */
  readonly workingAction: string | null;
  /** The scanned code the station refused, when it refused the identity. */
  readonly scannedCode: string | null;
  /**
   * The component the operator is working on, or null.
   *
   * **A finished component is not one the operator is working on.** The station leaves its active
   * pointer on the component that was just confirmed — the record is written against it, so the
   * pointer is where the audit trail points — but a component that is `WEIGHED` or `OVERRIDDEN` is
   * finished, and the panel must not keep offering its target and its OK key. This is `null` for
   * such a component, so the screen falls back to the station's suggestion.
   */
  readonly active: SessionComponent | null;
  /** Reads the session again. */
  readonly refresh: () => Promise<void>;
  /**
   * Reads the surplus report for a live reading.
   *
   * The screen calls this on each streamed reading, so the panel shows the surplus of the reading
   * that is on the screen and not of the one before it.
   */
  readonly readReport: (netMg: number | null) => Promise<void>;
  /** Verifies the identity of the active component. */
  readonly verifyIdentity: (code: string) => Promise<void>;
  /**
   * Makes a component the active one.
   *
   * **The selection is the operator's, made by tap.** A session opens with no active component and
   * the station suggests the next one in recipe order; the operator chooses which one to weigh, and
   * this is that choice.
   */
  readonly select: (chemicalId: string) => Promise<void>;
  /** Confirms the lot of the active component. */
  readonly confirmLot: (lot: string) => Promise<void>;
  /** Confirms the container of the active component. */
  readonly confirmContainer: (container: {
    readonly containerId?: string;
    readonly tag?: string;
  }) => Promise<void>;
  /** Confirms the weighing. */
  readonly confirm: (netMg: number) => Promise<void>;
  /** Tares the scale. */
  readonly retare: (scaleId: string, context: WeighingContext) => Promise<void>;
  /** Quits the active component. */
  readonly quit: () => Promise<void>;
  /** Submits the override. */
  readonly override: (draft: OverrideDraft, netMg: number) => Promise<void>;
  /** Whether the override form is open. */
  readonly isOverrideOpen: boolean;
  /** Opens the override form. */
  readonly openOverride: () => void;
  /** Closes the override form and forgets what was typed into it. */
  readonly closeOverride: () => void;
  /** The draft the override form holds. */
  readonly draft: OverrideDraft;
  /** Puts a value into the override form. */
  readonly setDraft: (draft: OverrideDraft) => void;
  /** The answer to the last override attempt. */
  readonly overrideOutcome: OverrideOutcome | null;
  /** The answer to the last confirmation attempt. */
  readonly confirmOutcome: ConfirmationOutcome | null;
}

/** The flow's dependencies. */
export interface UseWeighingActionsOptions {
  /** The API the screen talks to. */
  readonly client: ApiClient;
  /** The session to work on. */
  readonly sessionId: string;
  /**
   * Called when the session is read again, so the screen can re-render from the station's own
   * state rather than from a copy of it.
   */
  readonly onView?: (view: WeighingSessionView) => void;
}

/**
 * The component the operator is working on.
 *
 * **A finished component is not one the operator is working on.** The station leaves its active
 * pointer on the component that was just confirmed — the weighing record names it, so the pointer is
 * where the audit trail points — but a component that is `WEIGHED` or `OVERRIDDEN` is finished, and
 * the panel must not keep offering its target and its OK key. Such a component is `null` here, so
 * the screen falls back to the station's suggestion and the operator moves on.
 */
function activeOf(view: WeighingSessionView | null): SessionComponent | null {
  const active = view?.active ?? null;
  if (active === null) {
    return null;
  }
  return active.state === "WEIGHED" || active.state === "OVERRIDDEN"
    ? null
    : active;
}

/**
 * Builds the weighing screen's flow.
 *
 * The session and the gate are read when the screen opens and again after every action that
 * changes the conditions, because **a gate read once goes stale**: a precondition can change under
 * the operator's hands, and a stale gate that still said "may confirm" would enable a key the
 * station would refuse.
 */
export function useWeighingActions({
  client,
  sessionId,
  onView,
}: UseWeighingActionsOptions): WeighingActionsState {
  const [view, setView] = useState<WeighingSessionView | null>(null);
  const [verdict, setVerdict] = useState<ConfirmationVerdict | null>(null);
  const [report, setReport] = useState<SurplusReport | null>(null);
  const [failure, setFailure] = useState<WeighingFailure | null>(null);
  const [refusalReasons, setRefusalReasons] = useState<readonly string[]>([]);
  const [refusalMessage, setRefusalMessage] = useState<string | null>(null);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [workingAction, setWorkingAction] = useState<string | null>(null);
  const [isOverrideOpen, setIsOverrideOpen] = useState(false);
  const [draft, setDraft] = useState<OverrideDraft>(emptyOverrideDraft);
  const [overrideOutcome, setOverrideOutcome] =
    useState<OverrideOutcome | null>(null);
  const [confirmOutcome, setConfirmOutcome] =
    useState<ConfirmationOutcome | null>(null);

  /**
   * The in-flight guard.
   *
   * **A double press on OK must make one record.** The flag is set before the call and cleared
   * after it, and a second press while the first is travelling is refused outright — so the second
   * press makes no call at all, rather than making a call the station will refuse.
   */
  const inFlight = useRef(false);

  /** Puts the station's own session on the screen. */
  const applyView = useCallback(
    (next: WeighingSessionView): void => {
      setView(next);
      onView?.(next);
    },
    [onView],
  );

  /**
   * Reads the session and the gate together.
   *
   * The gate is read without a reading, so its answer is about the **conditions** and not about the
   * weight. The reading's own verdict comes from the live weight, and the two are combined by the
   * action model rather than here.
   */
  const readAll = useCallback(async (): Promise<void> => {
    const next = await readSession(client, sessionId);
    applyView(next);
    try {
      setVerdict(await readGate(client, sessionId));
    } catch {
      // The gate could not be read. A missing verdict cannot enable the OK key, so the screen
      // falls back to the conditions it can see. The failure is not raised as a banner: the gate
      // being unreadable is not itself a thing the operator can act on.
      setVerdict(null);
    }
  }, [applyView, client, sessionId]);

  /** Reads the session again. */
  const refresh = useCallback(async (): Promise<void> => {
    await readAll();
  }, [readAll]);

  /**
   * Reads the gate again, and only the gate.
   *
   * **A call that already carries the new state does not ask for it twice.** The gate is a
   * separate fact — the conditions, not the weight — and it changes when the component changes,
   * so it is read again. The session is not read again, because the answer the call brought *is*
   * the session, and reading it once more would be a round trip that can only bring back
   * something older than what is already on the screen.
   */
  const readGateOnly = useCallback(async (): Promise<void> => {
    try {
      setVerdict(await readGate(client, sessionId));
    } catch {
      setVerdict(null);
    }
  }, [client, sessionId]);

  /**
   * Reads the surplus report for a live reading.
   *
   * It is asked on every streamed reading, so it is a **read and never a write**: the report is
   * derived from the reading and is thrown away when the next one arrives. A reading that changed
   * under the operator's hands must not leave a stale surplus on the screen.
   *
   * A failure to read it is not a failure the operator can act on, so it is not raised as one: the
   * panel simply shows nothing until the next reading answers.
   */
  const readReport = useCallback(
    async (netMg: number | null): Promise<void> => {
      try {
        setReport(await readOvershoot(client, sessionId, netMg));
      } catch {
        setReport(null);
      }
    },
    [client, sessionId],
  );

  /**
   * Runs one action: holds the in-flight flag, does the call, and turns a failure into the screen's
   * own failure.
   */
  const run = useCallback(
    async (action: string, call: () => Promise<void>): Promise<void> => {
      if (inFlight.current) {
        return;
      }
      inFlight.current = true;
      setIsWorking(true);
      setWorkingAction(action);
      try {
        await call();
      } finally {
        inFlight.current = false;
        setIsWorking(false);
        setWorkingAction(null);
      }
    },
    [],
  );

  /**
   * Turns a failure into the screen's own failure.
   *
   * **The case the caller named is kept**, because it is the more specific one: a tare that was
   * refused and a tare that could not be sent are different things, and the operator's next
   * action differs. The only thing that overrides it is the station being unreachable, which
   * makes every call fail for the same reason and is worth saying on its own.
   */
  const fail = useCallback(
    (cause: unknown, specific: WeighingFailure = "failed"): void => {
      if (cause instanceof ApiError && cause.isUnreachable) {
        setFailure("unreachable");
        return;
      }
      setFailure(specific);
    },
    [],
  );

  /**
   * Makes a component the active one.
   *
   * **The station owns the rule and the screen asks.** A component that was already weighed cannot
   * be selected, and the station refuses that; the refusal is not swallowed, but it does not blank
   * the screen either — the rail is still there, and the operator can choose another row.
   */
  const select = useCallback(
    async (chemicalId: string): Promise<void> => {
      await run("select", async () => {
        setFailure(null);
        try {
          // The station's answer *is* the new session view, so it goes straight onto the screen.
          applyView(await selectComponent(client, sessionId, chemicalId));
          await readGateOnly();
        } catch (cause) {
          fail(cause);
        }
      });
    },
    [applyView, client, fail, readGateOnly, run, sessionId],
  );

  /** Verifies the identity of the active component. */
  const verify = useCallback(
    async (code: string): Promise<void> => {
      const component = view?.active;
      if (component === null || component === undefined) {
        return;
      }
      await run("identity", async () => {
        setFailure(null);
        setScannedCode(null);
        try {
          applyView(
            await verifyIdentity(client, sessionId, component.chemicalId, code),
          );
          await readAll();
        } catch (cause) {
          // A wrong dyestuff is told apart by the station's own code, so it gets its own message
          // rather than the generic failure text.
          if (cause instanceof ApiError && cause.code === "IDENTITY_MISMATCH") {
            setFailure("identityMismatch");
            const scanned = cause.details["scannedCode"];
            setScannedCode(
              typeof scanned === "string" && scanned !== "" ? scanned : null,
            );
            return;
          }
          fail(cause);
        }
      });
    },
    [applyView, client, fail, readAll, run, sessionId, view],
  );

  /** Confirms the lot of the active component. */
  const confirmLot = useCallback(
    async (lot: string): Promise<void> => {
      const component = view?.active;
      if (component === null || component === undefined) {
        return;
      }
      await run("lot", async () => {
        setFailure(null);
        try {
          applyView(
            await confirmLotRequest(
              client,
              sessionId,
              component.chemicalId,
              lot,
            ),
          );
          await readAll();
        } catch (cause) {
          fail(cause);
        }
      });
    },
    [applyView, client, fail, readAll, run, sessionId, view],
  );

  /** Confirms the container of the active component. */
  const confirmContainer = useCallback(
    async (container: {
      readonly containerId?: string;
      readonly tag?: string;
    }): Promise<void> => {
      const component = view?.active;
      if (component === null || component === undefined) {
        return;
      }
      await run("container", async () => {
        setFailure(null);
        try {
          applyView(
            await confirmContainerRequest(
              client,
              sessionId,
              component.chemicalId,
              container,
            ),
          );
          await readAll();
        } catch (cause) {
          fail(cause);
        }
      });
    },
    [applyView, client, fail, readAll, run, sessionId, view],
  );

  /**
   * Confirms the weighing.
   *
   * **A refusal is never swallowed.** The reasons the station gave are kept, one per line, and the
   * station's own sentence is kept beside them. The screen's state is otherwise unchanged — a
   * refused confirmation does not move the component, and it does not show a success.
   */
  const confirm = useCallback(
    async (netMg: number): Promise<void> => {
      await run("confirm", async () => {
        setFailure(null);
        setRefusalReasons([]);
        setRefusalMessage(null);
        try {
          const outcome = await confirmWeighing(client, sessionId, netMg);
          setConfirmOutcome(outcome);
          if (!outcome.accepted) {
            setFailure("confirmRefused");
            setRefusalReasons(outcome.verdict.reasons);
            setRefusalMessage(
              outcome.verdict.message === "" ? null : outcome.verdict.message,
            );
            // The conditions may have changed under the operator's hands, so the gate is read
            // again: a stale verdict must not keep the OK key enabled.
            await readAll();
            return;
          }
          await readAll();
        } catch (cause) {
          // The station refused the attempt. **Every reason it gave is kept**, and the refusal is
          // read with the one reader that knows both of the station's shapes.
          const refusal = confirmRefusal(cause);

          setFailure("confirmRefused");
          setRefusalReasons(refusal.reasons);
          setRefusalMessage(refusal.message);
          await readAll();
        }
      });
    },
    [client, readAll, run, sessionId],
  );

  /**
   * Tares the scale.
   *
   * The station refuses a tare whose reading did not actually go to zero, so the reading that comes
   * back is one that took effect. The screen asks for a fresh reading afterwards, so the readout
   * shows the zeroed weight rather than the one before the tare.
   */
  const retare = useCallback(
    async (scaleId: string, context: WeighingContext): Promise<void> => {
      await run("retare", async () => {
        setFailure(null);
        try {
          await tareScale(client, scaleId, context);
        } catch (cause) {
          fail(cause, "tareFailed");
        }
      });
    },
    [client, fail, run],
  );

  /** Quits the active component. */
  const quit = useCallback(async (): Promise<void> => {
    const component = view?.active;
    if (component === null || component === undefined) {
      return;
    }
    await run("quit", async () => {
      setFailure(null);
      setRefusalReasons([]);
      setRefusalMessage(null);
      try {
        applyView(await quitComponent(client, sessionId, component.chemicalId));
        await readAll();
      } catch (cause) {
        fail(cause);
      }
    });
  }, [applyView, client, fail, readAll, run, sessionId, view]);

  /**
   * Submits the override.
   *
   * **The PIN is cleared as soon as the attempt finishes**, success or failure, and the form is
   * closed. It is never put in the failure, the reason or anything else the screen shows.
   */
  const override = useCallback(
    async (next: OverrideDraft, netMg: number): Promise<void> => {
      await run("override", async () => {
        setFailure(null);
        setRefusalReasons([]);
        setRefusalMessage(null);
        try {
          const outcome = await overrideWeighing(
            client,
            sessionId,
            view?.active?.chemicalId ?? "",
            overrideRequest(next, netMg),
          );
          setOverrideOutcome(outcome);
          if (!outcome.accepted) {
            setFailure("overrideRefused");
            setRefusalReasons(outcome.verdict.reasons);
            setRefusalMessage(
              outcome.verdict.message === "" ? null : outcome.verdict.message,
            );
            setDraft(emptyOverrideDraft());
            setIsOverrideOpen(false);
            return;
          }
          setDraft(emptyOverrideDraft());
          setIsOverrideOpen(false);
          await readAll();
        } catch (cause) {
          setDraft(emptyOverrideDraft());
          setIsOverrideOpen(false);
          fail(cause, "overrideRefused");
        }
      });
    },
    [client, fail, readAll, run, sessionId, view],
  );

  /** Closes the override form and forgets what was typed into it. */
  const closeOverride = useCallback((): void => {
    setDraft(emptyOverrideDraft());
    setIsOverrideOpen(false);
  }, []);

  /**
   * The first read.
   *
   * It happens when the screen opens, so the operator does not have to ask for the session to see
   * it. The running flag keeps an answer that lands after the screen has gone from setting state
   * on a screen that is no longer there.
   */
  useEffect(() => {
    let isRunning = true;

    const read = async (): Promise<void> => {
      try {
        const next = await readSession(client, sessionId);
        if (!isRunning) {
          return;
        }
        applyView(next);
        try {
          const gate = await readGate(client, sessionId);
          if (isRunning) {
            setVerdict(gate);
          }
        } catch {
          if (isRunning) {
            setVerdict(null);
          }
        }
      } catch {
        if (isRunning) {
          setFailure("unreachable");
        }
      }
    };

    void read();

    return () => {
      isRunning = false;
    };
  }, [applyView, client, sessionId]);

  return {
    view,
    verdict,
    report,
    failure,
    refusalReasons,
    refusalMessage,
    isWorking,
    workingAction,
    scannedCode,
    active: activeOf(view),
    refresh,
    readReport,
    select,
    verifyIdentity: verify,
    confirmLot,
    confirmContainer,
    confirm,
    retare,
    quit,
    override,
    isOverrideOpen,
    openOverride: () => {
      setIsOverrideOpen(true);
    },
    closeOverride,
    draft,
    setDraft,
    overrideOutcome,
    confirmOutcome,
  };
}
