---
stage: test
bolt: 008-dummy-services
created: 2026-12-04T09:45:00Z
---

## Test Report: dummy-services (bolt 008: the dummy scales and their scenarios)

### Summary

- **Tests**: 741/741 passed (49 files). The api project alone: 556/556 over 39 files.
- **Coverage**: the new `dummy-services/scales` module is at **98.59% statements, 98.03% branches and
  100% functions**. The whole api project is at 98.99% statements and 96.92% branches.

### Test Files

- [x] `src/api/dummy-services/scales/weight-reading.test.ts` - the resolution rounding and the reading model: the gross and the net respect the scale's step, the tare is subtracted, a negative net is allowed.
- [x] `src/api/dummy-services/scales/scenario.test.ts` - the scenario engine: where each of the five scenarios lands, the size of the easing step, that the weight never decreases, that a stall stays below the range, that an overshoot passes through the range before exceeding it, and that a settled scenario stays put.
- [x] `src/api/dummy-services/scales/scale-store.test.ts` - the store: the two scales, the tare, the stable flag, the resolution, the timer, the connection state, the reset and the refusal of a scenario on a disconnected scale.
- [x] `src/api/dummy-services/scales/scale-definitions.test.ts` - the two training scales and their calibration dates.
- [x] `src/api/dummy-services/scales/scale-routes.test.ts` - the API tests for every endpoint and every scenario, including the error cases.
- [x] `src/api/tests/scale-profile-consistency.test.ts` - the dummy's scales against the station's seed configuration.
- [x] `src/api/dummy-services/state.test.ts` - the scales join the dummy's state and its reset.
- [x] `src/api/dummy-services/app.test.ts` - the dummy app still handles the reset, the 404 and the 500.

### Acceptance Criteria Validation

- ✅ **`GET /api/scales` lists the Precision Scale (3 kg) and the Heavy-Duty Scale (32 kg)**: the API test asserts both entries, with their capacities, resolutions and display decimals.
- ✅ **A reading carries a stable flag and respects the scale's resolution**: the reading model rounds down to the scale's step, and a test asserts a Precision Scale reports a multiple of 100 mg and a Heavy-Duty Scale a multiple of 1 000 mg.
- ✅ **A tare makes the next net reading zero**: the API test takes a tare on a loaded scale and reads the net back as zero. This found a real defect — the tare was taken from the unrounded weight, which left a residue of one step — and the tare is now taken from the weight the scale is showing.
- ✅ **The status gives the connected state and the calibration due date**: the API test asserts both, and that the date parses.
- ✅ **`dispense` rises quickly, then eases, and lands inside the tolerance band**: the engine test compares the average early step with the average late step, and the landing is asserted to be within the band.
- ✅ **`enter-range` lands on the target, inside the band**: asserted in the engine test and over HTTP.
- ✅ **`stall` lands below the lower bound of the acceptable range**: the engine test asserts the landing point is below `target - tolerance` and that every step of the run stays below it.
- ✅ **`overshoot` passes through the range and then exceeds it**: the engine test samples the whole curve and asserts the range is entered before it is exceeded; the API test does the same over HTTP.
- ✅ **`reset` returns the weight to zero**: asserted in the engine, the store and over HTTP.
- ✅ **A scenario on a disconnected scale is refused**: the store test and the API test both assert the refusal, the API test with 409 `SCALE_NOT_CONNECTED`.
- ✅ **Readings are available at 10 per second or better**: the API test takes ten consecutive readings of a moving scale and asserts every one is a valid resolution-respecting reading and that the average reading is well inside the budget. The reading never blocks behind the simulator.
- ✅ **The dummy holds no scale data of its own that contradicts the shared kernel's profile**: `scale-profile-consistency.test.ts` asserts the two sets of numbers agree, scale for scale.
- ✅ **The dummy does not import API business logic**: the lint boundary holds. A probe that imported the seed configuration into the dummy was rejected by ESLint, and the consistency test lives outside the dummy's tree for that reason.
- ✅ **Unit tests at least 90% for the new modules; type check, lint and format clean**: the new module is at 98.59% statements and 98.03% branches; `pnpm -r typecheck`, `pnpm lint` and `pnpm format:check` all pass.

### Issues Found

- **The tare left a residue of one resolution step.** The tare was recorded from the raw weight while the
  reading reported the rounded weight, so `gross - tare` was negative by up to one step. The tare is now
  taken from the weight the scale is showing. The API test found it; the unit test did not, because the
  unit test tared a scale whose weight happened to be a multiple of its resolution.
- **The first draft of the plan put the stall landing point inside the acceptable range.** `target - 0.4 x
  tolerance` is within `target +/- tolerance`, so a stall there would have demonstrated a successful
  weighing. The plan was corrected to `target - 1.5 x tolerance` before the code was written.
- **The auth log test failed once during this stage**, with the PIN-matching assertion in
  `src/auth/auth-routes.test.ts`. This is the known flaky test: `pino-http` writes a random UUID request
  id, which contains the PIN's digits about once in twenty runs. It passed on every re-run, three
  consecutive clean runs of the api project were made, and the test was left untouched.

### Notes

- **The curve is driven by hand, never by sleeping.** The store takes an injected timer, and the tests
  call its callback by hand. The whole easing curve is therefore exercised in milliseconds and the
  results are identical on every run.
- The full suite was run three times in a row over the api project (556/556 each time) and once over both
  projects (741/741).
- The API tests take about 4 seconds, mostly the overshoot test, which samples the curve over HTTP. The
  same behaviour is covered exhaustively at the unit level, so the API test samples rather than exhausts.
- Not run: the workbook's live curl calls against a running server on port 4100, and the Docker-based
  database tests. Both are outside this bolt's scope and need separate approval.
- The `reset` scenario is the only one that starts settled, because it lands at zero. A test asserts this
  explicitly, so the behaviour is stated rather than assumed.
