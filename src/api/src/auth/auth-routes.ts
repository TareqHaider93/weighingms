import { AppError } from "@weighingms/shared";
import { Router } from "express";

import {
  bearerTokenOf,
  principalOf,
  requireSession,
} from "./auth-middleware";
import type { AuthService } from "./auth-service";

const MAX_LENGTH = 128;

function readCredentials(body: unknown): { badgeId: string; pin: string } {
  const fields =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const { badgeId, pin } = fields;
  const valid = (value: unknown): value is string =>
    typeof value === "string" && value.length > 0 && value.length <= MAX_LENGTH;

  if (!valid(badgeId) || !valid(pin)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "badgeId and pin are required text values",
      { status: 400 },
    );
  }
  return { badgeId, pin };
}

/** `POST /sign-in`, `POST /sign-out` and `GET /me`. Mounted under `/auth`. */
export function createAuthRouter(service: AuthService): Router {
  const router = Router();

  router.post("/sign-in", async (req, res) => {
    const { badgeId, pin } = readCredentials(req.body);
    const result = await service.signIn(badgeId, pin);
    res.json({
      token: result.token,
      expiresAt: result.expiresAt.toISOString(),
      operator: result.operator,
    });
  });

  router.post("/sign-out", requireSession(service), async (req, res) => {
    const token = bearerTokenOf(req);
    if (token) {
      await service.signOut(token);
    }
    res.status(204).end();
  });

  router.get("/me", requireSession(service), (_req, res) => {
    const { operatorId, name, role } = principalOf(res);
    res.json({ operatorId, name, role });
  });

  return router;
}
