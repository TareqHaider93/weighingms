import { Router } from "express";

import { DummyError } from "../dummy-error";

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

  /**
   * A faulted dummy scanner answers with a failure on every path that touches it. Handing back the
   * events it has already delivered would let the station believe the scanner is still working.
   */
  function requireAvailable(): void {
    if (!scanner.isAvailable()) {
      throw new DummyError(
        503,
        "SCANNER_UNAVAILABLE",
        "The scanner is unavailable",
      );
    }
  }

  router.post("/scanner/scan", (req, res) => {
    requireAvailable();
    const trigger = parseScanTrigger(req.body);
    const event = scanner.deliver(trigger);
    res.status(201).json(event);
  });

  router.get("/scanner/events", (_req, res) => {
    requireAvailable();
    res.json({ events: scanner.list() });
  });

  return router;
}
