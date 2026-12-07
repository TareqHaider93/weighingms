import { useCallback, useEffect, useMemo, useState } from "react";

import {
  formatKilograms,
  quantityFromMilligrams,
  selectScale,
  type ScaleProfile,
  type ScaleSelectionRule,
} from "@weighingms/shared";

import type { ApiClient } from "../../api/api-client";
import type {
  LiveWeightReader,
  ScaleSummary,
  WeighingContext,
} from "../../api/live-weight";
import type { SessionComponent } from "../../api/weighing-session";
import { useText } from "../../text/use-text";
import { ActionKeys } from "./ActionKeys";
import { ConfirmRefusalPanel } from "./ConfirmRefusalPanel";
import { OverrideForm } from "./OverrideForm";
import { PreconditionPanel } from "./PreconditionPanel";
import { QuitConfirm } from "./QuitConfirm";
import { SurplusPanel } from "./SurplusPanel";
import { WeighHeader } from "./WeighHeader";
import { WeighingStage } from "./WeighingStage";
import { actionModel } from "./action-model";
import { overrideFormState } from "./override-model";
import { preconditionModel } from "./precondition-model";
import {
  barModel,
  railModel,
  readoutModel,
  targetOf,
  type BarModel,
  type RailModel,
  type ReadoutModel,
  type StatusModel,
} from "./readout-model";
import { statusModel } from "./status-message";
import { surplusModel } from "./surplus-model";
import { useLiveWeight } from "./use-live-weight";
import { useWeighingActions } from "./use-weighing-actions";

/**
 * The weighing screen: the header, the preconditions, the live readout with the band bar, the
 * status line, the surplus panel and the action keys.
 *
 * **The screen is bolt 028's stage, widened.** The rail, the readout, the band bar and the status
 * line are not re-implemented here: the screen builds their models and hands them to
 * `WeighingStage`, which is where they are rendered. The four parts this bolt owns — the header,
 * the preconditions, the surplus panel and the keys — are passed in as optional props, so the
 * stage that existed before is untouched.
 *
 * **The screen decides nothing about the work.** Which scale is used is the rule's; whether a
 * confirmation may go ahead is the gate's; whether a weighing is over its target is the kernel's.
 * The screen asks and shows.
 */
export interface WeighingScreenProps {
  /** The API the screen talks to. */
  readonly client: ApiClient;
  /** The session being worked on. */
  readonly sessionId: string;
  /** The reader the live weight comes from. */
  readonly reader: LiveWeightReader;
  /** The scale-selection rule, when the station's configuration has been read. */
  readonly rule: ScaleSelectionRule | null;
  /** The scales the station has. */
  readonly scales: readonly ScaleSummary[];
  /** Called when the operator chooses a component in the rail. */
  readonly onSelect?: (chemicalId: string) => void;
}

/**
 * The readout of a recipe with nothing left to weigh.
 *
 * **Every cell reads "--", not zero.** A zero would look like a weighing that has been done, and
 * the operator would read a finished batch as an empty one.
 */
const EMPTY_READOUT: ReadoutModel = {
  nowText: "--",
  remainingText: "--",
  targetText: "--",
  targetValueText: "--",
  minText: "--",
  maxText: "--",
  remainingMg: 0,
  classification: null,
  isStable: false,
  isSettling: true,
};

/**
 * The band bar of a recipe with nothing left to weigh.
 *
 * The bar is drawn empty, with no band and no target line: there is no tolerance to draw, and a
 * band at a made-up position would be a tolerance the operator never had.
 */
const EMPTY_BAR: BarModel = {
  fillPercent: 0,
  bandStartPercent: 0,
  bandWidthPercent: 0,
  targetPercent: 0,
  fullScaleMg: 0,
  fullScaleText: "--",
  targetText: "--",
  minText: "--",
  maxText: "--",
  toleranceText: "--",
  classification: null,
};

