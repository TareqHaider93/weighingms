import { randomUUID } from "node:crypto";

import express, { type Express } from "express";
import pinoHttp from "pino-http";
import type { Logger } from "pino";

import { createDummyErrorHandler, dummyNotFoundHandler } from "./dummy-error";
import { createOrgatexRouter } from "./orgatex/orgatex-routes";
import { createPrinterRouter } from "./printer/printer-routes";
import { createScaleRouter } from "./scales/scale-routes";
import { createScannerRouter } from "./scanner/scanner-routes";
import type { DummyState } from "./state";

export interface DummyAppDependencies {
  logger: Logger;
  state: DummyState;
}

/**
 * Builds the Express app of the dummy external systems: request logging, `GET /health`, the training-only
 * `POST /admin/reset`, the Dummy OrgaTEX, the dummy scales, the dummy scanner and the dummy printer under
 * `/api`, and the dummy's own error format.
 */
export function createDummyApp({
  logger,
  state,
}: DummyAppDependencies): Express {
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

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "dummy-services" });
  });

  app.post("/admin/reset", (_req, res) => {
    state.reset();
    res.json({ status: "reset" });
  });

  app.use("/api", createOrgatexRouter(state.orgatex));
  app.use("/api", createScaleRouter(state.scales));
  app.use("/api", createScannerRouter(state.devices.scanner));
  app.use("/api", createPrinterRouter(state.devices.printer));

  app.use(dummyNotFoundHandler);
  app.use(createDummyErrorHandler(logger));
  return app;
}
