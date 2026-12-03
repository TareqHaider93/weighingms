import {
  AppError,
  createScaleProfile,
  createScaleSelectionRule,
  isAppError,
  quantityFromMilligrams,
  type Quantity,
  type ScaleProfile,
  type ScaleSelectionRule,
} from "@weighingms/shared";
import type { Logger } from "pino";

import type {
  ConfigurationRepository,
  StoredConfiguration,
  StoredDefaultTolerance,
  StoredScale,
} from "./configuration-repository";

/** MongoDB integers in Prisma are 32-bit, so a larger value could not be stored. */
export const MAX_STORED_INTEGER = 2_147_483_647;
/** Percentages are whole basis points: 10000 is 100%. */
export const MAX_BASIS_POINTS = 10_000;

/** The tolerance used when a component has none of its own. */
export interface DefaultTolerance {
  /** Basis points: 50 is 0.5%. */
  percentageBasisPoints: number;
  minimumMg: Quantity;
}

export interface ConfiguredScale {
  profile: ScaleProfile;
  calibrationDueDate: Date | null;
  defaultTolerance: DefaultTolerance;
}

/** The validated configuration the weighing rules work from. Every value has passed the shared kernel's checks. */
export interface RuleConfiguration {
  scaleSelection: ScaleSelectionRule;
  /** Basis points: 1000 is 10%. */
  approachingPercentageBasisPoints: number;
  /** Smallest capacity first. */
  scales: readonly ConfiguredScale[];
}

export interface ScaleUpdate {
  scaleId: string;
  name?: string | undefined;
  capacityMg?: number | undefined;
  resolutionMg?: number | undefined;
  displayDecimals?: number | undefined;
}

export interface DefaultToleranceUpdate {
  scaleId: string;
  percentageBasisPoints?: number | undefined;
  minimumMg?: number | undefined;
}

/** What a supervisor may change. Anything left out stays as it is. */
export interface ConfigurationUpdate {
  thresholdMg?: number | undefined;
  approachingPercentageBasisPoints?: number | undefined;
  scales?: readonly ScaleUpdate[] | undefined;
  defaultTolerances?: readonly DefaultToleranceUpdate[] | undefined;
}

/** Who made the change, for the log. */
export interface ConfigurationActor {
  operatorId: string;
}

export interface ConfigurationService {
  /** The current configuration, validated. Answers 503 when it is missing or stored in an invalid state. */
  getRuleConfiguration(): Promise<RuleConfiguration>;
  /** Builds the whole new configuration first and saves it only when it is valid. */
  updateConfiguration(
    update: ConfigurationUpdate,
    actor: ConfigurationActor,
  ): Promise<RuleConfiguration>;
}

export interface ConfigurationServiceDependencies {
  repository: ConfigurationRepository;
  logger: Logger;
}

function invalidConfiguration(
  field: string,
  reason: string,
  details: Record<string, unknown> = {},
): AppError {
  return new AppError(
    "INVALID_CONFIGURATION",
    `Not a valid configuration: ${reason}`,
    { status: 400, details: { field, ...details } },
  );
}

function configurationUnavailable(reason: string, cause?: unknown): AppError {
  return new AppError(
    "CONFIGURATION_UNAVAILABLE",
    "The station configuration is not available",
    { status: 503, details: { reason }, cause },
  );
}

function assertStorable(configuration: StoredConfiguration): void {
  const values: [string, number][] = [
    ["thresholdMg", configuration.rule.thresholdMg],
    [
      "approachingPercentageBasisPoints",
      configuration.rule.approachingPercentageBasisPoints,
    ],
  ];
  for (const scale of configuration.scales) {
    values.push(
      [`scale ${scale.scaleId} capacityMg`, scale.capacityMg],
      [`scale ${scale.scaleId} resolutionMg`, scale.resolutionMg],
    );
  }
  for (const tolerance of configuration.defaultTolerances) {
    values.push(
      [
        `default tolerance ${tolerance.scaleId} percentageBasisPoints`,
        tolerance.percentageBasisPoints,
      ],
      [`default tolerance ${tolerance.scaleId} minimumMg`, tolerance.minimumMg],
    );
  }
  for (const [field, value] of values) {
    if (value > MAX_STORED_INTEGER) {
      throw invalidConfiguration(
        field,
        `${field} (${value.toString()}) does not fit a 32-bit integer; the largest allowed is ${MAX_STORED_INTEGER.toString()}`,
      );
    }
  }
}

