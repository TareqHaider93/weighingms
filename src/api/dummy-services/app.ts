import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import express, { type Express } from "express";
import pinoHttp from "pino-http";
import type { Logger } from "pino";

import { createDummyErrorHandler, dummyNotFoundHandler } from "./dummy-error";
import { createOrgatexRouter } from "./orgatex/orgatex-routes";
import { createPrinterRouter } from "./printer/printer-routes";
import { createScaleRouter } from "./scales/scale-routes";
import { createScannerRouter } from "./scanner/scanner-routes";
import { createControlRouter } from "./simulator/control-routes";
import type { DummyState } from "./state";

export interface DummyAppDependencies {
  logger: Logger;
  state: DummyState;
}

/**
 * The folder the simulator control page is served from. The panel is a static page: it holds no rule of
 * its own, so it needs no build step and no bundler.
 */
const SIMULATOR_PUBLIC_DIR = fileURLToPath(
  new URL("./simulator/public/", import.meta.url),
);

/**
 * Builds the Express app of the dummy external systems: request logging, `GET /health`, the training-only
 * `POST /admin/reset`, the Dummy OrgaTEX, the dummy scales, the dummy scanner, the dummy printer and the
 * simulator control API under `/api`, the simulator control page under `/simulator`, and the dummy's own
 * error format.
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
  app.use(
    "/api/simulator",
    createControlRouter({
      faults: state.faults,
      scales: state.scales,
      orgatex: state.orgatex,
      devices: state.devices,
    }),
  );

  // The simulator control page. It has its own URL, on the dummy's own process, so the operator UI
  // never shows a demo control (SC-2).
  app.use("/simulator", express.static(SIMULATOR_PUBLIC_DIR));

  app.use(dummyNotFoundHandler);
  app.use(createDummyErrorHandler(logger));
  return app;
}
