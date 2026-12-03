---
stage: test
bolt: 017-batch-and-recipe
created: 2026-12-03T20:55:00Z
---

## Test Walkthrough: batch-and-recipe (bolt 017: the batch queue and eligibility)

### Summary

Every acceptance criterion from the plan was checked against the code and against a live Dummy OrgaTEX, not
against the names of the tests. The unit suite is 649 tests over 43 files, all passing. The new
`src/batches` module covers 100% of statements and 92.85% of branches, against a target of 90%; the
widened `src/orgatex` module is at 97.22% statements and 91.83% branches. The type check, the lint and the
format check are clean.

No defect was found in this bolt's own code during this stage. One test was **wrong** when it was first
written and was corrected against the plan: it asserted that an unknown status is refused, which contradicts
the plan's decision that the outside system's vocabulary is not closed. The test now asserts the opposite —
the status is passed on, and the station decides what to do with it.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 43 files, 649 tests, all passing |
| Coverage | `pnpm test:coverage` | `src/batches` 100% statements / 92.85% branches / 100% functions; `src/orgatex` 97.22% / 91.83%; all files 99.38% / 97.66% |
| Type check | `pnpm typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |
| Dummy server and the queue against it | `tsx dummy-services/main.ts`, then `tsx ../../tests/live/batch-queue.live.ts` | all calls answered as the plan says |
| The adapter's own tests | `pnpm --filter @weighingms/api test` | bolt 011's 24 adapter tests still pass, unchanged |

### Coverage of the new modules

| Module | Statements | Branches | Functions |
|---|---|---|---|
| `batches/batch-eligibility.ts` | 100% | 100% | 100% |
| `batches/batch-queue-routes.ts` | 100% | 100% | 100% |
| `batches/batch-queue-service.ts` | 100% | 87.5% | 100% |
| **The new module as a whole** | **100%** | **92.85%** | **100%** |
| `orgatex/orgatex-client.ts` (widened) | 97.14% | 91.83% | 100% |

The one uncovered branch is `batch-queue-service.ts` line 103: the `?? "Not available"` fallback, which can
only be reached if a status the rule marks as not selectable has no reason at all. No such status exists —
every not-selectable branch of the rule carries a reason — so the branch is unreachable in practice. It is
defensive code, and the module is above the plan's 90% target either way.

In `orgatex-client.ts`, lines 199 and 203 are the same two defensive fallbacks bolt 011 left: the case where
a `throw` is not an `Error`. Both are above the target.

### Acceptance Criteria, One by One

**1. All four seed batches appear in the queue with every field FR-01 lists.**

Met, checked against the live dummy. The queue returned all four:

```
batches: 4
  B-24187 SO-9931 JET-04 100% CTN knit Teal 4C components=5 status=RELEASED selectable=true
  B-24188 SO-9931 JET-07 100% CTN knit Teal 4C components=5 status=QUEUED selectable=false reason="Not released"
  B-24190 SO-9944 JET-02 CVC fleece Navy 12 components=7 status=RELEASED selectable=true
  B-24191 SO-9947 WINCH-01 Viscose jersey Rose 08 components=4 status=QUEUED selectable=false reason="Not released"
