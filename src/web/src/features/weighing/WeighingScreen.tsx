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
   * The scale the rule selected for this component.
   *
   * **The scale is derived, never chosen** (FR-14). The rule is the shared kernel's own, so the
   * scale the screen names is the scale the station would choose, chosen by the same code.
   */
  const scale: ScaleProfile | null = useMemo(() => {
    if (component === null || rule === null) {
      return null;
    }
    try {
      return selectScale(quantityFromMilligrams(component.targetMg), rule);
    } catch {
      // A target the rule cannot serve is a case the station would refuse too, and the screen
      // shows no scale rather than one that cannot weigh the component.
      return null;
    }
  }, [component, rule]);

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
    if (component === null || scale === null) {
      return null;
    }
    return readoutModel(targetOf(component), scale, live.reading, live.result);
  }, [component, live.reading, live.result, scale]);

  const bar: BarModel | null = useMemo(() => {
    if (component === null || scale === null || scaleSummary === null) {
      return null;
    }
    return barModel(
      targetOf(component),
      scale,
      scaleSummary.capacityMg,
      live.reading,
      live.result,
    );
  }, [component, live.reading, live.result, scale, scaleSummary]);

  const status: StatusModel | null = useMemo(() => {
    if (component === null || scale === null) {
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
        hasComponent: component !== null,
        isScaleAvailable: live.isAvailable,
        remainingText: readout?.remainingText ?? "--",
        surplusText: surplus,
      },
      text,
    );
  }, [
    component,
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

  if (rail === null || readout === null || bar === null || status === null) {
    return <div className="weigh-screen" />;
  }

  return (
    <div className="weigh-screen">
      <WeighingStage
        rail={rail}
        readout={readout}
        bar={bar}
        status={status}
        onSelect={onSelect}
        header={
          <WeighHeader component={component} scaleName={scale?.name ?? null} />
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
