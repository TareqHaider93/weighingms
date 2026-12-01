import { AppError } from "@weighingms/shared";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { createErrorHandler } from "../errors/error-handler";
import { createLogger } from "../logging/logger";
import { principalOf, requireRole, requireSession } from "./auth-middleware";
import type { Principal } from "./operator";

const operator: Principal = {
  operatorId: "op-1",
  name: "R. Karim",
  role: "OPERATOR",
  sessionId: "s-1",
};
const supervisor: Principal = {
  operatorId: "sup-1",
  name: "S. Ahmed",
  role: "SUPERVISOR",
  sessionId: "s-2",
};

function build() {
  const authenticate = vi.fn((token: string): Promise<Principal> => {
    if (token === "operator-token") {
      return Promise.resolve(operator);
    }
    if (token === "supervisor-token") {
      return Promise.resolve(supervisor);
    }
    return Promise.reject(
      new AppError("UNAUTHENTICATED", "Sign in required", { status: 401 }),
    );
  });

  const app = express();
  app.get("/whoami", requireSession({ authenticate }), (_req, res) => {
    res.json(principalOf(res));
  });
  app.get(
    "/supervisor-only",
    requireSession({ authenticate }),
    requireRole("SUPERVISOR"),
    (_req, res) => {
      res.json({ ok: true });
    },
  );
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  app.use(createErrorHandler({ logger, exposeStack: false }));
  return { app, authenticate };
}

describe("requireSession", () => {
  it("lets a valid bearer token through and exposes who it is", async () => {
    const { app } = build();

    const response = await request(app)
      .get("/whoami")
      .set("Authorization", "Bearer operator-token");

    expect(response.status).toBe(200);
    expect(response.body).toEqual(operator);
  });

  it("answers 401 when there is no Authorization header", async () => {
    const { app, authenticate } = build();

    const response = await request(app).get("/whoami");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
    expect(authenticate).not.toHaveBeenCalled();
  });

  it.each(["operator-token", "Basic operator-token", "Bearer", "Bearer  "])(
    "answers 401 for the malformed header %j",
    async (header) => {
      const { app } = build();

      const response = await request(app)
        .get("/whoami")
        .set("Authorization", header);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHENTICATED");
    },
  );

  it("answers 401 when the service rejects the token", async () => {
    const { app } = build();

    const response = await request(app)
      .get("/whoami")
      .set("Authorization", "Bearer expired-token");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHENTICATED");
  });
});

describe("requireRole", () => {
  it("answers 403 to an operator on a supervisor-only route", async () => {
    const { app } = build();

    const response = await request(app)
      .get("/supervisor-only")
      .set("Authorization", "Bearer operator-token");

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });

  it("lets a supervisor through", async () => {
    const { app } = build();

    const response = await request(app)
      .get("/supervisor-only")
      .set("Authorization", "Bearer supervisor-token");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });

  it("answers 401, not 403, when nobody is signed in", async () => {
    const { app } = build();

    const response = await request(app).get("/supervisor-only");

    expect(response.status).toBe(401);
  });
});

describe("principalOf", () => {
  it("fails loudly if the route forgot requireSession", () => {
    const res = { locals: {} } as unknown as express.Response;

    expect(() => principalOf(res)).toThrow(AppError);
  });
});
