import { AppError } from "@weighingms/shared";

import type { OrgatexPort } from "../orgatex/orgatex-port";
import type { OrgatexBatchSummary } from "../orgatex/orgatex-types";
import type { ScanEvent } from "../scanner/scanner-types";

import type { BatchQueueService } from "./batch-queue-service";
import { recipeView, type RecipeView } from "./batch-recipe";
import {
  batchAlreadySelected,
  recipeNotLoaded,
} from "./batch-selection-errors";

/**
 * The batch the operator is working on, and the recipe that goes with it.
 *
 * The selection is held in memory and dies with the process. The durable association belongs to the weighing
 * session (unit 009); this is the station's working state, and it is the one place that says which batch is
 * open and what has to be weighed for it.
 *
 * The rule that shapes everything here: **the selection is all or nothing.** The batch is found, its eligibility
 * is checked and its recipe is read, and only when the recipe is in hand is the selection made. A failure
 * anywhere leaves the station exactly as it was, so there is never a selected batch without its recipe (FR-05).
 */

/** How long the recipe may take before the selection fails, in milliseconds. This is NFR-02's three seconds. */
export const RECIPE_LOAD_BUDGET_MS = 3_000;

/** The timer the recipe budget is spent on. It is injected so a test can drive the deadline by hand. */
export interface SelectionTimer {
  /** Runs the callback after `delayMs`, and returns a handle to stop it with. */
  start(callback: () => void, delayMs: number): unknown;
  /** Stops the timer started by `start`. */
  stop(handle: unknown): void;
}

/** The real timer: a `setTimeout` the service stops again when the recipe arrives first. */
export function createRealSelectionTimer(): SelectionTimer {
  return {
    start(callback, delayMs) {
      const handle = setTimeout(callback, delayMs);
      handle.unref?.();
      return handle;
    },
    stop(handle) {
      clearTimeout(handle as ReturnType<typeof setTimeout>);
    },
  };
}

/** The clock the elapsed time is measured with. */
export interface SelectionClock {
  /** The current instant, in milliseconds since the epoch. */
  now(): number;
}

/** The batch the operator has selected, and its recipe. */
export interface BatchSelection {
  /** The batch, in the queue's own terms. */
  readonly batch: OrgatexBatchSummary;
  /** The recipe that goes with it. */
  readonly recipe: RecipeView;
  /** When the selection was made, as an ISO timestamp. */
  readonly selectedAt: string;
  /** How long the recipe took to arrive, in milliseconds. */
  readonly recipeLoadedInMs: number;
}

/** What happened to a scanned label. */
export type ScanOutcomeKind = "selected" | "refused" | "ignored";

/** The outcome of the last scan the station handled, so the operator can be told what happened. */
export interface ScanOutcome {
  /** The code as it was read. */
  readonly code: string;
  /** What the station did with it. */
  readonly outcome: ScanOutcomeKind;
  /** Why it was refused, when it was refused. */
  readonly reason?: string;
  /** When it was handled, as an ISO timestamp. */
  readonly at: string;
}

export interface BatchSelectionService {
  /**
   * Selects a batch by its id: the way the operator touches a row.
   *
   * The batch must be eligible and its recipe must arrive within the budget. When either fails, nothing is
   * selected and the refusal is raised.
   */
  selectBatch(batchId: string): Promise<BatchSelection>;
  /**
   * Selects a batch by the code on its card: the way the operator scans.
   *
   * The code is looked up among the batches the outside system knows. A code that names no batch is refused, and
   * a batch that may not be started is refused with its reason.
   */
  selectBatchByCode(code: string): Promise<BatchSelection>;
  /** The open selection, or null when no batch is open. */
  getSelection(): BatchSelection | null;
  /**
   * The recipe of one batch, read on its own.
   *
   * This is the read-only view of a recipe for a caller that wants to know what a batch needs before the
   * operator picks it. Reading a recipe changes nothing: the selection is not made, and the open selection is
   * not touched. The recipe a selection carries comes with the selection itself.
   */
  getRecipe(batchId: string): Promise<RecipeView>;
  /**
   * Leaves the open selection, so another batch may be selected.
   *
   * Leaving is deliberate: a weighing that is interrupted ends with the operator's decision, not with the
   * station guessing.
   */
  leaveSelection(): void;
  /**
   * Handles a scan the device delivered.
   *
   * Only a batch card selects a batch. A scan of another kind of label is recorded as ignored, because what a
   * dyestuff barcode or a container tag means is another unit's business.
   */
  handleScan(scan: ScanEvent): Promise<ScanOutcome>;
  /** The outcome of the last scan the station handled, or null when it has handled none. */
  lastScanOutcome(): ScanOutcome | null;
}

