import { AppError } from "@weighingms/shared";
import type { Request, RequestHandler, Response } from "express";

import type { AuthService } from "./auth-service";
import type { Principal, Role } from "./operator";

/** Reads `Authorization: Bearer <token>`. Returns undefined for anything else. */
export function bearerTokenOf(req: Request): string | undefined {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? "");
  return match?.[1];
}

/** The signed-in principal. Only valid after `requireSession` has run on the route. */
export function principalOf(res: Response): Principal {
  const principal = res.locals["principal"] as Principal | undefined;
  if (!principal) {
    throw new AppError(
      "PRINCIPAL_MISSING",
      "The route is missing the requireSession middleware",
      { status: 500 },
    );
  }
  return principal;
}

/** Answers 401 unless the request carries a valid, unexpired, unrevoked session. */
export function requireSession(
  service: Pick<AuthService, "authenticate">,
): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = bearerTokenOf(req);
      if (!token) {
        throw new AppError("UNAUTHENTICATED", "Sign in required", {
          status: 401,
        });
      }
      res.locals["principal"] = await service.authenticate(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Answers 403 unless the signed-in principal has the role. Use after `requireSession`. */
export function requireRole(role: Role): RequestHandler {
  return (_req, res, next) => {
    const principal = res.locals["principal"] as Principal | undefined;
    if (principal?.role !== role) {
      next(
        new AppError("FORBIDDEN", "This action needs a different role", {
          status: 403,
          details: { requiredRole: role },
        }),
      );
      return;
    }
    next();
  };
}
