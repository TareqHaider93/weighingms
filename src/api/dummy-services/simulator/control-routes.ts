import { Router } from "express";

import { DummyError } from "../dummy-error";
import { parseScenarioRequest } from "../scales/scenario-request";

import { parseCalibrationRequest } from "./calibration";
import { applyFault, type ControlState } from "./control-state";
import { parseFaultRequest, parseFaultTarget } from "./fault-target";

/**
 * The control API of the simulator, mounted under `/api/simulator`. It is a proposed training
 * contract (UQ-9): the presenter drives the dummies through it, and the control page is only a
 * client of it. Every action the page offers is here, so the same action works from curl.
 */
export function createControlRouter(state: ControlState): Router {
  const router = Router();

  function requireScale(scaleId: string): void {
    if (state.scales.find(scaleId) === undefined) {
      throw new DummyError(
        404,
        "SCALE_NOT_FOUND",
        `Scale ${scaleId} does not exist`,
      );
    }
  }

  /**
   * The panel's read-back. It shows what the presenter needs to see while presenting: the faults
   * that are active, the scales with their weight and calibration state, and the last printed
   * ticket. It answers even while a dummy is faulted, because the presenter has to be able to see
   * which dummy is down and clear it.
   */
  router.get("/state", (_req, res) => {
    const scales = state.scales.list().map((scale) => {
      const status = state.scales.status(scale.scaleId);
      return {
        ...scale,
        calibrationDueDate: status.calibrationDueDate,
        isCalibrationDue: status.isCalibrationDue,
        reading: state.scales.read(scale.scaleId),
      };
    });

    res.json({
      faults: state.faults.list(),
      scales,
      lastPrintJob: state.devices.printer.list().at(-1) ?? null,
    });
  });

  router.get("/faults", (_req, res) => {
    res.json({ faults: state.faults.list() });
  });

  /**
   * Injects a fault on a dummy. The dummy stays unavailable until the fault is cleared.
   */
  router.post("/faults", (req, res) => {
    const request = parseFaultRequest(req.body);
    const fault = state.faults.inject(request);
    applyFault(state, fault.target, false);

    res.status(201).json(fault);
  });

  /**
   * Clears the fault on a dummy, which makes it available again. Clearing a dummy that has no
   * fault is not an error: the presenter may press the button twice.
   */
  router.delete("/faults/:target", (req, res) => {
    const target = parseFaultTarget(req.params.target);
    state.faults.clear(target);
    applyFault(state, target, true);

    res.json({ target, isAvailable: true });
  });

  /**
   * Starts a scenario on a scale. The panel's dispense, overshoot and reset buttons are calls to
   * this route with a different scenario name.
   */
  router.post("/scale/:scaleId/scenario", (req, res) => {
    requireScale(req.params.scaleId);
    const request = parseScenarioRequest(req.body);

    state.scales.startScenario(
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
      reading: state.scales.read(req.params.scaleId),
    });
  });

  /** Puts a scale back to zero, without starting a scenario. */
  router.post("/scale/:scaleId/reset", (req, res) => {
    requireScale(req.params.scaleId);
    state.scales.reset(req.params.scaleId);

    res.json({
      scaleId: req.params.scaleId,
      reading: state.scales.read(req.params.scaleId),
    });
  });

  /**
   * Sets the calibration due date of a scale. A date in the past makes the scale report out of
   * calibration, which is how FR-13 is demonstrated.
   */
  router.post("/scale/:scaleId/calibration", (req, res) => {
    requireScale(req.params.scaleId);
    const request = parseCalibrationRequest(req.body);
    state.scales.setCalibrationDueDate(
      req.params.scaleId,
      request.calibrationDueDate,
    );

    res.json(state.scales.status(req.params.scaleId));
  });

  return router;
}
