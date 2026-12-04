---
stage: implement
bolt: 010-dummy-services
created: 2026-12-04T13:15:00Z
---

## Implementation Walkthrough: Simulator Panel and Fault Injection

### Summary

The dummy services gained a simulator: a control API under `/api/simulator` and a control page
served at `/simulator`. The page is a thin client — every button is a call to the control API — so
the same actions work from curl and from Playwright with the page never opened. A fault injected on
a target makes that dummy unavailable until it is cleared, and a scale past its calibration date
reports out of calibration beside the date it already carried.

### Structure Overview

A new `simulator/` folder sits beside `orgatex/`, `scales/`, `scanner/` and `printer/`, with the
same shape those folders use: a domain module that holds the logic, a store that holds the state, a
routes module, and a test file beside each module.

- `simulator/fault-target.ts` — the four fault targets and the reading of a fault request.
- `simulator/fault-store.ts` — the injected faults, one per dummy.
- `simulator/calibration.ts` — whether a scale is past its calibration date, and the reading of a
  calibration request.
- `simulator/control-state.ts` — the one place that knows how a fault reaches the dummy it names.
- `simulator/control-routes.ts` — the control API.
- `simulator/public/` — the control page: the HTML, the stylesheet and the script.

The availability of the dummies is **not** in this folder. It lives in the store that owns the
state: `isAvailable` and `setAvailable` beside the existing state of the batch store, the scan store
and the print store; `isCalibrationDue` and `setCalibrationDueDate` beside the existing state of
the scale store.

`state.ts` grows a `faults` part, so `reset()` clears the faults along with everything else.
`app.ts` mounts the control router under `/api/simulator` and serves the page's folder under
`/simulator`.

### Completed Work

- [x] `src/api/dummy-services/simulator/fault-target.ts` - the four fault targets, and the reading
      of a fault request: the target, the kind of the failure and what the dummy would say.
- [x] `src/api/dummy-services/simulator/fault-store.ts` - the injected faults, one per dummy, with
      the order of the targets fixed so the panel does not shuffle.
- [x] `src/api/dummy-services/simulator/calibration.ts` - whether a scale is past its calibration
      date, and the reading of a calibration request.
- [x] `src/api/dummy-services/simulator/control-state.ts` - the mapping from a fault target to the
      dummy it makes unavailable.
- [x] `src/api/dummy-services/simulator/control-routes.ts` - the control API: the panel state, the
      faults, the scale actions and the calibration action.
- [x] `src/api/dummy-services/simulator/public/index.html` - the control page: the scale actions, the
      fault injection, the calibration date and the last printed ticket.
- [x] `src/api/dummy-services/simulator/public/panel.css` - the page's styling.
- [x] `src/api/dummy-services/simulator/public/panel.js` - the page's client: it collects what the
      presenter typed, posts it to the control API and draws what the API answered.
- [x] `src/api/dummy-services/scales/scale-store.ts` - the calibration state beside the calibration
      due date, and the way to set the date.
- [x] `src/api/dummy-services/scales/scale-routes.ts` - the scale's read paths refuse while it is
      disconnected.
- [x] `src/api/dummy-services/orgatex/batch-store.ts` - the availability of the dummy OrgaTEX.
- [x] `src/api/dummy-services/orgatex/orgatex-routes.ts` - every path that touches the OrgaTEX
      refuses while it is unavailable.
- [x] `src/api/dummy-services/scanner/scan-store.ts` - the availability of the dummy scanner.
- [x] `src/api/dummy-services/scanner/scanner-routes.ts` - every path that touches the scanner
      refuses while it is unavailable.
- [x] `src/api/dummy-services/printer/print-store.ts` - the availability of the dummy printer.
- [x] `src/api/dummy-services/printer/printer-routes.ts` - every path that touches the printer
      refuses while it is unavailable.
- [x] `src/api/dummy-services/state.ts` - the faults join the dummy state and are cleared by the
      reset.
- [x] `src/api/dummy-services/app.ts` - the control router under `/api/simulator` and the control
      page under `/simulator`.
- [x] `eslint.config.mjs` - the browser globals the control page's script uses.

### Key Decisions

- **The panel is a thin client over the control API**: the story asks that the same actions work as
  API requests, and the only way to make that true rather than likely is to make the API the
  implementation and the page a drawing of it. The page holds no rule of its own: it collects the
  target and the tolerance, posts them and renders the answer.
