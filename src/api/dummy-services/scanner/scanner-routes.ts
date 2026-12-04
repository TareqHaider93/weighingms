import { Router } from "express";

import { parseScanTrigger } from "./scan-event";
import type { ScanStore } from "./scan-store";

/**
 * The training contract of the dummy scanner, mounted under `/api`. It is a proposed contract
 * (UQ-9), added so the scan-driven workflow can be demonstrated.
 *
 * A scan is triggered with the type of label and the code that was read. The dummy delivers the
 * event without judging the code: an unknown code is delivered like any other, and the consumer
 * handles it as unknown.
 */
export function createScannerRouter(scanner: ScanStore): Router {
  const router = Router();

  router.post("/scanner/scan", (req, res) => {
    const trigger = parseScanTrigger(req.body);
    const event = scanner.deliver(trigger);
    res.status(201).json(event);
  });

  router.get("/scanner/events", (_req, res) => {
    res.json({ events: scanner.list() });
  });

  return router;
}