/** The screen, as the operator sees it. */
export function WeighingScreen({
  client,
  sessionId,
  reader,
  rule,
  scales,
  onSelect,
}: WeighingScreenProps) {
  const text = useText();
  const actions = useWeighingActions({ client, sessionId });
  const [isQuitOpen, setIsQuitOpen] = useState(false);

  const component = actions.active;

  /**
   * Whether the component that was just weighed has been confirmed.
   *
   * **The station leaves its active pointer on the component it just weighed** — the weighing
   * record names it, so the pointer is where the audit trail points — but a component that is
   * `WEIGHED` is finished, and the panel must move on to the next one. The screen asks the
   * station's own view, so the fact is the station's and not the screen's.
   */
  const hasJustWeighed =
    actions.view?.active?.state === "WEIGHED" ||
    actions.view?.active?.state === "OVERRIDDEN";

  /**
   * The component the panel is about.
   *
   * **The panel shows the suggestion when nothing is chosen yet.** A session opens with no active
   * component — the operator picks the one to weigh from the rail — so the panel would otherwise be
   * blank, and a blank panel tells the operator nothing about what the station suggests next. The
   * *suggested* component is the station's own next one in recipe order, so showing its target is
   * showing the station's suggestion rather than one of the UI's own.
   *
   * **It changes nothing that may be acted on.** The action keys are gated on `component`, the one
   * that is actually active — so while nothing is chosen, every key stays disabled and says why.
   */
  const focused: SessionComponent | null =
    component ?? actions.view?.suggested ?? null;

  /**
   * The scale the rule selected for this component.
   *
   * **The scale is derived, never chosen** (FR-14). The rule is the shared kernel's own, so the
   * scale the screen names is the scale the station would choose, chosen by the same code.
   */
  const scale: ScaleProfile | null = useMemo(() => {
    if (focused === null || rule === null) {
      return null;
    }
    try {
      return selectScale(quantityFromMilligrams(focused.targetMg), rule);
    } catch {
      // A target the rule cannot serve is a case the station would refuse too, and the screen
      // shows no scale rather than one that cannot weigh the component.
      return null;
    }
  }, [focused, rule]);

  const scaleSummary: ScaleSummary | null = useMemo(() => {
    if (scale === null) {
      return null;
    }
    return scales.find((candidate) => candidate.scaleId === scale.id) ?? null;
  }, [scale, scales]);

  /** The weighing context the station classifies the live reading against. */
  const context: WeighingContext | null = useMemo(() => {
    if (component === null || scaleSummary === null) {
      return null;
    }
    return {
      targetMg: component.targetMg,
      toleranceMg: component.toleranceMg,
      scale: scaleSummary,
    };
  }, [component, scaleSummary]);

  const live = useLiveWeight({
    reader,
    scaleId: scale?.id ?? null,
    context,
    isActive: component !== null,
  });

  /**
   * The surplus report, read for the reading that is on the screen.
   *
   * **The report is asked for on every streamed reading**, so the panel shows the surplus of the
   * weight the operator is looking at and not of the one before it. It is a read and writes
   * nothing.
   */
  const liveNetMg = live.reading?.netMg ?? null;
  /**
   * The effect depends on `readReport` itself and not on the hook's whole result.
   *
   * The hook returns a fresh object on every render, so depending on it would re-read the report
   * on every render — and each read is a re-render, so the screen would ask the station for the
   * surplus forever. `readReport` is a `useCallback`, so it changes only when the client or the
   * session changes.
   */
  const readReport = actions.readReport;
  useEffect(() => {
    void readReport(liveNetMg);
  }, [readReport, liveNetMg]);

  /**
   * The flow's own actions, taken one by one.
   *
   * The hook returns a fresh object on every render, so depending on the whole thing would
   * re-create a handler on every render. Taking the callbacks themselves keeps the handlers
   * stable, because each one is a `useCallback` inside the hook.
   */
  const confirmWeighing = actions.confirm;
  const retareScale = actions.retare;

  /** The rail, as bolt 028's model builds it. */
  const rail: RailModel | null = useMemo(() => {
    if (actions.view === null || rule === null) {
      return null;
    }
    return railModel(actions.view, rule);
  }, [actions.view, rule]);

  const readout: ReadoutModel | null = useMemo(() => {
    if (focused === null || scale === null) {
      return null;
    }
    return readoutModel(targetOf(focused), scale, live.reading, live.result);
  }, [focused, live.reading, live.result, scale]);

  const bar: BarModel | null = useMemo(() => {
    if (focused === null || scale === null || scaleSummary === null) {
      return null;
    }
    return barModel(
      targetOf(focused),
      scale,
      scaleSummary.capacityMg,
      live.reading,
      live.result,
    );
  }, [focused, live.reading, live.result, scale, scaleSummary]);

  const status: StatusModel | null = useMemo(() => {
    if (focused === null || scale === null) {
      return null;
    }
    const result = live.result;
    const surplus =
      result?.surplus === null || result?.surplus === undefined
        ? null
        : formatKilograms(
            quantityFromMilligrams(result.surplus.amountMg),
            scale,
          );
    return statusModel(
      {
        classification: result?.classification ?? null,
        hints: result?.hints ?? null,
        isStable: live.reading?.isStable ?? false,
        // **The active component, not the focused one.** While nothing is chosen there is no
        // weighing to confirm, so the status line says "choose a component" rather than talking
        // about a weight that belongs to no one.
        hasComponent: component !== null,
        hasJustWeighed,
        isScaleAvailable: live.isAvailable,
        remainingText: readout?.remainingText ?? "--",
        surplusText: surplus,
      },
      text,
    );
  }, [
    component,
    focused,
    hasJustWeighed,
    live.isAvailable,
    live.reading,
    live.result,
    readout,
    scale,
    text,
  ]);

  /** The preconditions, as the model builds them. */
  const preconditions = useMemo(
    () => preconditionModel(component, text),
    [component, text],
  );

  /** The action keys, as the model decides them. */
  const keys = useMemo(
    () =>
      actionModel(
        {
          verdict: actions.verdict,
          classification: live.result?.classification ?? null,
          isPreconditionReady: preconditions.isReady,
          isWorking: actions.isWorking,
          hasComponent: component !== null,
        },
        text,
      ),
    [
      actions.isWorking,
      actions.verdict,
      component,
      live.result,
      preconditions.isReady,
      text,
    ],
  );

  /** The surplus panel, as the model builds it. */
  const surplus = useMemo(
    () => surplusModel(actions.report, scale, text),
    [actions.report, scale, text],
  );

  /** The override form, as the model builds it. */
  const override = useMemo(
    () => overrideFormState(actions.draft, text),
    [actions.draft, text],
  );

  /** Confirms the weighing with the reading that is on the screen. */
  const confirm = useCallback((): void => {
    if (live.reading === null) {
      return;
    }
    void confirmWeighing(live.reading.netMg);
  }, [confirmWeighing, live.reading]);

  /** Tares the scale the rule selected. */
  const retare = useCallback((): void => {
    if (scale === null || context === null) {
      return;
    }
    void retareScale(scale.id, context);
  }, [context, retareScale, scale]);

  /**
   * The rail's row tap.
   *
   * **The screen selects on its own.** A tap on a row is the operator choosing which component to
   * weigh, and the station's `select` route is what makes that choice real. A caller that wants to
   * do something else with the tap — a test, or a screen that owns the session itself — may say so
   * with `onSelect`; the screen's own selection is the default.
   */
  const selectComponent = useCallback(
    (chemicalId: string): void => {
      if (onSelect !== undefined) {
        onSelect(chemicalId);
        return;
      }
      void actions.select(chemicalId);
    },
    [actions, onSelect],
  );

  /**
   * The rail, and the panel beside it.
   *
   * **The rail is shown before anything else is ready.** The rail is how the operator chooses the
   * component to weigh, so a screen that hides it until the panel is ready is a screen the
   * operator cannot use. The panel waits for the session and the rule; the rail only needs the
   * session.
   */
  if (rail === null) {
    return (
      <div className="weigh-screen">
        <div className="weigh-panel" role="status">
          {text.t("weighing.loading")}
        </div>
      </div>
    );
  }

  /**
   * The panel, when there is nothing to weigh.
   *
   * **A recipe with nothing left is not a broken screen.** Every component is weighed, so there is
   * no target to draw and no weight to judge — and the rail says so on its own. The panel says the
   * same thing in words.
   */
  if (readout === null || bar === null || status === null) {
    return (
      <div className="weigh-screen">
        <WeighingStage
          rail={rail}
          readout={EMPTY_READOUT}
          bar={EMPTY_BAR}
          status={{
            situation: "NO_COMPONENT",
            text: text.t("status.situations.NO_COMPONENT"),
            hints: [],
            classification: null,
            isAlert: false,
          }}
          onSelect={selectComponent}
        />
      </div>
    );
  }

  return (
    <div className="weigh-screen">
      <WeighingStage
        rail={rail}
        readout={readout}
        bar={bar}
        status={status}
        onSelect={selectComponent}
        header={
          // **The focused component, not the active one.** The header and the readout are the same
          // panel, so they must name the same chemical: while nothing is chosen the panel shows
          // the station's suggestion, and a header that said "no chemical is being weighed" beside
          // a readout showing that chemical's target would contradict itself.
          <WeighHeader component={focused} scaleName={scale?.name ?? null} />
        }
        preconditions={
          <PreconditionPanel
            model={preconditions}
            isWorking={actions.isWorking}
            mismatch={
              actions.failure === "identityMismatch"
                ? text.t("preconditions.mismatch")
                : null
            }
            scannedCode={actions.scannedCode}
          />
        }
        surplus={<SurplusPanel model={surplus} />}
        actions={
          <ActionKeys
            model={keys}
            workingAction={actions.workingAction}
            onConfirm={confirm}
            onRetare={retare}
            onQuit={() => {
              setIsQuitOpen(true);
            }}
            onOverride={() => {
              actions.openOverride();
            }}
          />
        }
      />

      <ConfirmRefusalPanel
        isVisible={actions.failure === "confirmRefused"}
        reasons={actions.refusalReasons}
        message={actions.refusalMessage}
      />

      <QuitConfirm
        isOpen={isQuitOpen}
        onConfirm={() => {
          setIsQuitOpen(false);
          void actions.quit();
        }}
        onCancel={() => {
          setIsQuitOpen(false);
        }}
      />

      {actions.isOverrideOpen ? (
        <OverrideForm
          draft={actions.draft}
          model={override}
          isWorking={actions.isWorking}
          onChange={actions.setDraft}
          onSubmit={() => {
            if (live.reading === null) {
              return;
            }
            void actions.override(actions.draft, live.reading.netMg);
          }}
          onCancel={actions.closeOverride}
        />
      ) : null}
    </div>
  );
}
