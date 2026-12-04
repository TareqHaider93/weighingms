import { AppError } from "@weighingms/shared";
import { describe, expect, it } from "vitest";

import type { OrgatexPort } from "../orgatex/orgatex-port";
import type {
  OrgatexBatchSummary,
  OrgatexRecipe,
} from "../orgatex/orgatex-types";
import type { ScanEvent } from "../scanner/scanner-types";

import { createBatchQueueService } from "./batch-queue-service";
import {
  createBatchSelectionService,
  createRealSelectionTimer,
  type SelectionTimer,
} from "./batch-selection";

function batch(
  overrides: Partial<OrgatexBatchSummary> = {},
): OrgatexBatchSummary {
  return {
    batchId: "B-24187",
    orderNumber: "SO-9931",
    machine: "JET-04",
    fabricDescription: "100% CTN knit",
    shade: "Teal 4C",
    componentCount: 5,
    status: "RELEASED",
    ...overrides,
  };
}

function recipe(batchId = "B-24187", components = 1): OrgatexRecipe {
  return {
    batchId,
    shade: "Teal 4C",
    components: Array.from({ length: components }, (_unused, index) => ({
      position: index + 1,
      code: `DYE-${(1180 + index).toString()}`,
      name: `Chemical ${(index + 1).toString()}`,
      kind: "DYE" as const,
      target: 1_240_000 as OrgatexRecipe["components"][number]["target"],
      tolerance: 6_000 as OrgatexRecipe["components"][number]["tolerance"],
      lotNumber: "2026-0341",
    })),
  };
}

/** A timer the test fires by hand, so no test ever waits for real time to pass. */
class ManualTimer implements SelectionTimer {
  readonly delays: number[] = [];
  private callback: (() => void) | null = null;
  private stopped = false;
  private isArmed = false;
  private waiter: (() => void) | null = null;

  start(callback: () => void, delayMs: number): unknown {
    this.delays.push(delayMs);
    this.callback = callback;
    this.stopped = false;
    this.isArmed = true;
    this.waiter?.();
    this.waiter = null;
    return { callback };
  }

  stop(): void {
    this.stopped = true;
  }

  /** Fires the deadline, as the clock would when the budget runs out. */
  expire(): void {
    this.callback?.();
  }

  /** Resolves once the timer has been armed, so a test knows the deadline is waiting. */
  armed(): Promise<void> {
    if (this.isArmed) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.waiter = resolve;
    });
  }

  get isStopped(): boolean {
    return this.stopped;
  }
}

/** A clock the test moves by hand. */
class ManualClock {
  constructor(private current = 1_000) {}
  now(): number {
    return this.current;
  }
  advance(ms: number): void {
    this.current += ms;
  }
}

interface Harness {
  service: ReturnType<typeof createBatchSelectionService>;
  timer: ManualTimer;
  clock: ManualClock;
  /** Lets the held recipe come back, so a test can decide when it arrives. */
  release(): void;
}

function harness(
  options: {
    batches?: OrgatexBatchSummary[];
    recipes?: Record<string, OrgatexRecipe>;
    recipeFailure?: AppError;
    adapterFailure?: AppError;
    budgetMs?: number;
    /** Keeps the recipe from coming back until the test releases it. */
    holdTheRecipe?: boolean;
  } = {},
): Harness {
  const batches = options.batches ?? [batch()];
  const recipes = options.recipes ?? { "B-24187": recipe() };
  const timer = new ManualTimer();
  const clock = new ManualClock();

  /** The gate the held recipe waits at, when the test holds it. */
  let openTheGate: (() => void) | null = null;

  const orgatex: OrgatexPort = {
    async getAllBatches() {
      if (options.adapterFailure) {
        throw options.adapterFailure;
      }
      return batches;
    },
    async getReleasedBatches() {
      if (options.adapterFailure) {
        throw options.adapterFailure;
      }
      return batches.filter((candidate) => candidate.status === "RELEASED");
    },
    async getRecipe(batchId: string) {
      if (options.recipeFailure) {
        throw options.recipeFailure;
      }
      const found = recipes[batchId];
      if (found === undefined) {
        throw new AppError("ORGTEX_RESPONSE_INVALID", "unusable response", {
          status: 502,
        });
      }
      if (options.holdTheRecipe === true) {
        await new Promise<void>((resolve) => {
          openTheGate = resolve;
        });
      }
      return found;
    },
  };

  const queue = createBatchQueueService({ orgatex });

  return {
    service: createBatchSelectionService({
      orgatex,
      queue,
      clock,
      timer,
      ...(options.budgetMs === undefined
        ? {}
        : { recipeBudgetMs: options.budgetMs }),
    }),
    timer,
    clock,
    release() {
      openTheGate?.();
    },
  };
}

