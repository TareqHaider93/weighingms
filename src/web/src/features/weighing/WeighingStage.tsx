import type { ReactNode } from "react";

import { BandBar } from "./BandBar";
import { RecipeRail } from "./RecipeRail";
import { StatusLine } from "./StatusLine";
import { WeighingReadout } from "./WeighingReadout";
import type {
  BarModel,
  RailModel,
  ReadoutModel,
  StatusModel,
} from "./readout-model";

export interface WeighingStageProps {
  /** The rail as the screen shows it. */
  readonly rail: RailModel;
  /** The readout as the screen shows it. */
  readonly readout: ReadoutModel;
  /** The bar as the screen shows it. */
  readonly bar: BarModel;
  /** The status line as the screen shows it. */
  readonly status: StatusModel;
  /**
   * Called when the operator chooses a component in the rail.
   *
   * The rail does not select: the selection is the station's rule, and the screen that owns the
   * session makes the call.
   */
  readonly onSelect: ((chemicalId: string) => void) | undefined;
  /**
   * The header, above the readout.
   *
   * It is optional, so a stage rendered without one is exactly the stage that was rendered before
   * this prop existed.
   */
  readonly header?: ReactNode | undefined;
  /**
   * The precondition panel, above the readout.
   *
   * It is optional for the same reason the header is.
   */
  readonly preconditions?: ReactNode | undefined;
  /** The surplus panel, below the status line. */
  readonly surplus?: ReactNode | undefined;
  /** The action keys, below the surplus panel. */
  readonly actions?: ReactNode | undefined;
}

/**
 * The weighing stage: the recipe rail on the left, the readout, the band bar and the status line
 * on the right (mockup elements E4, E5, E7, E8 and E9).
 *
 * **The header, the preconditions, the surplus panel and the action keys are optional props.** The
 * stage is widened additively rather than replaced: every prop that existed before keeps its
 * meaning and its default, so the stage rendered with none of them is byte for byte the stage that
 * was rendered before. A screen that has them puts them in the mockup's own order — header, then
 * readout, then bar, then status, then surplus, then the keys — and a screen that has none is
 * unchanged.
 *
 * Every part takes its model as a prop and holds no logic of its own, so the whole screen can be
 * rendered — and tested — from a set of plain values.
 */
export function WeighingStage({
  rail,
  readout,
  bar,
  status,
  onSelect,
  header,
  preconditions,
  surplus,
  actions,
}: WeighingStageProps) {
  return (
    <div className="weigh-stage">
      <RecipeRail model={rail} onSelect={onSelect} />
      <section className="weigh-panel">
        {header}
        {preconditions}
        <WeighingReadout model={readout} />
        <BandBar model={bar} />
        <StatusLine model={status} />
        {surplus}
        {actions}
      </section>
    </div>
  );
}