- **A fault is one entry per target, and the targets are the four dummies**: the story's edge case
  says several faults at once are independent, so the model is a map, not a list. A target holds at
  most one fault; a second fault on the same target replaces the first, because two faults on one
  dummy have no observable difference.
- **Unavailability is an error, not a flag**: the OrgaTEX, the scanner and the printer answer `503`
  in the dummy's own error format on every path that touches them. A flag in the body would let a
  caller keep reading stale data, which is what the fail-safe rule of the error-handling standard
  forbids. The codes are `ORGTEX_UNAVAILABLE`, `SCANNER_UNAVAILABLE` and `PRINTER_UNAVAILABLE`.
- **The scale's fault is a disconnection, not a new concept**: the scale already had
  `isConnected`, and story 004 of unit 006 reads it. A fault on the scale sets it to false, and the
  scale's weight and tare paths answer `503 SCALE_UNAVAILABLE`. The status endpoint still answers,
  and says the scale is not connected — that is how the station learns the scale is down.
- **The calibration state is a boolean beside the date**: `isCalibrationDue` is added to
  `ScaleStatus`; `calibrationDueDate` stays. The date is the fact the dummy owns and the boolean is
  derived from it. A scale due today is in calibration until the day ends, so the comparison is made
  at the start of the due date's day.
- **The check sits in the routes, not in the stores**: the stores are the dummy's state and the
  routes are its contract. A store that refused to be read would make the stores unusable for the
  panel itself, which has to read the state to show what is wrong. One place per route file decides
  what "unavailable" means for that dummy.
- **The page is plain HTML and vanilla JS**: one training control page does not justify a frontend
  build, and the page must not become a second place where the business rules live. It is served
  from the dummy's own folder, so it ships with the code it drives.
- **The panel's target and tolerance are the presenter's, not the dummy's**: the dummy does not know
  the recipe (DUM-6), so the presenter types them once and the buttons reuse them.

### Deviations from Plan

- The plan's route table listed `POST /api/simulator/scale/:scaleId/reset`. It is implemented as
  planned.
- The plan did not name the error codes. The implementation uses `ORGTEX_UNAVAILABLE`,
  `SCANNER_UNAVAILABLE`, `PRINTER_UNAVAILABLE` and `SCALE_UNAVAILABLE` for the four dummies, and
  `INVALID_FAULT` and `INVALID_CALIBRATION` for the two refused request bodies.
- The plan did not say where the fault store's target order came from. The implementation lists the
  faults in the fixed order `scale`, `orgatex`, `scanner`, `printer`, so the panel does not shuffle
  them between refreshes.
- The plan said the availability check would sit in the routes, and added the scale's `503` to the
  plan's table. The implementation keeps the scale's existing `409 SCALE_NOT_CONNECTED` on the
  scenario route (bolt 008's behaviour, untouched) and adds the `503` on the weight and tare paths.

### Dependencies Added

None. No new package: the control API uses the Express package the dummy services already had, and
the control page uses only the browser.

### Developer Notes

- The panel is at **`http://localhost:4100/simulator/`** on the dummy services process. It is a
  different URL from the operator terminal and a different process, so the operator UI never shows
  a demo control (SC-2).
- The control API is a **proposed training contract (UQ-9)**. Bolt 014 (scale adapter), bolt 015
  (device integration) and bolt 018 must treat it as provisional.
- The control routes are mounted at `/api/simulator`, so the paths are
  `/api/simulator/state`, `/api/simulator/faults`, `/api/simulator/faults/:target`,
  `/api/simulator/scale/:scaleId/scenario`, `/api/simulator/scale/:scaleId/reset` and
  `/api/simulator/scale/:scaleId/calibration`.
- The fault kinds are free text. `DEVICE_UNAVAILABLE` is the default; the presenter may name
  something else (`PAPER_OUT`, `ORGTEX_LINK_DOWN`) and the panel shows whatever was given.
- The panel's scale buttons are `dispense`, `overshoot`, `stall`, `enter-range` and `reset` — the
  five scenario names bolt 008 defined. The `reset` button posts the `reset` scenario, which lands
  at zero, exactly like the `reset` route.
- A scale fault disconnects **both** scales, because the fault target is the dummy scale as a whole,
  not one of its two units. A presenter who needs one scale up and the other down cannot get that
  from the fault targets; that would need a per-scale fault target, which the story does not ask for.
- The panel's script is a plain static asset. The ESLint config has an override for it, because the
  browser globals are not defined for ESLint and there is no bundler to tell it about them.
