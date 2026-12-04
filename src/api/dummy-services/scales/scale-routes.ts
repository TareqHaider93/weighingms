import { Router } from "express";

import { DummyError } from "../dummy-error";

import { parseScenarioRequest } from "./scenario-request";
import type { ScaleStore } from "./scale-store";

/**
 * The training contract of the dummy scales, mounted under `/api`. The scenario control is a proposed
 * contract (UQ-9), added so the weighing situations can be demonstrated.
 */
export function createScaleRouter(store: ScaleStore): Router {
  const router = Router();

  function requireScale(scaleId: string): void {
    if (store.find(scaleId) === undefined) {
      throw new DummyError(
        404,
        "SCALE_NOT_FOUND",
        `Scale ${scaleId} does not exist`,
      );
    }
  }

  router.get("/scales", (_req, res) => {
    res.json({ scales: store.list() });
  });

  router.get("/scales/:scaleId/status", (req, res) => {
    requireScale(req.params.scaleId);
    res.json(store.status(req.params.scaleId));
  });

  router.get("/scales/:scaleId/weight", (req, res) => {
    requireScale(req.params.scaleId);
    res.json(store.read(req.params.scaleId));
  });

  router.post("/scales/:scaleId/tare", (req, res) => {
    requireScale(req.params.scaleId);
    res.json(store.tare(req.params.scaleId));
  });

  router.post("/scales/:scaleId/scenario", (req, res) => {
    requireScale(req.params.scaleId);
    const request = parseScenarioRequest(req.body);

    store.startScenario(
      req.params.scaleId,
      request.name,
      request.targetMg,
      request.toleranceMg,
    );

    res.status(202).json({
      scaleId: req.params.scaleId,
      scenario: request.name,
      targetMg: request.targetMg,
      toleranceMg: request.toleranceMg,
      reading: store.read(req.params.scaleId),
    });
  });

  return router;
}
