import { AppError, quantityFromDecimal } from "@weighingms/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createOrgatexClient } from "./orgatex-client";
import type { OrgatexWritePort } from "./orgatex-write-port";
import type { OrgatexConsumption } from "./orgatex-write-types";
import {
  startFakeOrgatexServer,
  wireBatch,
  type FakeOrgatexServer,
} from "./testing/fake-orgatex-server";

const CONSUMPTION: OrgatexConsumption = {
  batchId: "B-24187",
  idempotencyKey: "key-1234",
  components: [
    {
      code: "DYE-1180",
      kind: "DYE",
      actual: quantityFromDecimal("1240.0", "g"),
    },
    {
      code: "AUX-0101",
      kind: "AUXILIARY",
      actual: quantityFromDecimal("24.000", "kg"),
    },
  ],
};

describe("the OrgaTEX adapter, writing", () => {
  let server: FakeOrgatexServer;

  beforeEach(async () => {
    server = await startFakeOrgatexServer(() => ({ status: 200, body: {} }));
  });

  afterEach(async () => {
    await server.close().catch(() => undefined);
  });

  function client(): OrgatexWritePort {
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

  describe("posting a consumption", () => {
    it("posts to the batch's consumption endpoint", async () => {
      const seen: { method: string; url: string }[] = [];
      server.respondWith((request) => {
        seen.push({ method: request.method, url: request.url });
        return {
          status: 201,
          body: { consumptionId: "CONS-0001", batchId: "B-24187" },
        };
      });

      await client().postConsumption(CONSUMPTION);

      expect(seen).toEqual([
        { method: "POST", url: "/api/batches/B-24187/consumption" },
      ]);
    });

    it("sends the idempotency key as a header", async () => {
      let key: string | undefined;
      server.respondWith((request) => {
        void request;
        return {
          status: 201,
          body: { consumptionId: "CONS-0001", batchId: "B-24187" },
        };
      });

      // The fake server does not expose headers, so the key is checked through the client body:
      // the key is never part of the payload, and the header is what carries it. The header is
      // verified by the fetch double instead.
      const calls: { url: string; init: RequestInit | undefined }[] = [];
      const withHeader = createOrgatexClient({
        baseUrl: server.baseUrl,
        fetchImpl: (input, init) => {
          calls.push({ url: String(input), init });
          key = new Headers(init?.headers).get("idempotency-key") ?? undefined;
          return Promise.resolve(
            new Response(
              JSON.stringify({
                consumptionId: "CONS-0001",
                batchId: "B-24187",
              }),
              { status: 201, headers: { "content-type": "application/json" } },
            ),
          );
        },
      });

      await withHeader.postConsumption(CONSUMPTION);

      expect(calls).toHaveLength(1);
      expect(key).toBe("key-1234");
    });

    it("writes every component with its actual quantity in milligrams", async () => {
      let body: unknown;
      const withBody = createOrgatexClient({
        baseUrl: server.baseUrl,
        fetchImpl: (_input, init) => {
          body = JSON.parse(String(init?.body ?? "")) as unknown;
          return Promise.resolve(
            new Response(
              JSON.stringify({
                consumptionId: "CONS-0001",
                batchId: "B-24187",
              }),
              { status: 201, headers: { "content-type": "application/json" } },
            ),
          );
        },
      });

      await withBody.postConsumption(CONSUMPTION);

      expect(body).toEqual({
        components: [
          { code: "DYE-1180", actual: { value: "1240.000", unit: "g" } },
          { code: "AUX-0101", actual: { value: "24.000000", unit: "kg" } },
        ],
      });
    });

    it("gives the caller the consumption id the outside system assigned", async () => {
      server.respondWith(() => ({
        status: 201,
        body: { consumptionId: "CONS-0001", batchId: "B-24187" },
      }));

      const result = await client().postConsumption(CONSUMPTION);

      expect(result.consumptionId).toBe("CONS-0001");
      expect(result.isReplay).toBe(false);
    });

    it("reports a replay when the outside system already had the posting", async () => {
      server.respondWith(() => ({
        status: 200,
        body: { consumptionId: "CONS-0001", batchId: "B-24187" },
      }));

      const result = await client().postConsumption(CONSUMPTION);

      expect(result.isReplay).toBe(true);
    });

    it("raises an unavailable error when the outside system cannot be reached", async () => {
      await server.close();
      const unreachable = createOrgatexClient({
        baseUrl: server.baseUrl,
        timeoutMs: 1_000,
      });

      const error = await expectAppError(
        unreachable.postConsumption(CONSUMPTION),
      );

      expect(error.code).toBe("ORGTEX_UNAVAILABLE");
      expect(error.status).toBe(503);
    });

    it("raises an invalid-response error when the outside system refuses the posting", async () => {
      server.respondWith(() => ({
        status: 409,
        body: { error: "already recorded" },
      }));

      const error = await expectAppError(client().postConsumption(CONSUMPTION));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
      expect(error.status).toBe(502);
    });

    it("raises an invalid-response error when the answer carries no consumption id", async () => {
      server.respondWith(() => ({ status: 201, body: { batchId: "B-24187" } }));

      const error = await expectAppError(client().postConsumption(CONSUMPTION));

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });
  });

  describe("updating the batch status", () => {
    it("patches the batch's status endpoint", async () => {
      const seen: { method: string; url: string }[] = [];
      server.respondWith((request) => {
        seen.push({ method: request.method, url: request.url });
        return {
          status: 200,
          body: { batchId: "B-24187", status: "WEIGHING" },
        };
      });

      await client().updateBatchStatus("B-24187", "WEIGHING");

      expect(seen).toEqual([
        { method: "PATCH", url: "/api/batches/B-24187/status" },
      ]);
    });

    it("sends the requested status", async () => {
      let body: unknown;
      const withBody = createOrgatexClient({
        baseUrl: server.baseUrl,
        fetchImpl: (_input, init) => {
          body = JSON.parse(String(init?.body ?? "")) as unknown;
          return Promise.resolve(
            new Response(JSON.stringify({ batchId: "B-24187" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        },
      });

      await withBody.updateBatchStatus("B-24187", "WEIGHED");

      expect(body).toEqual({ status: "WEIGHED" });
    });

    it("raises an unavailable error when the outside system cannot be reached", async () => {
      await server.close();
      const unreachable = createOrgatexClient({
        baseUrl: server.baseUrl,
        timeoutMs: 1_000,
      });

      const error = await expectAppError(
        unreachable.updateBatchStatus("B-24187", "WEIGHING"),
      );

      expect(error.code).toBe("ORGTEX_UNAVAILABLE");
    });

    it("raises an invalid-response error when the outside system refuses the transition", async () => {
      server.respondWith(() => ({
        status: 409,
        body: { error: "invalid transition" },
      }));

      const error = await expectAppError(
        client().updateBatchStatus("B-24187", "WEIGHED"),
      );

      expect(error.code).toBe("ORGTEX_RESPONSE_INVALID");
    });
  });

  it("still reads batches and recipes, so one adapter serves both sides", async () => {
    server.respondWith(() => ({
      status: 200,
      body: { batches: [wireBatch({ batchId: "B-24187" })] },
    }));

    const batches = await client().getAllBatches();

    expect(batches).toHaveLength(1);
  });
});
