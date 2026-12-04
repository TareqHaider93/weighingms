---
stage: implement
bolt: 008-dummy-services
created: 2026-12-04T09:30:00Z
---

## Implementation Walkthrough: dummy-services (bolt 008: the dummy scales and their scenarios)

### Summary

The dummy services now carry two training scales — a Precision Scale (3 kg, 0.1 g) and a Heavy-Duty Scale
(32 kg, 1 g) — that report resolution-respecting readings with a stable flag, a tare and a status showing
the connection state and the calibration due date. A simulator drives them: a scenario starts the weight
rising on the prototype's own easing curve until it lands on the point the caller asked for. The curve runs
on an injected timer, so the whole behaviour is exercised deterministically without waiting for real time.

### Structure Overview

- `src/api/dummy-services/scales/` mirrors the shape of `orgatex/`: the definitions, the reading model, the
  scenario engine, the store and the routes, each with its own test file.
- `scale-definitions.ts` holds the two scales, built with the shared `createScaleProfile`, plus the facts
  the dummy owns (the calibration due date and the connection state).
- `weight-reading.ts` is the reading model and the rule that rounds a weight down to the scale's resolution.
- `scenario.ts` is the engine: the five scenario names, where each one lands, and the easing curve.
- `scale-store.ts` holds the state of the two scales and runs the scenario on the timer.
- `scenario-request.ts` reads and validates the body of a scenario request.
- `scale-routes.ts` is the training contract's endpoints, mounted under `/api` next to the Dummy OrgaTEX.
- The scales join the dummy's own state, so `POST /admin/reset` returns them to the seed too.

### Completed Work

- [x] `dummy-services/scales/scale-definitions.ts` - the two training scales and their seed state
- [x] `dummy-services/scales/weight-reading.ts` - the reading model and the resolution rounding
- [x] `dummy-services/scales/scenario.ts` - the five scenarios, their landing points and the easing curve
- [x] `dummy-services/scales/scale-store.ts` - the scales' state, the tare, the status and the timer
- [x] `dummy-services/scales/scenario-request.ts` - the scenario body's validation
- [x] `dummy-services/scales/scale-routes.ts` - the scales' endpoints under `/api`
- [x] `dummy-services/state.ts` - the scales join the dummy's state and its reset
- [x] `dummy-services/app.ts` - the scale router is mounted under `/api`
- [x] `dummy-services/main.ts` - the shutdown stops any running scenario
- [x] `src/api/tests/scale-profile-consistency.test.ts` - the dummy's scales against the seed configuration
- [x] `src/api/vitest.config.ts`, `src/api/tsconfig.json` - the new test folder is picked up

### Key Decisions

- **The scales are declared with the shared `createScaleProfile`, and a test outside the dummy's tree
  checks them against the seed configuration.** The dummy may not import `src/api/src` (the ESLint
  boundary), so the two sets of numbers are duplicated on purpose and `scale-profile-consistency.test.ts`
  is what keeps them from drifting. It sits in `src/api/tests/` because that is the one place where both
  sides may be known at once.
- **Every reported quantity is rounded down to the scale's resolution**, the gross and the net alike. A
  scale that cannot show a fraction of its smallest step reports the step it has reached.
- **The tare is the weight the scale is showing**, so it is rounded to the resolution as well. A tare taken
  from the unrounded weight would leave a residue of one step in the net reading, which an API test caught.
- **The scenario's landing point is derived from the target and tolerance the caller supplies.** The dummy
  computes where to stop and never judges whether that is a good place (DUM-6).
- **The timer is injected.** The store takes a timer-shaped dependency, so the tests drive the curve by
  hand and never sleep. The real timer steps every 34 ms, the prototype's own cadence.
- **The stable flag is false while a scenario is moving and true once it settles.** A scale at rest, with
  no scenario running, is stable.
- **A scenario on a disconnected scale is refused** with 409 `SCALE_NOT_CONNECTED`, which is the story's
  edge case.

### Deviations from Plan

- **The stall landing point moved from `target - 0.4 x tolerance` to `target - 1.5 x tolerance`.** The
  earlier point is inside the acceptable range, so a stall there would have demonstrated a successful
  weighing rather than a stall. The story requires the weight to stay *below* the range.
- **`enter-range` was added as the fifth scenario.** The unit brief names it and the prototype's two
  buttons do not cover it; it lands exactly on the target.
- **A `scaleTimer` option was added to `createDummyState`**, so the API tests can drive the curve.
- **`src/api/tests/` was added** for the scale profile consistency check, together with the vitest include
  and the tsconfig entry that reach it.
- **The plan's `POST /api/scales/:scaleId/reset` endpoint was not built.** The `reset` scenario is one of
  the five the unit brief names, and it does the same job through the scenario endpoint. A separate reset
  route would have been a second way to do one thing.
- **`stopAll` was wired into the dummy's shutdown**, so a running scenario does not keep the process alive.

### Dependencies Added

- None.

### Developer Notes

- The scenario names are `dispense`, `enter-range`, `stall`, `overshoot` and `reset`, in
  `SCENARIO_NAMES` in `scales/scenario.ts`. Bolt 010's simulator panel and fault injection will drive the
  same names, and the fault injection can use `setConnected` to make a scale unavailable.
- `store.setConnected(scaleId, isConnected)` is how a scale is made unavailable. It is not exposed over
  HTTP in this bolt; bolt 010 adds the fault-injection endpoint.
- The `scale-store.test.ts` and `scale-routes.test.ts` files each build a small manual timer. It is worth
  keeping those two in step if the timer's shape ever changes.
- `scenarioStepMg` takes the landing point, not just the target, because each scenario lands somewhere
  different and the easing has to be measured against the point actually being approached.