function assertBasisPoints(field: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_BASIS_POINTS) {
    throw invalidConfiguration(
      field,
      `${field} must be a whole number of basis points from 1 to ${MAX_BASIS_POINTS.toString()}`,
    );
  }
}

function buildTolerance(
  stored: StoredDefaultTolerance,
  profile: ScaleProfile,
): DefaultTolerance {
  const field = `default tolerance ${stored.scaleId}`;
  assertBasisPoints(
    `${field} percentageBasisPoints`,
    stored.percentageBasisPoints,
  );
  if (!Number.isSafeInteger(stored.minimumMg) || stored.minimumMg <= 0) {
    throw invalidConfiguration(
      `${field} minimumMg`,
      `${field} minimumMg must be a whole number of milligrams above zero`,
    );
  }
  if (stored.minimumMg > profile.capacityMg) {
    throw invalidConfiguration(
      `${field} minimumMg`,
      `${field} minimumMg must not be above the capacity of the ${profile.name}`,
    );
  }
  return {
    percentageBasisPoints: stored.percentageBasisPoints,
    minimumMg: quantityFromMilligrams(stored.minimumMg),
  };
}

/**
 * Turns a stored configuration into the validated one. The scale rules are checked by the shared kernel's factories;
 * this only adds what the kernel does not know: 32-bit storage, basis points and the default tolerances.
 */
export function buildRuleConfiguration(
  stored: StoredConfiguration,
): RuleConfiguration {
  assertStorable(stored);

  const profiles = new Map<string, ScaleProfile>();
  for (const scale of stored.scales) {
    if (profiles.has(scale.scaleId)) {
      throw invalidConfiguration("scales", "two scales share one id", {
        scaleId: scale.scaleId,
      });
    }
    profiles.set(
      scale.scaleId,
      createScaleProfile({
        id: scale.scaleId,
        name: scale.name,
        capacityMg: scale.capacityMg,
        resolutionMg: scale.resolutionMg,
        displayDecimals: scale.displayDecimals,
      }),
    );
  }

  const small = profiles.get(stored.rule.smallScaleId);
  const large = profiles.get(stored.rule.largeScaleId);
  if (!small || !large) {
    throw invalidConfiguration(
      "rule",
      "the rule names a scale that is not defined",
    );
  }
  if (stored.rule.thresholdMg > small.capacityMg) {
    throw invalidConfiguration(
      "thresholdMg",
      `the threshold (${stored.rule.thresholdMg.toString()} mg) must not be above the capacity of the ${small.name} (${small.capacityMg.toString()} mg); change the threshold and that capacity together`,
    );
  }
  const scaleSelection = createScaleSelectionRule({
    thresholdMg: stored.rule.thresholdMg,
    atOrBelow: small,
    above: large,
  });

  assertBasisPoints(
    "approachingPercentageBasisPoints",
    stored.rule.approachingPercentageBasisPoints,
  );

  const tolerances = new Map<string, StoredDefaultTolerance>();
  for (const tolerance of stored.defaultTolerances) {
    if (!profiles.has(tolerance.scaleId) || tolerances.has(tolerance.scaleId)) {
      throw invalidConfiguration(
        "defaultTolerances",
        "a default tolerance names a scale that is not defined, or names one twice",
        { scaleId: tolerance.scaleId },
      );
    }
    tolerances.set(tolerance.scaleId, tolerance);
  }

  const scales = stored.scales
    .map((scale): ConfiguredScale => {
      const profile = profiles.get(scale.scaleId);
      const tolerance = tolerances.get(scale.scaleId);
      if (!profile || !tolerance) {
        throw invalidConfiguration(
          "defaultTolerances",
          "every scale needs a default tolerance",
          { scaleId: scale.scaleId },
        );
      }
      return {
        profile,
        calibrationDueDate: scale.calibrationDueDate,
        defaultTolerance: buildTolerance(tolerance, profile),
      };
    })
    .sort((a, b) => a.profile.capacityMg - b.profile.capacityMg);

  return {
    scaleSelection,
    approachingPercentageBasisPoints:
      stored.rule.approachingPercentageBasisPoints,
    scales,
  };
}

function indexByScale<T extends { scaleId: string }>(
  items: readonly T[],
  known: readonly StoredScale[],
  field: string,
): Map<string, T> {
  const byId = new Map<string, T>();
  for (const item of items) {
    if (!known.some((scale) => scale.scaleId === item.scaleId)) {
      throw invalidConfiguration(
        field,
        "the update names a scale that is not defined",
        { scaleId: item.scaleId },
      );
    }
    if (byId.has(item.scaleId)) {
      throw invalidConfiguration(
        field,
        "the update names the same scale twice",
        { scaleId: item.scaleId },
      );
    }
    byId.set(item.scaleId, item);
  }
  return byId;
}

