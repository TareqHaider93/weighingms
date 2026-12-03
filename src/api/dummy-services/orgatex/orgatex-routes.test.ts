import request from "supertest";
import { describe, expect, it } from "vitest";

import { createDummyApp } from "../app";
import { createLogger } from "../../src/logging/logger";
import { createDummyState } from "../state";

function build() {
  const state = createDummyState({
    now: () => new Date("2026-12-01T08:00:00.000Z"),
  });
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return createDummyApp({ logger, state });
}

function consumptionBody() {
  return {
    components: [
      { code: "DYE-1180", actual: { value: "1241.5", unit: "g" } },
      { code: "DYE-2204", actual: { value: "385.4", unit: "g" } },
      { code: "DYE-4471", actual: { value: "94.2", unit: "g" } },
      { code: "AUX-0101", actual: { value: "24.021", unit: "kg" } },
      { code: "AUX-0107", actual: { value: "9.621", unit: "kg" } },
    ],
  };
}

describe("GET /api/batches", () => {
  it("lists the four seeded batches with their summary fields", async () => {
    const response = await request(build()).get("/api/batches");

    expect(response.status).toBe(200);
    expect(response.body.batches).toHaveLength(4);
    expect(response.body.batches[0]).toEqual({
      batchId: "B-24187",
      orderNumber: "SO-9931",
      machine: "JET-04",
      fabric: {
        description: "100% CTN knit",
        weight: { value: "480", unit: "kg" },
      },
      shade: "Teal 4C",
      componentCount: 5,
      status: "RELEASED",
    });
    expect(
      response.body.batches.map(
        (batch: {
          batchId: string;
          status: string;
          componentCount: number;
        }) => [batch.batchId, batch.status, batch.componentCount],
      ),
    ).toEqual([
      ["B-24187", "RELEASED", 5],
      ["B-24188", "QUEUED", 5],
      ["B-24190", "RELEASED", 7],
      ["B-24191", "QUEUED", 4],
    ]);
  });
});

describe("GET /api/batches/:batchId", () => {
  it("returns one batch", async () => {
    const response = await request(build()).get("/api/batches/B-24190");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      batchId: "B-24190",
      orderNumber: "SO-9944",
      shade: "Navy 12",
      componentCount: 7,
    });
  });

  it("answers an unknown batch with 404 in the dummy's own error format", async () => {
    const response = await request(build()).get("/api/batches/B-00000");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      httpStatus: 404,
      errorCode: "BATCH_NOT_FOUND",
      errorMessage: "Batch B-00000 does not exist",
    });
  });
});

describe("GET /api/batches/:batchId/recipe", () => {
  it("returns the five components of B-24187 with target and tolerance", async () => {
    const response = await request(build()).get("/api/batches/B-24187/recipe");

    expect(response.status).toBe(200);
    expect(response.body.batchId).toBe("B-24187");
    expect(response.body.shade).toBe("Teal 4C");
    expect(response.body.components).toHaveLength(5);
    expect(response.body.components[2]).toEqual({
      position: 3,
      code: "DYE-4471",
      name: "Remazol Yellow RGB",
      kind: "DYE",
      target: { value: "94.0", unit: "g" },
      tolerance: { value: "0.5", unit: "g" },
      lotNumber: "2026-0387",
    });
    expect(response.body.components[3].target).toEqual({
      value: "24.000",
      unit: "kg",
    });
  });

  it("answers an unknown batch with 404", async () => {
    const response = await request(build()).get("/api/batches/B-00000/recipe");

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("BATCH_NOT_FOUND");
  });
});

