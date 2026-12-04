---
stage: test
bolt: 018-batch-and-recipe
created: 2026-12-04T09:20:00Z
---

## Test Walkthrough: batch-and-recipe (bolt 018: selecting a batch and loading its recipe)

### Summary

Every acceptance criterion from the plan was checked against the code and against a live Dummy OrgaTEX, not
against the names of the tests. The unit suite is 1363 tests over 90 files, all passing; the shared suite is
183 tests over 10 files, all passing. The bolt adds **72 tests** across three new files. The new
`src/batches` module covers 100% of statements, 100% of functions, 100% of lines and 95.31% of branches,
against a target of 90%. The type check, the lint and the format check are clean.

One **defect in this bolt's own code** was found and fixed during this stage: the order of the checks in the
selection service. It was described under "The Check That Was in the Wrong Order" below.

One **pre-existing defect in the API's error handler** was found and **not** fixed, because fixing it would
change every route's behaviour and is outside this bolt's scope. It is described under "The Finding That Was
Left for Another Bolt" below.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `npx vitest run --reporter=dot` in `src/api` | 90 files, 1363 tests, all passing |
| Unit tests | `npx vitest run --reporter=dot` in `src/shared` | 10 files, 183 tests, all passing |
| Coverage | `npx vitest run --coverage` | `src/batches` 100% statements / 95.31% branches / 100% functions / 100% lines |
| Type check | `pnpm -r typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |
| Dummy server and the selection against it | `tsx dummy-services/main.ts`, then `tsx ../../tests/live/batch-recipe.live.ts` | the recipe arrived in 4 ms, inside NFR-02's three seconds |

### Coverage of the new modules

| Module | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| `batches/batch-recipe.ts` | 100% | 100% | 100% | 100% |
| `batches/batch-selection.ts` | 100% | 100% | 100% | 100% |
| `batches/batch-selection-errors.ts` | 100% | 100% | 100% | 100% |
| `batches/batch-selection-routes.ts` | 100% | 91.66% | 100% | 100% |
| **The bolt's own four modules** | **100%** | **95.31%** | **100%** | **100%** |

The two uncovered branches are `batch-selection-routes.ts` lines 52 and 64: the `body !== null` guard in
`batchIdFrom` and `codeFrom`. Express 5's `express.json()` refuses a `null` body with its own 400 before the
route runs, so over HTTP `req.body` is either `undefined` or a plain object or an array — never `null`. The
guard is defensive code for a body the parser does not deliver. Both functions are covered by the other
branches: a body that names no batch, a body that is an array, and a body whose field is not a string.

`batch-queue-service.ts` is at 87.5% branches on one line, which is bolt 017's defensive `?? "Not available"`
fallback and is not this bolt's code.

### Acceptance Criteria, One by One

**1. Touching a row and scanning the card select the same batch.**

Met, at two levels.

| Level | Test |
|---|---|
| Service | "selects the same batch as touching its row" |
| Route | "selects the same batch as touching its row" |

The route test asserts the whole `batch` and the whole `recipe` of the two answers are `toEqual` — not just
the batch id — so the two ways of selecting cannot drift apart in any field.

**2. An unknown scanned code is refused with 404 and the selection does not change.**

Met, at three levels: the service test "answers 404 for an unknown code and changes nothing" asserts both the
404 and that `getSelection()` is still null; the route test "answers 404 for an unknown code and changes
nothing" asserts the same over HTTP; and the scan test "refuses an unknown code and changes nothing" asserts
that the device's own path refuses it too and leaves nothing open.

**3. A scanned batch that is not eligible is refused with 409 and the reason.**

Met. The service test "refuses a scanned batch that is not eligible, with the reason" asserts the code
`BATCH_NOT_ELIGIBLE`, the status 409 and `details.reason === "Not released"`. The route test asserts the same
over HTTP.

The **scan** path carries the same text. The service test "shows the reason when the scanned batch may not be
started" asserts `outcome.reason === "Not released"` — the same words the queue shows on the disabled row, not
a generic sentence. That needed a `reasonOf` helper in the selection service that prefers `details.reason`,
mirroring the one the scan stream already has.

**4. A scan of another batch's card while one is open is refused with 409.**

Met. The service test "refuses a scan of another batch's card while one is open" asserts the code
`BATCH_ALREADY_SELECTED`, the status 409 and that the open selection is still B-24187. The route test
"answers 409 when another batch is already open, and keeps the open one" asserts the same over HTTP.

**5. Selecting the batch that is already open is allowed and changes nothing.**

Met. The service test "allows the batch that is already open to be selected again" asserts the same batch
comes back and the open selection is unchanged. The live check shows the same: `scan of the open batch:
selected`.

**6. The selection can be left, and then another batch can be selected.**

Met. The service test "allows another batch to be selected after the open one is left" and the route test
"leaves the open selection, so another batch may be selected" (which asserts 204). The route test also asserts
that `DELETE` answers 204 when there was nothing to leave — leaving nothing is still leaving.

**7. B-24187's recipe answers with five components, each with chemical id, name, target, unit and tolerance.**

Met, in three places.

| Where | What it asserts |
|---|---|
| The live check against the running dummy | B-24187's recipe came back with 5 components, each with its chemical id, name, target in mg, tolerance in mg and its lot. |
| The service test | "gives every component its chemical id, name, target, unit and tolerance" asserts the whole first component with `toEqual`. |
| The route test | "gives every component its chemical id, name, target, unit and tolerance" asserts the same over HTTP, and "answers with the recipe of the batch" asserts the five components and the first one's chemical id and unit. |

The whole component is asserted with `toEqual`, so a missing or renamed field fails the test rather than
slipping through.

**8. The recipe is loaded within 3 seconds against the running dummy.**

Met, and measured rather than assumed. The live check against the running Dummy OrgaTEX:

```
budget: 3000 ms
select by touch: B-24187 SO-9931 JET-04 100% CTN knit shade=Teal 4C status=RELEASED
  recipe B-24187 (Teal 4C) with 5 components, loaded in 4 ms
    1. DYE-1180 Remazol Brill. Blue RSPL target=1240000 mg tolerance=6000 mg lot=2026-0341
    2. DYE-2204 Remazol Red RB target=386000 mg tolerance=2000 mg lot=2026-0298
    3. DYE-4471 Remazol Yellow RGB target=94000 mg tolerance=500 mg lot=2026-0387
    4. AUX-0101 Sodium Sulphate target=24000000 mg tolerance=120000 mg lot=2026-0112
    5. AUX-0107 Soda Ash target=9600000 mg tolerance=48000 mg lot=2026-0155
  inside the three-second budget: yes
