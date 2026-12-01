import { randomUUID } from "node:crypto";

import express, { type Express } from "express";
import pinoHttp from "pino-http";
import type { Logger } from "pino";

import { createAuditRouter } from "./audit/audit-routes";
import type { AuditService } from "./audit/audit-service";
import { createAuthRouter } from "./auth/auth-routes";
import type { AuthService } from "./auth/auth-service";
import { createErrorHandler, notFoundHandler } from "./errors/error-handler";
import type { HealthStatus } from "./persistence/health";

export interface AppDependencies {
  logger: Logger;
  exposeStack: boolean;
  healthCheck: () => Promise<HealthStatus>;
  /** When given, the `/auth` routes are mounted. */
  auth?: AuthService;
  /** When given together with `auth`, the supervisor-only `/audit` route is mounted. */
  audit?: AuditService;
}

/** Builds the Express app: request logging with a request id, `GET /health`, `/auth` and `/audit` routes and the standard error responses. */
export function createApp({
  logger,
  exposeStack,
  healthCheck,
  auth,
  audit,
}: AppDependencies): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const supplied = req.headers["x-request-id"];
        const id =
          typeof supplied === "string" && supplied !== ""
            ? supplied
            : randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
    }),
  );
  app.use(express.json());

  app.get("/health", async (_req, res) => {
    const health = await healthCheck();
    res
      .status(health.status === "ok" ? 200 : 503)
      .json({ ...health, checkedAt: new Date().toISOString() });
  });

  if (auth) {
    app.use("/auth", createAuthRouter(auth));
    if (audit) {
      app.use("/audit", createAuditRouter(auth, audit));
    }
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger, exposeStack }));
  return app;
}
