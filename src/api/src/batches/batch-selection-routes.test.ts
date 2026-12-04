import { AppError } from "@weighingms/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { createApp } from "../app";
import { createAuthService } from "../auth/auth-service";
import { createPinHasher } from "../auth/pin-hasher";
import {
  InMemoryOperatorRepository,
  InMemorySessionRepository,
  TestClock,
} from "../auth/testing/in-memory-repositories";
import { createLogger } from "../logging/logger";
import type { OrgatexPort } from "../orgatex/orgatex-port";
import type {
  OrgatexBatchSummary,
  OrgatexRecipe,
} from "../orgatex/orgatex-types";
import type { ScanEvent } from "../scanner/scanner-types";

import { createBatchQueueService } from "./batch-queue-service";
import {
  createBatchSelectionService,
  type SelectionClock,
  type SelectionTimer,
} from "./batch-selection";

/**
 * The API tests for the selection routes.
 *
 * The business rules are covered by the service's own tests; what is checked here is the wiring: that the
 * routes are mounted under `/batches`, that they answer the statuses the plan promises, and that they are
 * behind the session guard like every other operator route.
 */

const B24187: OrgatexBatchSummary = {
  batchId: "B-24187",
  orderNumber: "SO-9931",
  machine: "JET-04",
  fabricDescription: "100% CTN knit",
  shade: "Teal 4C",
  componentCount: 5,
  status: "RELEASED",
};

const B24188: OrgatexBatchSummary = {
  batchId: "B-24188",
  orderNumber: "SO-9931",
  machine: "JET-07",
  fabricDescription: "100% CTN knit",
  shade: "Teal 4C",
  componentCount: 5,
  status: "QUEUED",
};

const B24190: OrgatexBatchSummary = {
  batchId: "B-24190",
  orderNumber: "SO-9944",
  machine: "JET-02",
  fabricDescription: "CVC fleece",
  shade: "Navy 12",
  componentCount: 7,
  status: "RELEASED",
};

const B24187_RECIPE: OrgatexRecipe = {
  batchId: "B-24187",
  shade: "Teal 4C",
  components: [
    {
      position: 1,
      code: "DYE-1180",
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      target: 1_240_000 as OrgatexRecipe["components"][number]["target"],
      tolerance: 6_000 as OrgatexRecipe["components"][number]["tolerance"],
      lotNumber: "2026-0341",
    },
    {
      position: 2,
      code: "DYE-2204",
      name: "Remazol Red RB",
      kind: "DYE",
      target: 386_000 as OrgatexRecipe["components"][number]["target"],
      tolerance: 2_000 as OrgatexRecipe["components"][number]["tolerance"],
      lotNumber: "2026-0298",
    },
    {
      position: 3,
      code: "DYE-4471",
      name: "Remazol Yellow RGB",
      kind: "DYE",
      target: 94_000 as OrgatexRecipe["components"][number]["target"],
      tolerance: 500 as OrgatexRecipe["components"][number]["tolerance"],
      lotNumber: "2026-0387",
    },
    {
      position: 4,
      code: "AUX-0101",
      name: "Sodium Sulphate",
      kind: "AUXILIARY",
      target: 24_000_000 as OrgatexRecipe["components"][number]["target"],
      tolerance: 120_000 as OrgatexRecipe["components"][number]["tolerance"],
      lotNumber: "2026-0112",
    },
    {
      position: 5,
      code: "AUX-0107",
      name: "Soda Ash",
      kind: "AUXILIARY",
      target: 9_600_000 as OrgatexRecipe["components"][number]["target"],
      tolerance: 48_000 as OrgatexRecipe["components"][number]["tolerance"],
      lotNumber: "2026-0155",
    },
  ],
};

/** A clock that does not move, so the answer's timings are the ones the test set up. */
const FIXED_CLOCK: SelectionClock = {
  now: () => Date.parse("2026-12-04T08:20:00.000Z"),
};

/** A timer that never fires, so a fast recipe never waits on real time. */
const NEVER_FIRING_TIMER: SelectionTimer = {
  start: () => ({ fired: false }),
  stop: () => undefined,
};

function fakeOrgatex(
  batches: OrgatexBatchSummary[],
  recipes: Record<string, OrgatexRecipe> = { "B-24187": B24187_RECIPE },
  failure?: AppError,
): OrgatexPort {
  return {
    async getAllBatches() {
      if (failure) {
        throw failure;
      }
      return batches;
    },
    async getReleasedBatches() {
      if (failure) {
        throw failure;
      }
      return batches.filter((batch) => batch.status === "RELEASED");
    },
    async getRecipe(batchId: string) {
      if (failure) {
        throw failure;
      }
      const found = recipes[batchId];
      if (found === undefined) {
        throw new AppError("ORGTEX_RESPONSE_INVALID", "unusable response", {
          status: 502,
        });
      }
      return found;
    },
  };
}

