import { randomUUID } from "node:crypto";

import express, { type Express } from "express";
import pinoHttp from "pino-http";
import type { Logger } from "pino";

import { createAuditRouter } from "./audit/audit-routes";
import type { AuditService } from "./audit/audit-service";
import { createAuthRouter } from "./auth/auth-routes";
import type { AuthService } from "./auth/auth-service";
import { createBatchQueueRouter } from "./batches/batch-queue-routes";
import type { BatchQueueService } from "./batches/batch-queue-service";
import { createBatchSelectionRouter } from "./batches/batch-selection-routes";
import type { BatchSelectionService } from "./batches/batch-selection";
import { createContainerRouter } from "./containers/container-routes";
import type { ContainerService } from "./containers/container-service";
import { createConfigurationRouter } from "./configuration/configuration-routes";
import type { ConfigurationService } from "./configuration/configuration-service";
import { createDeviceStatusRouter } from "./devices/device-status-routes";
import type { DeviceStatusService } from "./devices/device-status-service";
import { createErrorHandler, notFoundHandler } from "./errors/error-handler";
import type { HealthStatus } from "./persistence/health";
import { createScaleRouter } from "./scales/scale-routes";
import type { ScaleService } from "./scales/scale-service";
import { createScannerRouter } from "./scanner/scanner-routes";
import type { ScannerService } from "./scanner/scanner-service";
import { createSupervisorRouter } from "./supervision/supervisor-routes";
import type { SupervisorService } from "./supervision/supervisor-service";
import { createTicketRouter } from "./tickets/ticket-routes";
import type { PrintJobService } from "./tickets/print-job-service";
import { createWritebackRouter } from "./writeback/writeback-routes";
import type { WritebackService } from "./writeback/writeback-service";
import { createWeighingSessionCompletionRouter } from "./weighing-session/weighing-session-completion-routes";
import type { WeighingSessionCompletionService } from "./weighing-session/weighing-session-completion-service";
import { createWeighingSessionRouter } from "./weighing-session/weighing-session-routes";
import type { WeighingSessionService } from "./weighing-session/weighing-session-service";

export interface AppDependencies {
  logger: Logger;
  exposeStack: boolean;
  healthCheck: () => Promise<HealthStatus>;
  /** When given, the `/auth` routes are mounted. */
  auth?: AuthService;
  /** When given together with `auth`, the supervisor-only `/audit` route is mounted. */
  audit?: AuditService;
  /** When given together with `auth`, the signed-in `/containers` route is mounted. */
  containers?: ContainerService;
  /** When given, the `/config` routes are mounted. They need `auth` as well, to know who is asking. */
  configuration?: ConfigurationService;
  /** When given together with `auth`, the signed-in `/batches` queue route is mounted. */
  batches?: BatchQueueService;
  /** When given together with `auth`, the signed-in `/batches` selection routes are mounted. */
  batchSelection?: BatchSelectionService;
  /** When given together with `auth`, the signed-in `/writeback` routes are mounted. */
  writeback?: WritebackService;
  /** When given together with `auth`, the signed-in `/scales` routes are mounted. */
  scales?: ScaleService;
  /** When given together with `auth`, the signed-in `/scanner` routes are mounted. */
  scanner?: ScannerService;
  /** When given together with `auth`, the signed-in `/devices` routes are mounted. */
  devices?: DeviceStatusService;
  /** When given together with `auth`, the signed-in `/tickets` routes are mounted. */
  tickets?: PrintJobService;
  /** When given together with `auth`, the signed-in `/weighing-session` routes are mounted. */
  weighingSession?: WeighingSessionService;
  /**
   * When given together with `auth`, the completion and the summary routes are mounted beside the
   * weighing session's own, on the same path.
   */
  weighingSessionCompletion?: WeighingSessionCompletionService;
  /**
   * When given together with `auth`, the supervisor-only `/supervisor` routes are mounted: the
   * progress view and the period report.
   */
  supervisor?: SupervisorService;
}

/** Builds the Express app: request logging with a request id, `GET /health`, `/auth`, `/audit`, `/containers`, `/config`, `/batches`, `/writeback`, `/scales`, `/scanner`, `/devices`, `/tickets` and `/supervisor` routes and the standard error responses. */
export function createApp({
  logger,
  exposeStack,
  healthCheck,
  auth,
  audit,
  containers,
  configuration,
  batches,
  batchSelection,
  writeback,
  scales,
  scanner,
  devices,
  tickets,
  weighingSession,
  weighingSessionCompletion,
  supervisor,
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

  if (auth && containers) {
    app.use("/containers", createContainerRouter(containers, auth));
  }

  if (auth && batches) {
    app.use("/batches", createBatchQueueRouter(batches, auth));
  }

  // The selection routes sit beside the queue, under the same path: the queue lists the work and the selection
  // picks one of the rows it listed.
  if (auth && batchSelection) {
    app.use("/batches", createBatchSelectionRouter(batchSelection, auth));
  }

  if (auth && writeback) {
    app.use("/writeback", createWritebackRouter(writeback, auth));
  }

  if (auth && scales) {
    app.use("/scales", createScaleRouter(scales, auth));
  }

  if (auth && scanner) {
    app.use("/scanner", createScannerRouter(scanner, auth));
  }

  if (auth && devices) {
    app.use("/devices", createDeviceStatusRouter(devices, auth));
  }

  if (auth && tickets) {
    app.use("/tickets", createTicketRouter(tickets, auth));
  }

  // The weighing session: the core domain's own routes. They sit behind the same guard as the
  // rest, because a session belongs to a signed-in operator.
  if (auth && weighingSession) {
    app.use(
      "/weighing-session",
      createWeighingSessionRouter(weighingSession, auth),
    );
  }

  // The completion and the summaries sit beside the session's own routes, on the same path: they
  // are the last moments of the same session, not a separate resource.
  if (auth && weighingSessionCompletion) {
    app.use(
      "/weighing-session",
      createWeighingSessionCompletionRouter(weighingSessionCompletion, auth),
    );
  }

  if (configuration) {
    if (!auth) {
      throw new Error("the /config routes need the auth service");
    }
    app.use(
      "/config",
      createConfigurationRouter({ service: configuration, auth }),
    );
  }

  // The supervisor's two views: the progress of the batches and the exceptions of a period.
  // They are behind the same guard as the audit route, so an operator's session never reaches
  // them.
  if (auth && supervisor) {
    app.use("/supervisor", createSupervisorRouter(supervisor, auth));
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger, exposeStack }));
  return app;
}