describe("POST /api/batches/:batchId/consumption", () => {
  it("stores one record with five components and can read it back", async () => {
    const app = build();

    const created = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send(consumptionBody());

    expect(created.status).toBe(201);
    expect(created.headers["idempotent-replayed"]).toBe("false");
    expect(created.body).toEqual({
      consumptionId: "CONS-0001",
      batchId: "B-24187",
      idempotencyKey: "key-1",
      receivedAt: "2026-12-01T08:00:00.000Z",
      components: consumptionBody().components,
    });

    const readBack = await request(app).get("/api/batches/B-24187/consumption");

    expect(readBack.status).toBe(200);
    expect(readBack.body).toEqual(created.body);
    expect(readBack.body.components).toHaveLength(5);
  });

  it("returns the stored record again for the same key without a second record", async () => {
    const app = build();
    const first = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send(consumptionBody());

    const second = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send(consumptionBody());

    expect(second.status).toBe(200);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body).toEqual(first.body);
    expect(second.body.consumptionId).toBe("CONS-0001");
  });

  it("refuses a different key for a batch that already has consumption with 409", async () => {
    const app = build();
    await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send(consumptionBody());

    const response = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-2")
      .send(consumptionBody());

    expect(response.status).toBe(409);
    expect(response.body.errorCode).toBe("CONSUMPTION_ALREADY_RECORDED");
    expect(response.body.httpStatus).toBe(409);
  });

  it("refuses a post without an Idempotency-Key with 400", async () => {
    const response = await request(build())
      .post("/api/batches/B-24187/consumption")
      .send(consumptionBody());

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("refuses a blank Idempotency-Key with 400", async () => {
    const response = await request(build())
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "   ")
      .send(consumptionBody());

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("IDEMPOTENCY_KEY_REQUIRED");
  });

  it("refuses an incomplete body with 400 and stores nothing", async () => {
    const app = build();
    const body = consumptionBody();
    body.components.pop();

    const response = await request(app)
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1")
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_CONSUMPTION");
    const readBack = await request(app).get("/api/batches/B-24187/consumption");
    expect(readBack.status).toBe(404);
  });

  it("refuses a request without a body with 400", async () => {
    const response = await request(build())
      .post("/api/batches/B-24187/consumption")
      .set("Idempotency-Key", "key-1");

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_CONSUMPTION");
  });

  it("answers an unknown batch with 404", async () => {
    const response = await request(build())
      .post("/api/batches/B-00000/consumption")
      .set("Idempotency-Key", "key-1")
      .send(consumptionBody());

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("BATCH_NOT_FOUND");
  });
});

describe("GET /api/batches/:batchId/consumption", () => {
  it("answers 404 when nothing was stored for a known batch", async () => {
    const response = await request(build()).get(
      "/api/batches/B-24187/consumption",
    );

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("CONSUMPTION_NOT_FOUND");
  });

  it("answers 404 for an unknown batch", async () => {
    const response = await request(build()).get(
      "/api/batches/B-00000/consumption",
    );

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("BATCH_NOT_FOUND");
  });
});

describe("PATCH /api/batches/:batchId/status", () => {
  function patch(app: ReturnType<typeof build>, id: string, body: object) {
    return request(app).patch(`/api/batches/${id}/status`).send(body);
  }

  it("moves RELEASED to WEIGHING and then WEIGHED", async () => {
    const app = build();

    const weighing = await patch(app, "B-24187", { status: "WEIGHING" });
    const weighed = await patch(app, "B-24187", { status: "WEIGHED" });

    expect(weighing.status).toBe(200);
    expect(weighing.body).toEqual({
      batchId: "B-24187",
      status: "WEIGHING",
      previousStatus: "RELEASED",
    });
    expect(weighed.body).toEqual({
      batchId: "B-24187",
      status: "WEIGHED",
      previousStatus: "WEIGHING",
    });
    const batch = await request(app).get("/api/batches/B-24187");
    expect(batch.body.status).toBe("WEIGHED");
  });

  it("answers a repeated status with 200 and no change", async () => {
    const app = build();
    await patch(app, "B-24187", { status: "WEIGHING" });

    const again = await patch(app, "B-24187", { status: "WEIGHING" });

    expect(again.status).toBe(200);
    expect(again.body.previousStatus).toBe("WEIGHING");
    expect(again.body.status).toBe("WEIGHING");
  });

  it("refuses to move a QUEUED batch with 409", async () => {
    const app = build();

    const response = await patch(app, "B-24188", { status: "WEIGHING" });

    expect(response.status).toBe(409);
    expect(response.body.errorCode).toBe("INVALID_STATUS_TRANSITION");
    const batch = await request(app).get("/api/batches/B-24188");
    expect(batch.body.status).toBe("QUEUED");
  });

  it("refuses to skip WEIGHING with 409", async () => {
    const response = await patch(build(), "B-24187", { status: "WEIGHED" });

    expect(response.status).toBe(409);
    expect(response.body.errorCode).toBe("INVALID_STATUS_TRANSITION");
  });

  it.each([{ status: "QUEUED" }, { status: "RELEASED" }, { status: "x" }, {}])(
    "refuses the body %j with 400",
    async (body) => {
      const response = await patch(build(), "B-24187", body);

      expect(response.status).toBe(400);
      expect(response.body.errorCode).toBe("INVALID_STATUS");
    },
  );

  it("refuses a request without a body with 400", async () => {
    const response = await request(build()).patch(
      "/api/batches/B-24187/status",
    );

    expect(response.status).toBe(400);
    expect(response.body.errorCode).toBe("INVALID_STATUS");
  });

  it("answers an unknown batch with 404", async () => {
    const response = await patch(build(), "B-00000", { status: "WEIGHING" });

    expect(response.status).toBe(404);
    expect(response.body.errorCode).toBe("BATCH_NOT_FOUND");
  });
});