export interface BatchSelectionDependencies {
  /** The outside system the batches and the recipes come from. */
  readonly orgatex: OrgatexPort;
  /** The queue's start check, which is where the eligibility rule lives (bolt 017). */
  readonly queue: Pick<BatchQueueService, "assertStartable">;
  /** The clock the elapsed time is measured with. */
  readonly clock: SelectionClock;
  /** The timer the recipe budget is spent on. */
  readonly timer?: SelectionTimer;
  /** How long the recipe may take, in milliseconds. NFR-02's three seconds by default. */
  readonly recipeBudgetMs?: number;
}

/** The outcome of a scan that was not a batch card. */
const IGNORED_SCAN: ScanOutcomeKind = "ignored";

function unknownBatch(batchId: string): AppError {
  return new AppError("BATCH_NOT_FOUND", "No batch has this id", {
    status: 404,
    details: { batchId },
  });
}

/**
 * The code on a batch card, matched against the batch id.
 *
 * The comparison ignores the case and the surrounding spaces, because a card reader and a keyboard differ in
 * those far more often than a batch id genuinely differs.
 */
function matchesCode(batchId: string, code: string): boolean {
  return batchId.trim().toLowerCase() === code.trim().toLowerCase();
}

/**
 * Why a refusal happened, in words the operator can act on.
 *
 * A typed refusal carries its reason in the details — the eligibility rule puts "Not released" there — so
 * the operator is shown the same text the queue shows on a disabled row, not a generic sentence.
 */