```

Every field the story names — batch, order, machine, fabric, shade, components, status — is present, and
the field names are the ones the story uses. Covered by the route test "returns all four batches with every
field", which asserts the whole first entry with `toEqual`, so a missing or renamed field fails the test.

**2. `RELEASED` and `WEIGHING` batches are selectable; `QUEUED` shows "Not released".**

Met. `RELEASED` and `WEIGHING` are selectable, `QUEUED` is not and shows "Not released". Covered at two
levels:

| Level | Test |
|---|---|
| Rule | "lets a released batch be selected", "lets a weighing batch be resumed", "refuses a queued batch with the reason 'Not released'" |
| Service | "lets a weighing batch be resumed", "marks a queued batch as not selectable and says why" |
| Route | "shows a queued batch as not selectable, with the reason" |

The live check above shows the same four rows with the same outcomes.

**3. A start check for a `QUEUED` batch is refused with 409.**

Met. `assertStartable` throws `BATCH_NOT_ELIGIBLE` with status 409 and the reason in `details.reason`:

```
start B-24187: allowed
start B-24188: refused with This batch cannot be started
start B-24190: allowed
start B-24191: refused with This batch cannot be started
```

Covered by four service tests — refused for `QUEUED`, `WEIGHED` and `CANCELLED`, and accepted for `RELEASED`
and `WEIGHING` — and by a 404 test for a batch the outside system does not know.

The start check is a service method, not a route, as the plan decided: starting a weighing session belongs
to unit 009 and needs the device integration. Bolt 022's route will call it.

**4. An unreachable OrgaTEX gives an error, not a stale list.**

Met, in two places. The unit test "passes on the outside system's failure, so no stale list is shown"
asserts the adapter's `ORGTEX_UNAVAILABLE` is not swallowed, and the route test "answers 503 when the
outside system cannot be reached, so no stale list is shown" asserts the HTTP answer is 503 with
`error.code = "ORGTEX_UNAVAILABLE"`.

The live check confirms it against a dead port:

```
unreachable: AppError: The OrgaTEX system is not available
```

The queue holds no cache, so there is nothing that could go stale. The 503 is the adapter's own error,
passed on unchanged.

**5. An empty successful read gives an empty list, not an error.**

Met. The route test "returns an empty list when there is no work, not an error" asserts `200` and
`{"batches": []}`. This is kept distinct from the 503 case above, because an empty list means "no work"
and an error means "I do not know what the work is" — the UI has to be able to tell them apart.

**6. No batch data is embedded in the station; every field comes from the adapter.**

Met. `src/api/src/batches/` contains no seed data, no batch constants and no fixtures. The queue service
depends on the `OrgatexPort` interface and reads everything through it. The four batches in the tests are
built by the test's own fake adapter, and the live check shows the real four coming over HTTP from the
dummy.

**7. The adapter's own tests still pass — `getReleasedBatches()` is unchanged.**

Met. The widening was additive. Bolt 011's 24 adapter tests pass unchanged, including "returns only the
released batches", which still filters to `RELEASED`. `getAllBatches()` is a new method beside it, not a
change to it. Bolt 012, which will use `getReleasedBatches()` for the write side, is unaffected.

**8. Unit tests at least 90% for the new modules; type check, lint and format clean.**

Met. `src/batches` is at 100% statements and 92.85% branches. `src/orgatex` is at 97.22% and 91.83%. The
type check, the lint and the format check are all clean.

### The Test That Was Wrong

The plan's decision is that the outside system's status vocabulary is **not closed**: the adapter passes on
whatever state the outside system reports, and the station decides what to do with it. The first version of
the eligibility test asserted the opposite — that a status the station does not know is refused — which
contradicts that decision and would have pushed the outside system's vocabulary into a TypeScript error at
the adapter.

The test was split into two that say what the plan actually says:

- "passes on a status it does not know, so the station can decide what to do with it" — the status reaches
  the rule, which marks it not selectable with the reason "Not available for weighing".
- "refuses a batch whose status is missing" — a batch with **no** status at all is refused by the adapter,
  because the field is required in the wire format. That is a malformed answer, not an unknown state.

The distinction matters: an unknown *state* is a legitimate value from the outside system and must not
crash the station, while a *missing* state is a broken answer and must be refused.

### Notes

- **The plan's Checkpoint 5 rule was followed.** The tests were written before the implementation, and run
  only after the plan was approved. The dummy server was started and the queue was run against it after
  that approval as well. No package was installed, no container was built and no database was touched by
  this bolt.
- **The adapter's port was widened, and that is a change to bolt 011's files.** It was found before any code
  was written, it is recorded in the plan, and it is additive. Bolt 011's behaviour is unchanged and its
  tests pass untouched.
- **The queue is read-only.** It changes nothing in OrgaTEX and nothing in the database.
- **The live check script lives under `tests/`, not in `src/api/src/`.** The repository's lint rule forbids
  `console` in production code; `tests/**` is where console is allowed. It is a script, not a test, and it
  is deliberately not part of `pnpm test`, because it needs a live process on port 4100. It must be run from
  the `src/api` workspace, where `tsx` is a dependency.
- **`CANCELLED` is handled but never seen.** The dummy's seed does not produce one, so the rule's
  `CANCELLED` branch is covered by a unit test rather than by the live check. The branch exists because the
  requirements name it.
- **The status vocabulary is the dummy's proposed contract**, not the real OrgaTEX. When the real format is
  known, the change is confined to `orgatex-client.ts` and the rule's default branch.
- **`GET /batches` needs a signed-in operator.** The route is behind the session guard like `/containers`,
  because the queue is the operator's work list.