/** Lays the update over the current configuration. Nothing is checked here: `buildRuleConfiguration` does that. */
function applyUpdate(
  current: StoredConfiguration,
  update: ConfigurationUpdate,
): StoredConfiguration {
  const scaleChanges = indexByScale(
    update.scales ?? [],
    current.scales,
    "scales",
  );
  const toleranceChanges = indexByScale(
    update.defaultTolerances ?? [],
    current.scales,
    "defaultTolerances",
  );

  return {
    scales: current.scales.map((scale) => {
      const change = scaleChanges.get(scale.scaleId);
      return {
        ...scale,
        name: change?.name ?? scale.name,
        capacityMg: change?.capacityMg ?? scale.capacityMg,
        resolutionMg: change?.resolutionMg ?? scale.resolutionMg,
        displayDecimals: change?.displayDecimals ?? scale.displayDecimals,
      };
    }),
    rule: {
      ...current.rule,
      thresholdMg: update.thresholdMg ?? current.rule.thresholdMg,
      approachingPercentageBasisPoints:
        update.approachingPercentageBasisPoints ??
        current.rule.approachingPercentageBasisPoints,
    },
    defaultTolerances: current.defaultTolerances.map((tolerance) => {
      const change = toleranceChanges.get(tolerance.scaleId);
      return {
        ...tolerance,
        percentageBasisPoints:
          change?.percentageBasisPoints ?? tolerance.percentageBasisPoints,
        minimumMg: change?.minimumMg ?? tolerance.minimumMg,
      };
    }),
  };
}

type FlatValue = string | number | null;

function flatten(configuration: StoredConfiguration): Map<string, FlatValue> {
  const flat = new Map<string, FlatValue>([
    ["thresholdMg", configuration.rule.thresholdMg],
    [
      "approachingPercentageBasisPoints",
      configuration.rule.approachingPercentageBasisPoints,
    ],
  ]);
  for (const scale of configuration.scales) {
    const prefix = `scale.${scale.scaleId}`;
    flat.set(`${prefix}.name`, scale.name);
    flat.set(`${prefix}.capacityMg`, scale.capacityMg);
    flat.set(`${prefix}.resolutionMg`, scale.resolutionMg);
    flat.set(`${prefix}.displayDecimals`, scale.displayDecimals);
  }
  for (const tolerance of configuration.defaultTolerances) {
    const prefix = `defaultTolerance.${tolerance.scaleId}`;
    flat.set(
      `${prefix}.percentageBasisPoints`,
      tolerance.percentageBasisPoints,
    );
    flat.set(`${prefix}.minimumMg`, tolerance.minimumMg);
  }
  return flat;
}

/** The fields that differ, with their old and new values, for the log. */
function changesBetween(
  before: StoredConfiguration,
  after: StoredConfiguration,
): { field: string; from: FlatValue; to: FlatValue }[] {
  const previous = flatten(before);
  const changes: { field: string; from: FlatValue; to: FlatValue }[] = [];
  for (const [field, to] of flatten(after)) {
    // Both sides come from the same shape, so every field of the new one is in the old one too.
    const from = previous.get(field) ?? null;
    if (from !== to) {
      changes.push({ field, from, to });
    }
  }
  return changes;
}

export function createConfigurationService({
  repository,
  logger,
}: ConfigurationServiceDependencies): ConfigurationService {
  async function readStored(): Promise<StoredConfiguration> {
    const stored = await repository.read();
    if (!stored) {
      throw configurationUnavailable("no configuration has been stored");
    }
    return stored;
  }

  return {
    async getRuleConfiguration() {
      const stored = await readStored();
      try {
        return buildRuleConfiguration(stored);
      } catch (error) {
        if (!isAppError(error)) {
          throw error;
        }
        logger.error(
          { err: error, code: error.code, details: error.details },
          "the stored configuration is not valid",
        );
        throw configurationUnavailable(
          "the stored configuration is not valid",
          error,
        );
      }
    },

    async updateConfiguration(update, actor) {
      const current = await readStored();
      const next = applyUpdate(current, update);
      // Built in full before anything is saved: an invalid update throws here and the old configuration stays.
      const built = buildRuleConfiguration(next);

      const changes = changesBetween(current, next);
      if (changes.length > 0) {
        await repository.replace(next);
        logger.info(
          { operatorId: actor.operatorId, changes },
          "station configuration changed",
        );
      }
      return built;
    },
  };
}
