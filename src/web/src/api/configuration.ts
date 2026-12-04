import {
  createScaleProfile,
  createScaleSelectionRule,
  type ScaleSelectionRule,
} from "@weighingms/shared";

import type { ApiClient } from "./api-client";

/**
 * The station's rule configuration, as `GET /config` reports it.
 *
 * The UI reads it for one thing: **which scale a component is weighed on**. FR-11's rule is the
 * station's rule — a threshold and the two scales it chooses between — and the configuration is
 * where the station keeps it. The UI turns the view into the shared kernel's own
 * `ScaleSelectionRule` and calls the kernel's `selectScale`, so the rail's "selected scale" is
 * the scale the station would choose, chosen by the same code.
 */

/** One scale, as the configuration names it. */
export interface ConfiguredScale {
  readonly scaleId: string;
  readonly name: string;
  readonly capacityMg: number;
  readonly resolutionMg: number;
  readonly displayDecimals: number;
  readonly calibrationDueDate: string | null;
}

/** The scale-selection rule, as the configuration names it. */
export interface ConfiguredScaleRule {
  readonly thresholdMg: number;
  /** The scale used for a target at or below the threshold. */
  readonly smallScaleId: string;
  /** The scale used for a target above the threshold. */
  readonly largeScaleId: string;
}

/** The whole configuration. */
export interface ConfigurationView {
  readonly scales: readonly ConfiguredScale[];
  readonly rule: ConfiguredScaleRule;
}

/** The configuration as the browser receives it. */
export interface ConfigurationBody {
  readonly scales: readonly ConfiguredScale[];
  readonly rule: {
    readonly thresholdMg: number;
    readonly approachingPercentageBasisPoints: number;
    readonly smallScaleId: string;
    readonly largeScaleId: string;
  };
  readonly defaultTolerances: readonly unknown[];
}

/** Reads the station's rule configuration. */
export async function readConfiguration(
  client: ApiClient,
): Promise<ConfigurationView> {
  const body = await client.get<ConfigurationBody>("/config");
  return {
    scales: body.scales,
    rule: {
      thresholdMg: body.rule.thresholdMg,
      smallScaleId: body.rule.smallScaleId,
      largeScaleId: body.rule.largeScaleId,
    },
  };
}

/**
 * The configuration turned into the shared kernel's scale-selection rule.
 *
 * The rule is built by the kernel's own factory, so the UI cannot build a rule the kernel would
 * refuse — a threshold above the first scale's capacity, say, or two scales in the wrong order.
 *
 * **The rule is null when the configuration does not name two scales.** A configuration with one
 * scale cannot choose between two, and the UI says so rather than inventing a second one.
 */
export function scaleSelectionRuleOf(
  configuration: ConfigurationView,
): ScaleSelectionRule | null {
  const small = configuration.scales.find(
    (scale) => scale.scaleId === configuration.rule.smallScaleId,
  );
  const large = configuration.scales.find(
    (scale) => scale.scaleId === configuration.rule.largeScaleId,
  );
  if (small === undefined || large === undefined) {
    return null;
  }

  return createScaleSelectionRule({
    thresholdMg: configuration.rule.thresholdMg,
    atOrBelow: createScaleProfile({
      id: small.scaleId,
      name: small.name,
      capacityMg: small.capacityMg,
      resolutionMg: small.resolutionMg,
      displayDecimals: small.displayDecimals,
    }),
    above: createScaleProfile({
      id: large.scaleId,
      name: large.name,
      capacityMg: large.capacityMg,
      resolutionMg: large.resolutionMg,
      displayDecimals: large.displayDecimals,
    }),
  });
}