function scan(code: string, type: ScanEvent["type"] = "BATCH_CARD"): ScanEvent {
  return {
    eventId: "evt-1",
    type,
    code,
    scannedAt: "2026-12-04T08:00:00.000Z",
  };
}

describe("the batch selection service", () => {
  describe("selecting a batch by touching its row", () => {
    it("selects the batch and brings its recipe with it", async () => {
      const { service } = harness({
        recipes: { "B-24187": recipe("B-24187", 5) },
      });

      const selection = await service.selectBatch("B-24187");

      expect(selection.batch.batchId).toBe("B-24187");
      expect(selection.batch.orderNumber).toBe("SO-9931");
      expect(selection.batch.shade).toBe("Teal 4C");
      expect(selection.recipe.batchId).toBe("B-24187");
      expect(selection.recipe.components).toHaveLength(5);
    });

    it("gives every component its chemical id, name, target, unit and tolerance", async () => {
      const { service } = harness();

      const selection = await service.selectBatch("B-24187");

      expect(selection.recipe.components[0]).toEqual({
        chemicalId: "DYE-1180",
        name: "Chemical 1",
        kind: "DYE",
        targetMg: 1_240_000,
        toleranceMg: 6_000,
        unit: "mg",
        sequence: 1,
        proposedLot: "2026-0341",
      });
    });

    it("answers 404 for a batch the outside system does not know", async () => {
      const { service } = harness();

      const error = await service.selectBatch("B-99999").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_NOT_FOUND");
      expect(error?.status).toBe(404);
    });

    it("refuses a batch that may not be started, with the reason", async () => {
      const { service } = harness({
        batches: [batch({ status: "QUEUED" })],
      });

      const error = await service.selectBatch("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_NOT_ELIGIBLE");
      expect(error?.status).toBe(409);
      expect(error?.details["reason"]).toBe("Not released");
    });

    it("leaves nothing selected when the batch may not be started", async () => {
      const { service } = harness({
        batches: [batch({ status: "QUEUED" })],
      });

      await service.selectBatch("B-24187").catch(() => undefined);

      expect(service.getSelection()).toBeNull();
    });
  });

  describe("selecting a batch by scanning its card", () => {
    it("selects the same batch as touching its row", async () => {
      const { service } = harness();

      const byScan = await service.selectBatchByCode("B-24187");

      expect(byScan.batch.batchId).toBe("B-24187");
      expect(byScan.recipe.batchId).toBe("B-24187");
      expect(byScan.recipe.components).toHaveLength(1);
    });

    it("ignores the case and the spaces around the code", async () => {
      const { service } = harness();

      const selection = await service.selectBatchByCode("  b-24187 ");

      expect(selection.batch.batchId).toBe("B-24187");
    });

    it("answers 404 for an unknown code and changes nothing", async () => {
      const { service } = harness();

      const error = await service.selectBatchByCode("B-99999").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_NOT_FOUND");
      expect(error?.status).toBe(404);
      expect(service.getSelection()).toBeNull();
    });

    it("answers 404 for a blank code", async () => {
      const { service } = harness();

      const error = await service.selectBatchByCode("   ").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_NOT_FOUND");
      expect(service.getSelection()).toBeNull();
    });

    it("refuses a scanned batch that is not eligible, with the reason", async () => {
      const { service } = harness({
        batches: [batch({ status: "QUEUED" })],
      });

      const error = await service.selectBatchByCode("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_NOT_ELIGIBLE");
      expect(error?.status).toBe(409);
      expect(error?.details["reason"]).toBe("Not released");
      expect(service.getSelection()).toBeNull();
    });
  });

  describe("the open selection", () => {
    it("holds the selected batch and its recipe together", async () => {
      const { service } = harness();

      await service.selectBatch("B-24187");

      const held = service.getSelection();
      expect(held?.batch.batchId).toBe("B-24187");
      expect(held?.recipe.batchId).toBe("B-24187");
    });

    it("refuses another batch while one is open, and keeps the open one", async () => {
      const { service } = harness({
        batches: [batch(), batch({ batchId: "B-24190" })],
        recipes: { "B-24187": recipe(), "B-24190": recipe("B-24190") },
      });

      await service.selectBatch("B-24187");

      const error = await service.selectBatch("B-24190").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_ALREADY_SELECTED");
      expect(error?.status).toBe(409);
      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("gives the batch's own reason when the named batch may not be started, even while one is open", async () => {
      const { service } = harness({
        batches: [batch(), batch({ batchId: "B-24188", status: "QUEUED" })],
        recipes: { "B-24187": recipe() },
      });

      await service.selectBatch("B-24187");

      const error = await service.selectBatch("B-24188").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      // The operator is told what is wrong with the batch they named, not that the station is busy.
      expect(error?.code).toBe("BATCH_NOT_ELIGIBLE");
      expect(error?.details["reason"]).toBe("Not released");
      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("refuses a scan of another batch's card while one is open", async () => {
      const { service } = harness({
        batches: [batch(), batch({ batchId: "B-24190" })],
        recipes: { "B-24187": recipe(), "B-24190": recipe("B-24190") },
      });

      await service.selectBatch("B-24187");

      const error = await service.selectBatchByCode("B-24190").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("BATCH_ALREADY_SELECTED");
      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("allows the batch that is already open to be selected again", async () => {
      const { service } = harness();

      await service.selectBatch("B-24187");
      const again = await service.selectBatch("B-24187");

      expect(again.batch.batchId).toBe("B-24187");
      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("allows another batch to be selected after the open one is left", async () => {
      const { service } = harness({
        batches: [batch(), batch({ batchId: "B-24190" })],
        recipes: { "B-24187": recipe(), "B-24190": recipe("B-24190") },
      });

      await service.selectBatch("B-24187");
      service.leaveSelection();

      const next = await service.selectBatch("B-24190");

      expect(next.batch.batchId).toBe("B-24190");
      expect(service.getSelection()?.batch.batchId).toBe("B-24190");
    });

    it("holds nothing after the open batch is left", async () => {
      const { service } = harness();

      await service.selectBatch("B-24187");
      service.leaveSelection();

      expect(service.getSelection()).toBeNull();
    });
  });

  describe("the recipe budget", () => {
    it("gives the recipe three seconds by default", async () => {
      const { service, timer } = harness();

      await service.selectBatch("B-24187");

      expect(timer.delays).toEqual([3_000]);
    });

    it("fails when the recipe does not arrive in time, and selects nothing", async () => {
      const { service, timer } = harness({ holdTheRecipe: true });
      const pending = service.selectBatch("B-24187");
      // The deadline is reached before the recipe comes back.
      await timer.armed();
      timer.expire();

      const error = await pending.then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("RECIPE_NOT_LOADED");
      expect(error?.status).toBe(504);
      expect(service.getSelection()).toBeNull();
    });

    it("stops the timer as soon as the recipe is in", async () => {
      const { service, timer } = harness();

      await service.selectBatch("B-24187");

      expect(timer.isStopped).toBe(true);
    });

    it("reports how long the recipe took", async () => {
      const { service, clock, timer, release } = harness({
        holdTheRecipe: true,
      });

      const pending = service.selectBatch("B-24187");
      await timer.armed();
      clock.advance(41);
      release();

      const selection = await pending;

      expect(selection.recipeLoadedInMs).toBe(41);
    });
  });

  describe("a recipe that cannot be used", () => {
    it("refuses a recipe with no components, and selects nothing", async () => {
      const { service } = harness({
        recipes: { "B-24187": recipe("B-24187", 0) },
      });

      const error = await service.selectBatch("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("RECIPE_INVALID");
      expect(error?.status).toBe(502);
      expect(service.getSelection()).toBeNull();
    });

    it("passes on the outside system's failure", async () => {
      const failure = new AppError(
        "ORGTEX_UNAVAILABLE",
        "The OrgaTEX system is not available",
        { status: 503 },
      );
      const { service } = harness({ recipeFailure: failure });

      const error = await service.selectBatch("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error).toBe(failure);
      expect(service.getSelection()).toBeNull();
    });
  });

  describe("a scan the device delivered", () => {
    it("selects the batch the card names", async () => {
      const { service } = harness();

      const outcome = await service.handleScan(scan("B-24187"));

      expect(outcome.outcome).toBe("selected");
      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("records the outcome of the scan", async () => {
      const { service } = harness();

      await service.handleScan(scan("B-24187"));

      expect(service.lastScanOutcome()?.outcome).toBe("selected");
      expect(service.lastScanOutcome()?.code).toBe("B-24187");
    });

    it("refuses an unknown code and changes nothing", async () => {
      const { service } = harness();

      const outcome = await service.handleScan(scan("B-99999"));

      expect(outcome.outcome).toBe("refused");
      expect(service.getSelection()).toBeNull();
    });

    it("refuses the card of another batch while one is open, and keeps the open one", async () => {
      const { service } = harness({
        batches: [batch(), batch({ batchId: "B-24190" })],
        recipes: { "B-24187": recipe(), "B-24190": recipe("B-24190") },
      });

      await service.selectBatch("B-24187");
      const outcome = await service.handleScan(scan("B-24190"));

      expect(outcome.outcome).toBe("refused");
      expect(outcome.reason).toBe("Another batch is already selected");
      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("shows the reason when the scanned batch may not be started", async () => {
      const { service } = harness({
        batches: [batch({ status: "QUEUED" })],
      });

      const outcome = await service.handleScan(scan("B-24187"));

      expect(outcome.outcome).toBe("refused");
      // The same text the queue shows on the disabled row, so the operator reads one reason and not two.
      expect(outcome.reason).toBe("Not released");
      expect(service.getSelection()).toBeNull();
    });

    it("ignores a scan of another kind of label", async () => {
      const { service } = harness();

      const outcome = await service.handleScan(
        scan("DYE-1180", "DYESTUFF_BARCODE"),
      );

      expect(outcome.outcome).toBe("ignored");
      expect(service.getSelection()).toBeNull();
    });

    it("holds no outcome before the first scan", () => {
      const { service } = harness();

      expect(service.lastScanOutcome()).toBeNull();
    });
  });

  describe("reading a recipe on its own", () => {
    it("gives the recipe of the batch that was asked for", async () => {
      const { service } = harness({
        recipes: { "B-24187": recipe("B-24187", 5) },
      });

      const read = await service.getRecipe("B-24187");

      expect(read.batchId).toBe("B-24187");
      expect(read.components).toHaveLength(5);
    });

    it("selects nothing, because reading a recipe is not selecting a batch", async () => {
      const { service } = harness();

      await service.getRecipe("B-24187");

      expect(service.getSelection()).toBeNull();
    });

    it("leaves the open selection alone", async () => {
      const { service } = harness({
        batches: [batch(), batch({ batchId: "B-24190" })],
        recipes: { "B-24187": recipe(), "B-24190": recipe("B-24190") },
      });

      await service.selectBatch("B-24187");
      await service.getRecipe("B-24190");

      expect(service.getSelection()?.batch.batchId).toBe("B-24187");
    });

    it("refuses a recipe with no components", async () => {
      const { service } = harness({
        recipes: { "B-24187": recipe("B-24187", 0) },
      });

      const error = await service.getRecipe("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("RECIPE_INVALID");
      expect(error?.status).toBe(502);
    });

    it("gives up when the recipe does not arrive in time", async () => {
      const { service, timer } = harness({ holdTheRecipe: true });
      const pending = service.getRecipe("B-24187");
      await timer.armed();
      timer.expire();

      const error = await pending.then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error?.code).toBe("RECIPE_NOT_LOADED");
      expect(error?.status).toBe(504);
    });

    it("passes on the outside system's failure", async () => {
      const failure = new AppError(
        "ORGTEX_UNAVAILABLE",
        "The OrgaTEX system is not available",
        { status: 503 },
      );
      const { service } = harness({ recipeFailure: failure });

      const error = await service.getRecipe("B-24187").then(
        () => undefined,
        (thrown: unknown) => thrown as AppError,
      );

      expect(error).toBe(failure);
    });
  });

  describe("the real timer", () => {
    it("runs the callback when the budget runs out, and stops it again when it is not needed", async () => {
      const timer = createRealSelectionTimer();
      let fired = false;

      timer.start(() => {
        fired = true;
      }, 5);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 20);
      });

      expect(fired).toBe(true);

      // A timer that is stopped before it fires does not fire at all.
      let firedAfterStop = false;
      const stopped = timer.start(() => {
        firedAfterStop = true;
      }, 5);
      timer.stop(stopped);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 20);
      });

      expect(firedAfterStop).toBe(false);
    });
  });

  describe("a refusal that is not a typed one", () => {
    it("still records a reason for the operator", async () => {
      const { service } = harness();
      // The adapter is replaced for this one test, so the failure is not a typed refusal.
      const broken = createBatchSelectionService({
        orgatex: {
          async getAllBatches() {
            throw new Error("the link is down");
          },
          async getReleasedBatches() {
            throw new Error("the link is down");
          },
          async getRecipe() {
            throw new Error("the link is down");
          },
        },
        queue: {
          async assertStartable() {
            throw new Error("the link is down");
          },
        },
        clock: new ManualClock(),
        timer: new ManualTimer(),
      });

      const outcome = await broken.handleScan(scan("B-24187"));

      expect(outcome.outcome).toBe("refused");
      expect(outcome.reason).toBe("the link is down");
      expect(service.getSelection()).toBeNull();
    });

    it("still records a reason when the failure is not an error at all", async () => {
      const broken = createBatchSelectionService({
        orgatex: {
          async getAllBatches() {
            throw "the link is down";
          },
          async getReleasedBatches() {
            throw "the link is down";
          },
          async getRecipe() {
            throw "the link is down";
          },
        },
        queue: {
          async assertStartable() {
            throw "the link is down";
          },
        },
        clock: new ManualClock(),
        timer: new ManualTimer(),
      });

      const outcome = await broken.handleScan(scan("B-24187"));

      expect(outcome.outcome).toBe("refused");
      expect(outcome.reason).toBe("the scan was refused");
    });
  });
});
