---
stage: test
bolt: 010-dummy-services
created: 2026-12-04T13:25:00Z
---

## Test Report: Simulator Panel and Fault Injection

### Summary

- **Tests**: 962/962 passed (67 test files, of which 6 are new and 2 are extended)
- **New tests**: 54 (79 in the new `simulator` folder, plus the extended cases in the two existing
  files, minus the two cases that already existed)
- **Coverage**: the new `simulator` module at 100% statements, branches, functions and lines; the
  whole `dummy-services` module at 99.05% statements and 98.07% branches in the `simulator` folder
- **Checks**: `pnpm -r typecheck`, `pnpm test`, `pnpm lint` and `pnpm format:check` all clean
- **Live run**: the panel and the whole control API were exercised against a running dummy services
  process on port 4110, with the scenario, the three faults, the calibration date, the clearing of a
  fault and the reset

### Test Files

- [x] `src/api/dummy-services/simulator/fault-target.test.ts` - the fault targets: the four dummies
      are named, a target that is not one of them is refused, the default kind and message are
      filled in, and a blank kind or message is refused rather than stored.
- [x] `src/api/dummy-services/simulator/fault-store.test.ts` - the injected faults: a target with a
      fault is unavailable, clearing it makes the target available again, clearing a target without a
      fault is a no-op, two targets keep their own faults, a second fault replaces the first, the
      faults are listed in a fixed order and the reset forgets them all.
- [x] `src/api/dummy-services/simulator/calibration.test.ts` - the calibration state: a due date in
      the past is out of calibration, a due date today is still in calibration until the day ends,
      a due date in the future and a scale with no due date are in calibration, and the request
      reading refuses a body that is not an object, a missing date, a timestamp and an impossible
      date.
- [x] `src/api/dummy-services/simulator/control-routes.test.ts` - the control API: the panel state,
      the scenario route and the scenario it starts, the reset route, the calibration route and the
      scale it makes out of calibration, the fault injection and clearing, an unknown target, and the
      last printed ticket.
- [x] `src/api/dummy-services/simulator/fault-behaviour.test.ts` - the four dummies while they are
      faulted: the scale reports itself as not connected and refuses to hand out a reading or a
      tare, the OrgaTEX refuses every path that touches it, the scanner refuses a scan, the printer
      refuses a ticket, none of them records anything while they are down, each comes back when its
      fault is cleared, several faults at once stay apart, and the reset clears them.
- [x] `src/api/dummy-services/simulator/simulator-panel.test.ts` - the control page: it is served at
      its own URL, it offers the scale actions and the fault control the story names, and it is not
      served under the operator API's paths.
- [x] `src/api/dummy-services/scales/scale-store.test.ts` - extended: the status carries the
      calibration state beside the due date, and a scale whose date is in the past is out of
      calibration.
- [x] `src/api/dummy-services/app.test.ts` - extended: the control page and its assets are served,
      and the reset clears the injected faults.

### Acceptance Criteria Validation

- ✅ **Given the panel is open, When I press dispense, overshoot or reset, Then the dummy scale
  follows the chosen scenario**: covered by `control-routes.test.ts` (the scenario route starts the
  named scenario and the scale settles where the scenario says — the overshoot lands at the target
  plus 4.8 tolerances) and by `simulator-panel.test.ts` (the page offers the three buttons). The
  page's buttons are calls to the same route, so the panel and the API cannot drift apart.
- ✅ **Given a fault is injected, When it is applied to the scale, OrgaTEX, scanner or printer,
  Then that dummy becomes unavailable until cleared**: covered by `fault-behaviour.test.ts` for all
  four dummies — each refuses to serve, none of them records anything while it is down, and each
  comes back when its fault is cleared. Verified live for the scale, the OrgaTEX and the printer.
- ✅ **Given calibration due is set on the Precision Scale, When its status is read, Then it reports
  out of calibration**: covered by `control-routes.test.ts` (the calibration route makes the scale
  report `isCalibrationDue: true`) and by `scale-store.test.ts` (the status carries the state
  beside the date, and the other scale stays in calibration). Verified live on the Precision Scale.
- ✅ **Given the same actions, When they are called as API requests, Then they work without the
  panel**: every action of the panel is a call to the control API, and the whole flow was driven
  over HTTP with no page open — the scenario, the weight it produced, the three faults, the
  `503`s, the clearing, the calibration date and the reset.

### Issues Found

None in the new code. Two things were found and fixed while writing the tests:

- The calibration request parser accepted an impossible date. `Date.parse` reads `2026-02-31` as
  31 February and rolls it over into the next month instead of refusing it, so the parser now
  accepts a date only when it survives the round trip unchanged.
- The scale's seed due dates are full ISO timestamps, while the control API takes a plain date.
  The calibration comparison reads both, so a seed scale and a date the presenter set are judged the
  same way.

Two pre-existing test files needed adjusting because the dummy state grew a `faults` part:
`app.test.ts` built a partial `DummyState` by hand, and it now carries the faults too. That is a
test fixture following the state, not a defect in the product.

The known flaky auth-log test (a random UUID request id can contain the PIN digits) did not fail in
any of the runs made for this bolt. It was not touched.

### Notes

- The coverage figures come from running the `api` project over the `dummy-services` folder alone.
  Running the whole `api` project with coverage pulls in the Prisma-backed modules that need the
  Docker MongoDB replica set, which is outside this bolt.
- The live run used port 4110, because port 4100 already carried the dummy services process of the
  main checkout. The panel was reached at `/simulator/` and answered `200` with the HTML.
- The control API and the panel are **proposed training contracts (UQ-9)**. Bolt 014 (scale
  adapter), bolt 015 (device integration) and bolt 018 should treat them as provisional.
