import { createScaleProfile, type ScaleProfile } from "@weighingms/shared";

/** One of the dummy's training scales: its profile plus the facts the dummy owns. */
export interface DummyScaleDefinition {
  scaleId: string;
  profile: ScaleProfile;
  /** When the scale is next due for calibration, as an ISO timestamp. */
  calibrationDueDate: string;
  /** Whether the dummy is pretending the scale is plugged in. */
  isConnected: boolean;
}

/**
 * The two training scales of the unit brief: a Precision Scale (3 kg, 0.1 g) and a Heavy-Duty Scale
 * (32 kg, 1 g).
 *
 * The numbers are the same as the station's own seed configuration, and a test in
 * `src/api/tests/scale-profile-consistency.test.ts` asserts that they agree, so they cannot drift apart
 * unnoticed. The dummy may not import the seed configuration itself: the ESLint boundary keeps the dummy
 * free of API business logic.
 */
export const DUMMY_SCALES: readonly DummyScaleDefinition[] = [
  {
    scaleId: "precision",
    profile: createScaleProfile({
      id: "precision",
      name: "Precision Scale",
      capacityMg: 3_000_000,
      resolutionMg: 100,
      displayDecimals: 4,
    }),
    calibrationDueDate: "2027-03-31T00:00:00.000Z",
    isConnected: true,
  },
  {
    scaleId: "heavy-duty",
    profile: createScaleProfile({
      id: "heavy-duty",
      name: "Heavy-Duty Scale",
      capacityMg: 32_000_000,
      resolutionMg: 1_000,
      displayDecimals: 3,
    }),
    calibrationDueDate: "2027-01-31T00:00:00.000Z",
    isConnected: true,
  },
];

/** The mutable state of one scale: the seed plus what the dummy has put on it. */
export interface SeedScaleState {
  scaleId: string;
  profile: ScaleProfile;
  calibrationDueDate: string;
  isConnected: boolean;
  grossMg: number;
  tareMg: number;
}

/** The dummy's scales as fresh state, each starting empty and untared. */
export function createSeedScaleStates(): SeedScaleState[] {
  return DUMMY_SCALES.map((scale) => ({
    scaleId: scale.scaleId,
    profile: scale.profile,
    calibrationDueDate: scale.calibrationDueDate,
    isConnected: scale.isConnected,
    grossMg: 0,
    tareMg: 0,
  }));
}
