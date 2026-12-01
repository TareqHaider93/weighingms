import type { DecimalUnit } from "@weighingms/shared";

/**
 * Training data for the dummy OrgaTEX. It follows the mockup (docs/customize-weighing-station.html) and is a
 * proposed contract for training, never a claim about the real OrgaTEX.
 *
 * Quantities are served the way an outside system might send them: exact decimal text plus a unit, grams for dyes
 * and kilograms for auxiliaries. They are never turned into numbers here.
 */

export type BatchStatus = "QUEUED" | "RELEASED" | "WEIGHING" | "WEIGHED";
export type ComponentKind = "DYE" | "AUXILIARY";

export interface Measure {
  value: string;
  unit: DecimalUnit;
}

export interface RecipeComponent {
  position: number;
  code: string;
  name: string;
  kind: ComponentKind;
  target: Measure;
  tolerance: Measure;
  lotNumber: string;
}

export interface OrgatexBatch {
  batchId: string;
  orderNumber: string;
  machine: string;
  fabric: { description: string; weight: Measure };
  shade: string;
  status: BatchStatus;
  components: RecipeComponent[];
}

type UnnumberedComponent = Omit<RecipeComponent, "position">;

function dye(
  code: string,
  name: string,
  targetGrams: string,
  toleranceGrams: string,
  lotNumber: string,
): UnnumberedComponent {
  return {
    code,
    name,
    kind: "DYE",
    target: { value: targetGrams, unit: "g" },
    tolerance: { value: toleranceGrams, unit: "g" },
    lotNumber,
  };
}

function auxiliary(
  code: string,
  name: string,
  targetKilograms: string,
  toleranceKilograms: string,
  lotNumber: string,
): UnnumberedComponent {
  return {
    code,
    name,
    kind: "AUXILIARY",
    target: { value: targetKilograms, unit: "kg" },
    tolerance: { value: toleranceKilograms, unit: "kg" },
    lotNumber,
  };
}

function numbered(rows: UnnumberedComponent[]): RecipeComponent[] {
  return rows.map((row, index) => ({ position: index + 1, ...row }));
}

function recipeB24187(): RecipeComponent[] {
  return numbered([
    dye("DYE-1180", "Remazol Brill. Blue RSPL", "1240.0", "6.0", "2026-0341"),
    dye("DYE-2204", "Remazol Red RB", "386.0", "2.0", "2026-0298"),
    dye("DYE-4471", "Remazol Yellow RGB", "94.0", "0.5", "2026-0387"),
    auxiliary("AUX-0101", "Sodium Sulphate", "24.000", "0.120", "2026-0112"),
    auxiliary("AUX-0107", "Soda Ash", "9.600", "0.048", "2026-0155"),
  ]);
}

function recipeB24188(): RecipeComponent[] {
  return numbered([
    dye("DYE-1180", "Remazol Brill. Blue RSPL", "1343.0", "6.5", "2026-0341"),
    dye("DYE-2204", "Remazol Red RB", "418.0", "2.0", "2026-0298"),
    dye("DYE-4471", "Remazol Yellow RGB", "102.0", "0.5", "2026-0387"),
    auxiliary("AUX-0101", "Sodium Sulphate", "26.000", "0.130", "2026-0112"),
    auxiliary("AUX-0107", "Soda Ash", "10.400", "0.052", "2026-0155"),
  ]);
}

function recipeB24190(): RecipeComponent[] {
  return numbered([
    dye("DYE-1180", "Remazol Brill. Blue RSPL", "820.0", "4.0", "2026-0341"),
    dye("DYE-3310", "Remazol Black B", "1560.0", "8.0", "2026-0402"),
    dye("DYE-2204", "Remazol Red RB", "62.5", "0.5", "2026-0298"),
    auxiliary("AUX-0101", "Sodium Sulphate", "18.600", "0.093", "2026-0112"),
    auxiliary("AUX-0107", "Soda Ash", "6.200", "0.031", "2026-0155"),
    auxiliary("AUX-0215", "Acetic Acid 60%", "1.550", "0.010", "2026-0178"),
    auxiliary("AUX-0302", "Wetting Agent", "0.620", "0.006", "2026-0203"),
  ]);
}

function recipeB24191(): RecipeComponent[] {
  return numbered([
    dye("DYE-2204", "Remazol Red RB", "148.0", "1.0", "2026-0298"),
    dye("DYE-5518", "Remazol Violet 5R", "31.0", "0.3", "2026-0366"),
    auxiliary("AUX-0101", "Sodium Sulphate", "9.500", "0.048", "2026-0112"),
    auxiliary("AUX-0107", "Soda Ash", "3.800", "0.019", "2026-0155"),
  ]);
}

/** The seed: a fresh copy on every call, so a reset can never see an earlier change. */
export function createSeedBatches(): OrgatexBatch[] {
  return [
    {
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      fabric: {
        description: "100% CTN knit",
        weight: { value: "480", unit: "kg" },
      },
      shade: "Teal 4C",
      status: "RELEASED",
      components: recipeB24187(),
    },
    {
      batchId: "B-24188",
      orderNumber: "SO-9931",
      machine: "JET-07",
      fabric: {
        description: "100% CTN knit",
        weight: { value: "520", unit: "kg" },
      },
      shade: "Teal 4C",
      status: "QUEUED",
      components: recipeB24188(),
    },
    {
      batchId: "B-24190",
      orderNumber: "SO-9944",
      machine: "JET-02",
      fabric: {
        description: "CVC fleece",
        weight: { value: "310", unit: "kg" },
      },
      shade: "Navy 12",
      status: "RELEASED",
      components: recipeB24190(),
    },
    {
      batchId: "B-24191",
      orderNumber: "SO-9947",
      machine: "WINCH-01",
      fabric: {
        description: "Viscose jersey",
        weight: { value: "190", unit: "kg" },
      },
      shade: "Rose 08",
      status: "QUEUED",
      components: recipeB24191(),
    },
  ];
}
