/** One scale as stored. Quantities are whole milligrams. */
export interface StoredScale {
  scaleId: string;
  name: string;
  capacityMg: number;
  resolutionMg: number;
  displayDecimals: number;
  /** Set by the calibration unit; null until a calibration date is known. */
  calibrationDueDate: Date | null;
}

/** The scale selection and "approaching" settings. There is exactly one. */
export interface StoredRule {
  thresholdMg: number;
  /** Basis points: 1000 is 10%. */
  approachingPercentageBasisPoints: number;
  /** The scale used at or below the threshold. */
  smallScaleId: string;
  /** The scale used above the threshold. */
  largeScaleId: string;
}

/** The tolerance used when a component has none of its own. One per scale. */
export interface StoredDefaultTolerance {
  scaleId: string;
  /** Basis points: 50 is 0.5%. */
  percentageBasisPoints: number;
  /** The tolerance never goes below this, whatever the percentage gives. */
  minimumMg: number;
}

/** Everything the weighing rules need, as stored. */
export interface StoredConfiguration {
  scales: StoredScale[];
  rule: StoredRule;
  defaultTolerances: StoredDefaultTolerance[];
}

/** The persistence boundary for the station configuration. The service depends on this, never on Prisma. */
export interface ConfigurationRepository {
  /** The whole configuration, or null when none has been stored yet. */
  read(): Promise<StoredConfiguration | null>;
  /** Replaces the whole configuration in one step: all of it is saved or none of it. */
  replace(configuration: StoredConfiguration): Promise<void>;
}
