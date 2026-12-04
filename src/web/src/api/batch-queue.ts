import type { ApiClient } from "./api-client";

/**
 * The batch queue, as the API reports it.
 *
 * The types mirror `GET /batches` and the selection routes exactly. The UI reads the **selectable
 * flag** and the **reason** the API sends, and it never decides for itself whether a batch may be
 * started: the eligibility rule belongs to the server, and a row the operator may not touch carries
 * the server's own reason for why not.
 *
 * The status is the outside system's own vocabulary and is deliberately **not** closed: an outside
 * system may add a state, and the station must not fail when it does.
 */

/** One row of the queue, as the API sends it. */
export interface BatchQueueEntry {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly fabricDescription: string;
  readonly shade: string;
  readonly componentCount: number;
  /** The outside system's state for this batch. */
  readonly status: string;
  /** Whether the operator may start this batch. */
  readonly selectable: boolean;
  /** Why not, when the batch cannot be started. */
  readonly reason?: string;
}

/** The whole queue, in one read. */
export interface BatchQueue {
  readonly batches: readonly BatchQueueEntry[];
}

/** The batch as the selection carries it. */
export interface SelectedBatch {
  readonly batchId: string;
  readonly orderNumber: string;
  readonly machine: string;
  readonly fabricDescription: string;
  readonly shade: string;
  readonly componentCount: number;
  readonly status: string;
}

/** One component of a recipe, as the selection carries it. */
export interface SelectedComponent {
  readonly chemicalId: string;
  readonly name: string;
  readonly kind: string;
  /** The quantity to weigh, in whole milligrams. */
  readonly targetMg: number;
  /** The permitted deviation, in whole milligrams. */
  readonly toleranceMg: number;
  /** The unit of `targetMg` and `toleranceMg`. The station has exactly one. */
  readonly unit: string;
  /** Where the component sits in the recipe. */
  readonly sequence: number;
  /** The lot the recipe proposes for this chemical. */
  readonly proposedLot: string;
}

/** The recipe that goes with a selection. */
export interface SelectedRecipe {
  readonly batchId: string;
  readonly shade: string;
  readonly components: readonly SelectedComponent[];
}

/** The batch the operator is working on, and the recipe that goes with it. */
export interface BatchSelection {
  readonly batch: SelectedBatch;
  readonly recipe: SelectedRecipe;
  /** When the selection was made, as an ISO timestamp. */
  readonly selectedAt: string;
  /** How long the recipe took to arrive, in milliseconds. */
  readonly recipeLoadedInMs: number;
}

/** What happened to a scanned label. */
export type ScanOutcomeKind = "selected" | "refused" | "ignored";

/** The outcome of the last scan the station handled. */
export interface ScanOutcome {
  readonly code: string;
  readonly outcome: ScanOutcomeKind;
  /** Why it was refused, when it was refused. */
  readonly reason?: string;
  readonly at: string;
}

/** The open selection and the last scan, as `GET /batches/selection` answers them. */
export interface SelectionReading {
  readonly selection: BatchSelection | null;
  readonly lastScan: ScanOutcome | null;
}

/**
 * Reads the queue.
 *
 * The route reads through the outside system on every call and holds nothing, so the list cannot go
 * stale on the server side. A failure is passed on as it came: the operator sees an error, not an
 * empty list that looks like there is no work.
 */
export async function readBatchQueue(client: ApiClient): Promise<BatchQueue> {
  const queue = await client.get<BatchQueue>("/batches");
  return { batches: queue.batches ?? [] };
}

/**
 * Selects a batch by touching its row.
 *
 * The answer carries the batch and its recipe together, because the station never holds one without
 * the other. A batch that may not be started is refused with `409` and the reason the operator sees.
 */
export async function selectBatch(
  client: ApiClient,
  batchId: string,
): Promise<BatchSelection> {
  return await client.post<BatchSelection>("/batches/select", { batchId });
}

/**
 * Selects a batch by the code on its card.
 *
 * The code is the batch id on the card. A code that names no batch is refused with `404`, and a
 * batch that may not be started is refused with `409` and its reason.
 */
export async function selectBatchByCode(
  client: ApiClient,
  code: string,
): Promise<BatchSelection> {
  return await client.post<BatchSelection>("/batches/select/scan", { code });
}

/** Reads the open selection and the outcome of the last scan. */
export async function readSelection(
  client: ApiClient,
): Promise<SelectionReading> {
  const reading = await client.get<SelectionReading>("/batches/selection");
  return {
    selection: reading.selection ?? null,
    lastScan: reading.lastScan ?? null,
  };
}