function reasonOf(error: unknown): string {
  if (error instanceof AppError) {
    const reason = error.details["reason"];
    if (typeof reason === "string" && reason !== "") {
      return reason;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : "the scan was refused";
}

export function createBatchSelectionService({
  orgatex,
  queue,
  clock,
  timer = createRealSelectionTimer(),
  recipeBudgetMs = RECIPE_LOAD_BUDGET_MS,
}: BatchSelectionDependencies): BatchSelectionService {
  /** The batch that is open, with its recipe. Null when no batch is open. */
  let selection: BatchSelection | null = null;
  /** The outcome of the last scan the station handled. */
  let lastOutcome: ScanOutcome | null = null;

  /**
   * Reads the recipe, and gives up when the budget runs out.
   *
   * The wait is bounded here rather than left to the adapter's own timeout, because the story asks for an error
   * within three seconds and a system that hangs is the case where the operator waits. The adapter's failure is
   * passed on unchanged; only the timeout is the station's own.
   */
  async function readRecipeWithinBudget(batchId: string): Promise<RecipeView> {
    let handle: unknown;

    const deadline = new Promise<never>((_resolve, reject) => {
      handle = timer.start(() => {
        reject(
          recipeNotLoaded(
            batchId,
            `the recipe did not arrive within ${recipeBudgetMs.toString()} ms`,
          ),
        );
      }, recipeBudgetMs);
    });

    // The recipe request is started once and kept, so the late answer of a request that ran over the budget is
    // swallowed rather than surfacing as an unhandled rejection.
    const request = orgatex.getRecipe(batchId).then(
      (recipe) => ({ recipe }),
      (error: unknown) => ({ error }),
    );

    try {
      const answer = await Promise.race([request, deadline]);
      if ("error" in answer) {
        throw answer.error;
      }
      return recipeView(answer.recipe);
    } finally {
      // The timer is stopped as soon as the recipe is in, so a fast recipe does not leave a timer running.
      timer.stop(handle);
    }
  }

  /**
   * Selects the batch, once it is known to be eligible and its recipe is in hand.
   *
   * The order is deliberate. The eligibility is checked first, so a batch that may not be started is refused
   * with its own reason rather than with the station's state — the operator is told what is wrong with the
   * batch they named. The open selection is checked next, so a batch that may be started but is not the open
   * one is refused because another batch is open. The recipe is read last, before the selection is made, so
   * a failure there leaves nothing selected.
   */
  async function select(batch: OrgatexBatchSummary): Promise<BatchSelection> {
    // The queue owns the eligibility rule, so the same reason text the queue shows is the one shown here.
    await queue.assertStartable(batch.batchId);

    if (selection !== null && selection.batch.batchId !== batch.batchId) {
      throw batchAlreadySelected(selection.batch.batchId);
    }

    const started = clock.now();
    const recipe = await readRecipeWithinBudget(batch.batchId);
    const loadedInMs = Math.max(0, clock.now() - started);

    const made: BatchSelection = {
      batch,
      recipe,
      selectedAt: new Date(started).toISOString(),
      recipeLoadedInMs: loadedInMs,
    };
    selection = made;
    return made;
  }

  /**
   * Finds the batch a scanned code names.
   *
   * The outside system's batches are the only place a batch is known, so the code is matched against them.
   */
  async function findByCode(code: string): Promise<OrgatexBatchSummary> {
    const trimmed = code.trim();
    if (trimmed === "") {
      throw unknownBatch(code);
    }
    const batches = await orgatex.getAllBatches();
    const found = batches.find((batch) => matchesCode(batch.batchId, trimmed));
    if (found === undefined) {
      throw unknownBatch(trimmed);
    }
    return found;
  }

  /**
   * Selects the batch a scanned code names.
   *
   * This is the same path the touch takes, once the code has been turned into a batch.
   */
  async function selectByCode(code: string): Promise<BatchSelection> {
    const found = await findByCode(code);
    return select(found);
  }

  async function handleScan(scan: ScanEvent): Promise<ScanOutcome> {
    if (scan.type !== "BATCH_CARD") {
      const outcome: ScanOutcome = {
        code: scan.code,
        outcome: IGNORED_SCAN,
        at: new Date(clock.now()).toISOString(),
      };
      lastOutcome = outcome;
      return outcome;
    }

    try {
      await selectByCode(scan.code);
      const outcome: ScanOutcome = {
        code: scan.code,
        outcome: "selected",
        at: new Date(clock.now()).toISOString(),
      };
      lastOutcome = outcome;
      return outcome;
    } catch (error) {
      // A refused scan changes nothing: the open selection stays exactly as it was. The reason is recorded so
      // the operator is told what happened rather than seeing nothing happen.
      const outcome: ScanOutcome = {
        code: scan.code,
        outcome: "refused",
        reason: reasonOf(error),
        at: new Date(clock.now()).toISOString(),
      };
      lastOutcome = outcome;
      return outcome;
    }
  }

  return {
    async selectBatch(batchId: string): Promise<BatchSelection> {
      const batches = await orgatex.getAllBatches();
      const found = batches.find((batch) => batch.batchId === batchId);
      if (found === undefined) {
        throw unknownBatch(batchId);
      }
      return select(found);
    },

    selectBatchByCode(code: string): Promise<BatchSelection> {
      return selectByCode(code);
    },

    getSelection() {
      return selection;
    },

    async getRecipe(batchId: string): Promise<RecipeView> {
      return readRecipeWithinBudget(batchId);
    },

    leaveSelection() {
      selection = null;
    },

    handleScan,

    lastScanOutcome() {
      return lastOutcome;
    },
  };
}