async function build(
  options: {
    batches?: OrgatexBatchSummary[];
    recipes?: Record<string, OrgatexRecipe>;
    failure?: AppError;
  } = {},
) {
  const hasher = createPinHasher({ cost: 1024 });
  const operators = new InMemoryOperatorRepository();
  await operators.save({
    operatorId: "op-1",
    name: "R. Karim",
    badgeId: "B-1001",
    role: "OPERATOR",
    pinHash: await hasher.hash("4821"),
    active: true,
  });
  const auth = createAuthService({
    operators,
    sessions: new InMemorySessionRepository(),
    hasher,
    clock: new TestClock(new Date("2026-12-04T08:00:00.000Z")),
    sessionTtlMinutes: 480,
  });
  const orgatex = fakeOrgatex(
    options.batches ?? [B24187, B24188, B24190],
    options.recipes ?? { "B-24187": B24187_RECIPE },
    options.failure,
  );
  const queue = createBatchQueueService({ orgatex });
  const selection = createBatchSelectionService({
    orgatex,
    queue,
    clock: FIXED_CLOCK,
    timer: NEVER_FIRING_TIMER,
  });
  const app = createApp({
    logger: createLogger({ level: "silent", nodeEnv: "test" }),
    exposeStack: false,
    healthCheck: () => Promise.resolve({ status: "ok" }),
    auth,
    batches: queue,
    batchSelection: selection,
  });
  const signIn = await request(app)
    .post("/auth/sign-in")
    .send({ badgeId: "B-1001", pin: "4821" });
  const token = (signIn.body as { token: string }).token;
  return { app, authorization: `Bearer ${token}`, selection };
}

describe("POST /batches/select", () => {
  it("selects the touched batch and answers with its recipe", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    expect(response.status).toBe(200);
    expect(response.body.batch.batchId).toBe("B-24187");
    expect(response.body.batch.orderNumber).toBe("SO-9931");
    expect(response.body.batch.status).toBe("RELEASED");
    expect(response.body.recipe.batchId).toBe("B-24187");
    expect(response.body.recipe.components).toHaveLength(5);
    expect(response.body.selectedAt).toBe("2026-12-04T08:20:00.000Z");
  });

  it("gives every component its chemical id, name, target, unit and tolerance", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });

    expect(response.body.recipe.components[0]).toEqual({
      chemicalId: "DYE-1180",
      name: "Remazol Brill. Blue RSPL",
      kind: "DYE",
      targetMg: 1_240_000,
      toleranceMg: 6_000,
      unit: "mg",
      sequence: 1,
      proposedLot: "2026-0341",
    });
  });

  it("answers 404 for a batch the outside system does not know", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-99999" });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("BATCH_NOT_FOUND");
  });

  it("answers 409 with the reason when the batch may not be started", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24188" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("BATCH_NOT_ELIGIBLE");
    expect(response.body.error.details.reason).toBe("Not released");
  });

  it("answers 404 for a body that names no batch", async () => {
    const { app, authorization } = await build();

    for (const body of [
      {},
      { batchId: "" },
      { batchId: "   " },
      { batchId: 7 },
    ]) {
      const response = await request(app)
        .post("/batches/select")
        .set("Authorization", authorization)
        .send(body);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("BATCH_NOT_FOUND");
    }
  });

  it("answers 404 for a body that is not an object at all", async () => {
    const { app, authorization } = await build();

    // A JSON array is a body the parser accepts and the route cannot read a batch id out of.
    const response = await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send(["B-24187"]);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("BATCH_NOT_FOUND");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/batches/select")
      .send({ batchId: "B-24187" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("POST /batches/select/scan", () => {
  it("selects the same batch as touching its row", async () => {
    const { app, authorization } = await build();

    const byTouch = await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    const byScan = await request(app)
      .post("/batches/select/scan")
      .set("Authorization", authorization)
      .send({ code: "B-24187" });

    expect(byScan.status).toBe(200);
    expect(byScan.body.batch).toEqual(byTouch.body.batch);
    expect(byScan.body.recipe).toEqual(byTouch.body.recipe);
  });

  it("answers 404 for an unknown code and changes nothing", async () => {
    const { app, authorization, selection } = await build();

    const response = await request(app)
      .post("/batches/select/scan")
      .set("Authorization", authorization)
      .send({ code: "B-99999" });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("BATCH_NOT_FOUND");
    expect(selection.getSelection()).toBeNull();
  });

  it("answers 409 with the reason when the scanned batch may not be started", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .post("/batches/select/scan")
      .set("Authorization", authorization)
      .send({ code: "B-24188" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("BATCH_NOT_ELIGIBLE");
    expect(response.body.error.details.reason).toBe("Not released");
  });

  it("answers 409 when another batch is already open, and keeps the open one", async () => {
    const { app, authorization, selection } = await build({
      recipes: { "B-24187": B24187_RECIPE, "B-24190": B24187_RECIPE },
    });

    await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    const response = await request(app)
      .post("/batches/select/scan")
      .set("Authorization", authorization)
      .send({ code: "B-24190" });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("BATCH_ALREADY_SELECTED");
    expect(selection.getSelection()?.batch.batchId).toBe("B-24187");
  });

  it("answers 404 for a body that carries no code", async () => {
    const { app, authorization } = await build();

    for (const body of [{}, { code: "" }, { code: 7 }]) {
      const response = await request(app)
        .post("/batches/select/scan")
        .set("Authorization", authorization)
        .send(body);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("BATCH_NOT_FOUND");
    }
  });

  it("answers 404 for a body that is not an object at all", async () => {
    const { app, authorization } = await build();

    // A JSON array is a body the parser accepts and the route cannot read a code out of.
    const response = await request(app)
      .post("/batches/select/scan")
      .set("Authorization", authorization)
      .send(["B-24187"]);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("BATCH_NOT_FOUND");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app)
      .post("/batches/select/scan")
      .send({ code: "B-24187" });

    expect(response.status).toBe(401);
  });
});

describe("GET /batches/selection", () => {
  it("answers with the open selection", async () => {
    const { app, authorization } = await build();

    await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    const response = await request(app)
      .get("/batches/selection")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.selection.batch.batchId).toBe("B-24187");
    expect(response.body.selection.recipe.components).toHaveLength(5);
  });

  it("answers with no selection when none is open, not an error", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/batches/selection")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.selection).toBeNull();
    expect(response.body.lastScan).toEqual({
      code: null,
      outcome: null,
      reason: null,
      at: null,
    });
  });

  it("carries the outcome of the last scan the station handled", async () => {
    const { app, authorization, selection } = await build();

    await selection.handleScan({
      eventId: "evt-1",
      type: "BATCH_CARD",
      code: "B-24187",
      scannedAt: "2026-12-04T08:19:00.000Z",
    } satisfies ScanEvent);
    const response = await request(app)
      .get("/batches/selection")
      .set("Authorization", authorization);

    expect(response.body.lastScan.code).toBe("B-24187");
    expect(response.body.lastScan.outcome).toBe("selected");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).get("/batches/selection");

    expect(response.status).toBe(401);
  });
});

describe("DELETE /batches/selection", () => {
  it("leaves the open selection, so another batch may be selected", async () => {
    const { app, authorization, selection } = await build();

    await request(app)
      .post("/batches/select")
      .set("Authorization", authorization)
      .send({ batchId: "B-24187" });
    const response = await request(app)
      .delete("/batches/selection")
      .set("Authorization", authorization);

    expect(response.status).toBe(204);
    expect(selection.getSelection()).toBeNull();
  });

  it("answers 204 when there was nothing to leave", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .delete("/batches/selection")
      .set("Authorization", authorization);

    expect(response.status).toBe(204);
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).delete("/batches/selection");

    expect(response.status).toBe(401);
  });
});

