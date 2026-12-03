import { AppError } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createOrgatexClient } from "./orgatex-client";
import {
  startFakeOrgatexServer,
  wireBatch,
  wireComponent,
  type FakeOrgatexServer,
} from "./testing/fake-orgatex-server";

describe("the OrgaTEX adapter", () => {
  let server: FakeOrgatexServer;

  beforeEach(async () => {
    server = await startFakeOrgatexServer(() => ({ status: 200, body: {} }));
  });

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  function client() {
    return createOrgatexClient({ baseUrl: server.baseUrl });
  }

  async function expectAppError(promise: Promise<unknown>): Promise<AppError> {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      return error as AppError;
    }
    throw new Error("expected the call to throw");
  }

  describe("reading batches", () => {
    it("returns only the released batches", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batches: [
            wireBatch({ batchId: "B-1", status: "RELEASED" }),
            wireBatch({ batchId: "B-2", status: "QUEUED" }),
            wireBatch({ batchId: "B-3", status: "WEIGHING" }),
            wireBatch({ batchId: "B-4", status: "RELEASED" }),
          ],
        },
      }));

      const batches = await client().getReleasedBatches();

      expect(batches.map((batch) => batch.batchId)).toEqual(["B-1", "B-4"]);
    });

    it("returns every batch, with its status, when all of them are asked for", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batches: [
            wireBatch({ batchId: "B-1", status: "RELEASED" }),
            wireBatch({ batchId: "B-2", status: "QUEUED" }),
            wireBatch({ batchId: "B-3", status: "WEIGHING" }),
            wireBatch({ batchId: "B-4", status: "WEIGHED" }),
          ],
        },
      }));

      const batches = await client().getAllBatches();

      expect(batches.map((batch) => batch.batchId)).toEqual([
        "B-1",
        "B-2",
        "B-3",
        "B-4",
      ]);
      expect(batches.map((batch) => batch.status)).toEqual([
        "RELEASED",
        "QUEUED",
        "WEIGHING",
        "WEIGHED",
      ]);
    });

    it("gives the released batches their status too", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batches: [wireBatch({ status: "RELEASED" })] },
      }));

      const batches = await client().getReleasedBatches();

      expect(batches[0]?.status).toBe("RELEASED");
    });

    it("passes on a status it does not know, so the station can decide what to do with it", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batches: [wireBatch({ status: "SOMETHING_ELSE" })] },
      }));

      const batches = await client().getAllBatches();

      expect(batches[0]?.status).toBe("SOMETHING_ELSE");
    });

    it("refuses a batch whose status is missing", async () => {
      const incomplete = wireBatch();
      delete (incomplete as Record<string, unknown>)["status"];
      server.respondWith(() => ({
        status: 200,
        body: { batches: [incomplete] },
      }));

      const error = await expectAppError(client().getAllBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("status");
    });

    it("returns an empty list when the outside system has no batches", async () => {
      server.respondWith(() => ({ status: 200, body: { batches: [] } }));

      expect(await client().getAllBatches()).toEqual([]);
    });

    it("translates a batch summary into the station's own terms", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batches: [
            wireBatch({
              batchId: "B-24187",
              orderNumber: "SO-9931",
              machine: "JET-04",
              fabric: { description: "100% CTN knit" },
              shade: "Teal 4C",
              componentCount: 5,
              status: "RELEASED",
            }),
          ],
        },
      }));

      const [batch] = await client().getReleasedBatches();

      expect(batch).toEqual({
        batchId: "B-24187",
        orderNumber: "SO-9931",
        machine: "JET-04",
        fabricDescription: "100% CTN knit",
        shade: "Teal 4C",
        componentCount: 5,
        status: "RELEASED",
      });
    });

    it("rejects an answer that is not an object", async () => {
      server.respondWith(() => ({ status: 200, raw: '"a string"' }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects an answer whose batches are not an array", async () => {
      server.respondWith(() => ({ status: 200, body: { batches: "none" } }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a batch that is missing a field", async () => {
      const incomplete = wireBatch();
      delete (incomplete as Record<string, unknown>)["orderNumber"];
      server.respondWith(() => ({
        status: 200,
        body: { batches: [incomplete] },
      }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("orderNumber");
    });

    it("rejects a batch whose component count is not a whole number", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batches: [wireBatch({ componentCount: "5" })] },
      }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a batch that is not an object", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batches: ["B-1"] },
      }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a batch whose fabric is not an object", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batches: [wireBatch({ fabric: "100% CTN knit" })] },
      }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });
  });

  describe("reading a recipe", () => {
    it("translates grams and kilograms into whole milligrams", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-24187",
          shade: "Teal 4C",
          components: [
            wireComponent({
              position: 1,
              target: { value: "1240.0", unit: "g" },
              tolerance: { value: "6.0", unit: "g" },
            }),
            wireComponent({
              position: 2,
              code: "AUX-0101",
              kind: "AUXILIARY",
              target: { value: "24.000", unit: "kg" },
              tolerance: { value: "0.120", unit: "kg" },
            }),
          ],
        },
      }));

      const recipe = await client().getRecipe("B-24187");

      expect(recipe.batchId).toBe("B-24187");
      expect(recipe.shade).toBe("Teal 4C");
      expect(recipe.components[0]?.target).toBe(1_240_000);
      expect(recipe.components[0]?.tolerance).toBe(6_000);
      expect(recipe.components[1]?.target).toBe(24_000_000);
      expect(recipe.components[1]?.tolerance).toBe(120_000);
    });

    it("gives the caller no way to tell grams from kilograms", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [
            wireComponent({ target: { value: "2.000", unit: "kg" } }),
            wireComponent({ target: { value: "2000", unit: "g" } }),
          ],
        },
      }));

      const recipe = await client().getRecipe("B-1");

      expect(recipe.components[0]?.target).toBe(2_000_000);
      expect(recipe.components[1]?.target).toBe(2_000_000);
      expect(Object.keys(recipe.components[0] ?? {})).not.toContain("unit");
    });

    it("rejects an unknown unit", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [
            wireComponent({ target: { value: "1240.0", unit: "lb" } }),
          ],
        },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("unit");
    });

    it("rejects a quantity that is not a whole number of milligrams", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [
            wireComponent({ target: { value: "0.0005", unit: "g" } }),
          ],
        },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("milligrams");
    });

    it("rejects a value that is not text", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [wireComponent({ target: { value: 1240, unit: "g" } })],
        },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a measurement that is not an object", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [wireComponent({ target: "1240.0 g" })],
        },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("target");
    });

    it("rejects a component of an unknown kind", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [wireComponent({ kind: "PIGMENT" })],
        },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.details["reason"]).toContain("kind");
    });

    it("passes on no component when one component of the recipe is bad", async () => {
      server.respondWith(() => ({
        status: 200,
        body: {
          batchId: "B-1",
          shade: "S",
          components: [
            wireComponent({ position: 1 }),
            wireComponent({
              position: 2,
              target: { value: "0.0005", unit: "g" },
            }),
            wireComponent({ position: 3 }),
          ],
        },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a recipe whose components are not an array", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batchId: "B-1", shade: "S", components: {} },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a recipe that is not an object", async () => {
      server.respondWith(() => ({ status: 200, raw: '"a string"' }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("rejects a component that is not an object", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { batchId: "B-1", shade: "S", components: ["a string"] },
      }));

      const error = await expectAppError(client().getRecipe("B-1"));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });
  });

  describe("when the outside system misbehaves", () => {
    it("raises an unavailable error when the system cannot be reached", async () => {
      await server.close();
      const unreachable = createOrgatexClient({
        baseUrl: server.baseUrl,
        timeoutMs: 1_000,
      });

      const error = await expectAppError(unreachable.getReleasedBatches());

      expect(error.code).toBe("ORGTEX_UNAVAILABLE");
      expect(error.status).toBe(503);
    });

    it("raises an invalid-response error when the system answers with an error status", async () => {
      server.respondWith(() => ({ status: 500, body: { error: "boom" } }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.status).toBe(502);
    });

    it("raises an invalid-response error when the answer is not JSON", async () => {
      server.respondWith(() => ({ status: 200, raw: "not json at all" }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });

    it("raises an invalid-response error when the answer is truncated", async () => {
      server.respondWith(() => ({ status: 200, raw: '{"batches": [' }));

      const error = await expectAppError(client().getReleasedBatches());

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });
  });

  it("asks the outside system for the recipe of the batch it was given", async () => {
    const seen: string[] = [];
    server.respondWith((request) => {
      seen.push(request.url);
      return {
        status: 200,
        body: { batchId: "B-1", shade: "S", components: [] },
      };
    });

    await client().getRecipe("B-24187");

    expect(seen).toEqual(["/api/batches/B-24187/recipe"]);
  });
});
