import { useEffect, useState } from "react";

import type { ScaleSelectionRule } from "@weighingms/shared";

import { useStationClient } from "../../App";
import type { ApiClient } from "../../api/api-client";
import {
  readConfiguration,
  scaleSelectionRuleOf,
} from "../../api/configuration";
import type { LiveWeightReader, ScaleSummary } from "../../api/live-weight";
import { createStreamingLiveWeightReader } from "../../api/live-weight-stream";
import { listScales } from "../../api/scales";
import { startSession } from "../../api/weighing-session";
import { useSession } from "../../session/session-context";
import { useText } from "../../text/use-text";
import {
  sessionOpenFailureOf,
  sessionOwnerNameOf,
  type SessionOpenFailure,
} from "./session-error-model";
import { WeighingScreen } from "./WeighingScreen";

/**
 * The weighing route: the container that opens the session and shows the weighing screen.
 *
 * **The container owns the three things the screen needs and does not decide any of them.** It
 * opens the session for the batch, reads the station's scale-selection rule and its scales, and
 * hands them to the screen. The screen asks the station what the weighing looks like; the
 * container only fetches.
 *
 * **Opening the session on every mount is safe.** The API is idempotent: an open session for the
 * batch is returned as it is, with the same body and no second session. So coming back to the queue
 * and returning to the weighing screen continues the same session rather than orphaning one, and
 * the container needs no memory of which session it opened.
 *
 * **The reader is the streaming one.** A polling-only reader leaves the confirmation gate stuck at
 * `READING_NOT_STABLE` for ever, because the gate judges the reading the *stream* holds and only
 * the stream route subscribes to the device.
 */

/** What the container is showing. */
type RouteState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly message: string }
  | {
      readonly kind: "ready";
      readonly sessionId: string;
      readonly reader: LiveWeightReader;
      readonly rule: ScaleSelectionRule | null;
      readonly scales: readonly ScaleSummary[];
    };

/** The container's own props. */
export interface WeighingRouteProps {
  /**
   * The API the container talks to.
   *
   * It is optional: a screen that is given as an element in the route table reads the client from
   * the app instead, so the route table can stay a table of elements.
   */
  readonly client?: ApiClient;
}

/**
 * The sentence the operator reads when the session could not be opened.
 *
 * **The refusal is named, not swallowed.** The API says why it refused — the batch is open with
 * somebody else, the batch is not one it knows, the recipe is empty — and each of those wants a
 * different sentence. A single "could not be opened" leaves the operator with nothing to act on,
 * which is why the code is read and the table supplies the words.
 */
function sessionOpenMessage(
  cause: unknown,
  t: (path: string) => string,
  tf: (path: string, values: Readonly<Record<string, string>>) => string,
): string {
  const failure: SessionOpenFailure = sessionOpenFailureOf(cause);
  const path = `weighing.failures.${failure}`;

  const owner = sessionOwnerNameOf(cause);
  if (owner === null) {
    return t(path);
  }
  return tf(path, { operator: owner });
}

/** The container, as the route table shows it. */
export function WeighingRoute({ client: given }: WeighingRouteProps = {}) {
  const { t, tf } = useText();
  const stationClient = useStationClient();
  const { batch } = useSession();
  const client = given ?? stationClient;
  const [state, setState] = useState<RouteState>({ kind: "loading" });

  const batchId = batch?.batchId ?? null;

  useEffect(() => {
    if (client === null || batchId === null) {
      return;
    }

    // The flag keeps a late answer from setting state on a container that has gone away.
    let isRunning = true;

    const open = async (): Promise<void> => {
      try {
        const [session, configuration, scales] = await Promise.all([
          startSession(client, batchId),
          readConfiguration(client),
          listScales(client),
        ]);

        if (!isRunning) {
          return;
        }

        setState({
          kind: "ready",
          sessionId: session.session.sessionId,
          reader: createStreamingLiveWeightReader({ client }),
          // The rule is the kernel's own, built from the station's configuration.
          rule: scaleSelectionRuleOf(configuration),
          scales,
        });
      } catch (cause) {
        if (!isRunning) {
          return;
        }
        setState({
          kind: "failed",
          message: sessionOpenMessage(cause, t, tf),
        });
      }
    };

    void open();

    return () => {
      isRunning = false;
    };
    // The effect is keyed on the batch id alone — a primitive — so it does not re-run when the
    // container re-renders.
  }, [client, batchId, t, tf]);

  if (client === null) {
    // A container with no API cannot weigh anything. The app always publishes the client, so this
    // is a wiring mistake rather than a state the operator can reach — and it is said as one.
    return (
      <div className="weighing-route weighing-route-error" role="alert">
        {t("errors.weighingFailed")}
      </div>
    );
  }

  if (batchId === null) {
    return (
      <div className="weighing-route weighing-route-error" role="alert">
        {t("weighing.noBatch")}
      </div>
    );
  }

  if (state.kind === "failed") {
    return (
      <div className="weighing-route weighing-route-error" role="alert">
        {state.message}
      </div>
    );
  }

  if (state.kind === "loading") {
    return (
      <div className="weighing-route weighing-route-loading" role="status">
        {t("weighing.loading")}
      </div>
    );
  }

  return (
    <WeighingScreen
      client={client}
      sessionId={state.sessionId}
      reader={state.reader}
      rule={state.rule}
      scales={state.scales}
    />
  );
}