```

4 ms against the real wire format, inside the 3 000 ms budget.

The budget is also **enforced**, not only checked afterwards. The service test "gives the recipe three seconds
by default" asserts the timer is armed with 3 000, and "fails when the recipe does not arrive in time, and
selects nothing" expires the timer by hand and asserts `RECIPE_NOT_LOADED` with status 504 and that nothing is
selected. No test waits for real time: the timer and the clock are both injected and driven by the test.

**9. A recipe that cannot be loaded shows an error and leaves no selection.**

Met. Three cases, all leaving nothing selected.

| Case | Test | What happens |
|---|---|---|
| The outside system is down | "passes on the outside system's failure" (service) | The adapter's own `ORGTEX_UNAVAILABLE` is passed on unchanged; nothing is selected. |
| The recipe does not arrive in time | "fails when the recipe does not arrive in time, and selects nothing" | `RECIPE_NOT_LOADED` (504); nothing is selected. |
| The recipe has no components | "refuses a recipe with no components, and selects nothing" | `RECIPE_INVALID` (502); nothing is selected. |

**10. A recipe with zero components is refused as invalid.**

Met. The recipe test "refuses a recipe with no components, because there is nothing to weigh" asserts the code
`RECIPE_INVALID` and the status 502; the service test asserts the same refusal through the selection, and the
route test "answers 502 for a recipe with no components" asserts it over HTTP.

**11. The recipe cannot be written: there is no write route.**

Met. The route test "has no route that writes a recipe" sends `POST`, `PUT`, `PATCH` and `DELETE` to
`/batches/:batchId/recipe` and asserts each one answers 404 with `NOT_FOUND`. It is a positive assertion that
the write side does not exist, not an absence of evidence.

**12. The adapter's own tests still pass, unchanged.**

Met. **The OrgaTEX adapter was not modified at all** in this bolt — not one line of `src/api/src/orgatex/`. Its
tests pass untouched, which is the point: the plan decided not to widen the adapter, and that decision was
honoured.

The reason is worth repeating, because it is the finding of this bolt: bolt 011 made the components
deliberately unit-free and wrote a test for it ("gives the caller no way to tell grams from kilograms"). The
component the station shows therefore states **its own** unit — always `"mg"` — and the screen unit (kg) is
applied at the edge with the shared `formatKilograms`, as D-1 says. Carrying the outside system's unit through
would have reversed a decision another bolt made on purpose and broken its test.

**13. Type check, lint and format check are clean.**

Met. `pnpm -r typecheck`, `pnpm lint` and `pnpm format:check` all pass with no output.

### The Check That Was in the Wrong Order

This is the one defect in this bolt's own code that this stage found.

The selection service runs three checks: the eligibility, the open selection, and the recipe. It was first
written with the open-selection check **first**:

```ts
if (selection !== null && selection.batch.batchId !== batch.batchId) {
  throw batchAlreadySelected(selection.batch.batchId);
}
await queue.assertStartable(batch.batchId);
```

The live check showed what that produces. With B-24187 open, a scan of the **queued** B-24188's card was
refused with:

```
select of a queued batch: refused with Another batch is already selected
```

That is the wrong message. The operator scanned a queued batch and is told the station is busy; what is wrong
with the batch they named is that it is **not released**. The station's own state is the less useful answer.

The eligibility check now runs first, and the live check shows the difference:

```
select of a queued batch: refused with This batch cannot be started
```

The rule that decides it: **the batch's own state is reported before the station's state.** A batch that may
not be started is refused with the reason the queue shows on its disabled row, whatever else is open. Only a
batch that could otherwise be started is refused because another batch is open.

The test "gives the batch's own reason when the named batch may not be started, even while one is open"
pins this down: with B-24187 open, selecting the queued B-24188 answers `BATCH_NOT_ELIGIBLE` with the reason
"Not released", and the open selection is unchanged.

### The Finding That Was Left for Another Bolt

While writing the boundary tests, a **pre-existing defect in the API's error handler** was found.

Express 5's `express.json()` refuses a body that is not a JSON object or array — `null`, a bare string, a bare
number — with its own `SyntaxError`, which it passes to the error handler. The API's handler treats anything
that is not an `AppError` as an unexpected failure and answers **500**:

```
POST /auth/sign-in  with the body "null"  →  500 {"error":{"code":"INTERNAL_ERROR", ...}}
```

This is **not** caused by this bolt: the probe above was run against `/auth/sign-in`, which has existed since
bolt 003. A malformed body should be a **400**, not a 500.

It was **not** fixed here on purpose. The fix belongs in `src/api/src/errors/error-handler.ts` and would change
the answer of every route in the API, which is a change outside unit 008's two stories and outside bolt 018's
scope. It is recorded here so it is not lost.

The dummy services already do this correctly — `src/api/dummy-services/dummy-error.ts` checks
`error.type === "entity.parse.failed"` — so the pattern is in the repository and can be copied.

The selection routes are not affected by this in practice: they read their input through `batchIdFrom` and
`codeFrom`, which treat a missing or a non-string field as "no batch was named" and answer 404. The route
tests cover that with a body that is empty, one whose field is an empty string, one whose field is
whitespace, one whose field is a number, and one whose body is an array.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `batch-recipe.test.ts` | 5 | The recipe view: every field of a component, whole milligrams, the order the outside system gave, the batch and the shade, and the refusal of an empty recipe. |
| `batch-selection.test.ts` | 39 | The service: touch, scan, the open selection, leaving, the recipe budget, a recipe that cannot be used, the scan the device delivered, reading a recipe on its own, the real timer and a refusal that is not a typed one. |
| `batch-selection-routes.test.ts` | 28 | The five routes over HTTP: the statuses the plan promises, the session guard on every one, the guards at the boundary, that the recipe is read-only and that an app without the selection service has no such routes. |

### Notes

- **The plan's Checkpoint 5 rule was followed.** The tests were written before the implementation and run only
  after the plan was approved. The dummy server was started and the selection was run against it after that
  approval as well. No package was installed, no container was built and no database was touched by this bolt.
- **No test waits for real time.** The recipe budget is spent on an injected timer and the elapsed time is
  measured on an injected clock, both driven by the test. The one exception is the test of the *real* timer
  (`createRealSelectionTimer`), which has to wait 20 ms for a real `setTimeout` to fire — that is the point of
  the test.
- **The live check script lives under `tests/`, not in `src/api/src/`.** The repository's lint rule forbids
  `console` in production code. It is a script, not a test, and it is deliberately not part of `pnpm test`,
  because it needs a live process on port 4100. It must be run from the `src/api` workspace, where `tsx` is a
  dependency.
- **The station's own subscription to the scanner is wired in `main.ts`, not in the service.** Unit 006's
  `ScannerPort` has no live channel, so the station subscribes to the scanner *service* (which has `watch()`).
  The service's dependency on the scanner service is therefore optional, and the API can be built without one.
  The service's own `handleScan` is tested directly, so the rule is covered without a live scanner.
- **The selection is held in memory.** A restart loses it. That is deliberate at this stage: the weighing
  session (unit 009) will own the durable association.
- **The recipe's unit is the station's unit, not the source's.** The outside system states dyes in grams and
  auxiliaries in kilograms; the station does not repeat that. The live check shows the effect: a dye at
  "1240.0 g" arrives as 1 240 000 mg and an auxiliary at "24.000 kg" as 24 000 000 mg. D-1 puts the screen unit
  at the edge, so the rail shows kilograms whatever the source said.
- **The dummy's seed data is a proposed contract**, not the real OrgaTEX. When the real format is known, the
  change is confined to `orgatex-client.ts`.
- **Every route needs a signed-in operator.** The routes are behind the session guard like `/batches`, because
  the selection and the recipe are the operator's work.