describe("GET /batches/:batchId/recipe", () => {
  it("answers with the recipe of the batch", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/batches/B-24187/recipe")
      .set("Authorization", authorization);

    expect(response.status).toBe(200);
    expect(response.body.batchId).toBe("B-24187");
    expect(response.body.shade).toBe("Teal 4C");
    expect(response.body.components).toHaveLength(5);
    expect(response.body.components[0].chemicalId).toBe("DYE-1180");
    expect(response.body.components[0].unit).toBe("mg");
  });

  it("does not select the batch, because reading a recipe is not selecting one", async () => {
    const { app, authorization, selection } = await build();

    await request(app)
      .get("/batches/B-24187/recipe")
      .set("Authorization", authorization);

    expect(selection.getSelection()).toBeNull();
  });

  it("answers 502 for a recipe with no components", async () => {
    const { app, authorization } = await build({
      recipes: {
        "B-24187": { batchId: "B-24187", shade: "Teal 4C", components: [] },
      },
    });

    const response = await request(app)
      .get("/batches/B-24187/recipe")
      .set("Authorization", authorization);

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe("RECIPE_INVALID");
  });

  it("answers 400 for a path that names no batch", async () => {
    const { app, authorization } = await build();

    const response = await request(app)
      .get("/batches/%20/recipe")
      .set("Authorization", authorization);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_BATCH_REQUEST");
  });

  it("answers 401 without a signed-in user", async () => {
    const { app } = await build();

    const response = await request(app).get("/batches/B-24187/recipe");

    expect(response.status).toBe(401);
  });
});

describe("the recipe is read-only", () => {
  it("has no route that writes a recipe", async () => {
    const { app, authorization } = await build();

    for (const call of [
      request(app)
        .post("/batches/B-24187/recipe")
        .set("Authorization", authorization)
        .send({ components: [] }),
      request(app)
        .put("/batches/B-24187/recipe")
        .set("Authorization", authorization)
        .send({ components: [] }),
      request(app)
        .patch("/batches/B-24187/recipe")
        .set("Authorization", authorization)
        .send({ components: [] }),
      request(app)
        .delete("/batches/B-24187/recipe")
        .set("Authorization", authorization),
    ]) {
      const response = await call;
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  });
});

describe("createApp without the batch selection service", () => {
  it("does not expose the selection routes", async () => {
    const app = createApp({
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      exposeStack: false,
      healthCheck: () => Promise.resolve({ status: "ok" }),
    });

    expect((await request(app).get("/batches/selection")).status).toBe(404);
    expect((await request(app).post("/batches/select")).status).toBe(404);
  });
});
