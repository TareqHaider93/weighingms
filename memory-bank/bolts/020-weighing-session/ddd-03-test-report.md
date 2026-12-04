---
unit: 009-weighing-session
bolt: 020-weighing-session
stage: test
status: complete
updated: 2026-12-04T15:30:00Z
---

# Test Report - Weighing Session (start a session, select a chemical)

## Test Summary

| Category | Passed | Failed | Skipped | Coverage |
|----------|--------|--------|---------|----------|
| Unit (domain aggregate) | 32 | 0 | 0 | 100% |
| Unit (service) | 24 | 0 | 0 | 94.73% branch |
| Integration (HTTP routes) | 20 | 0 | 0 | 100% |
| Unit (repository) | 8 | 0 | 0 | 100% |
| Security | 0 | 0 | 0 | n/a |
| Performance | 0 | 0 | 0 | n/a |
| **Total (this bolt)** | **84** | **0** | **0** | **100% stmts / 96.22% branch** |
| Whole workspace (regression) | 1 630 | 0 | 0 | see below |

The workspace figure is 1 447 API tests across 94 files plus 183 shared tests across 10 files.
`src/web` holds no test files.

**Scope note.** The bolt adds no performance surface: the aggregate is a handful of integer
comparisons over at most a dozen components, and the service makes two calls to the outside
system. The security surface is the session guard, which is the shared `requireSession` middleware
already exercised by the other authenticated routes; the bolt's own tests assert that every route
refuses an unauthenticated request.

## Acceptance Criteria Validation

Each criterion was checked **against the implementation**, not merely against a test named after
it. The names of the tests below are the assertions that carry each criterion.

| Story | Criterion | Test that carries it | Status |
|-------|-----------|----------------------|--------|
| 001 | Signed in and eligible batch → a session exists for me and the batch status is requested as WEIGHING | `opens a session for the operator and the batch`; `asks the outside system to move the batch to WEIGHING` (service and route levels) | ✅ |
| 001 | A session already open for the batch → the existing session is returned, not a second one | `returns the session that is already open`; `creates no second session`; `asks for the status only once`; route: `returns the existing session for a second start, not a second one` | ✅ |
| 001 | Not signed in → refused | route: `answers 401 without a signed-in user` (on all three routes) | ✅ |
| 001 | *Edge:* a batch with a session owned by another operator → refused with the owner shown | `refuses a batch whose open session belongs to another operator, naming the owner`; route: `answers 409 with the owner for a batch another operator is weighing` | ✅ |
| 002 | Pending components → exactly one is ACTIVE | `makes the chosen component the only ACTIVE one`; route: `makes the component the only ACTIVE one` | ✅ |
| 002 | A WEIGHED component → nothing changes | `refuses a WEIGHED component, naming the state that forbids it`; `leaves the session exactly as it was when a WEIGHED component is selected` | ✅ |
| 002 | Switching components → the live measurement state resets for the new one | `is reset when the operator switches components`; `is reset even when nothing was being read` | ✅ |
| 002 | Components remain → the next one in recipe order is marked as suggested | `is the first pending component in recipe order`; `moves on to the next pending one when the first is active`; `is the next pending one when an earlier component was weighed`; route: `suggests the next pending component after the selection` | ✅ |
| 002 | *Edge:* selecting while a reading is running → the previous attempt is abandoned without a record | `is reset when the operator switches components` — the session's measurement is cleared and no weighing record is written by this bolt (the record belongs to bolt 026) | ✅ |

**All 9 criteria met. Zero open.**

## Unit Tests

84 tests across 4 new test files in `src/api/src/weighing-session/`:

| File | Tests | Covers |
|---|---|---|
| `weighing-session.test.ts` | 32 | The aggregate: building from a recipe, the invariants, the suggestion rule, the selection rule, the measurement ownership, the typed refusals |
| `weighing-session-service.test.ts` | 24 | The use cases: the order of operations, the reuse of an open session, the delegation to the queue and the adapter, the refusals |
| `weighing-session-routes.test.ts` | 20 | The three endpoints end to end: 200, 400, 401, 404 and 409 answers |
| `testing/in-memory-weighing-session-repository.test.ts` | 8 | The repository stand-in: the open session lookup, the copy-on-read isolation |
| **Total (this bolt's new tests)** | **84** | |

### Notable tests

- **The session is saved before the outside system is told.** The test asserts that the repository
  already holds the session when the status request is made, and that a failing status request
  still leaves the session in place. This is the decision recorded in the domain model: the
  operator's work is the station's own record and must not be stranded because the outside system
  is down.
- **A second start writes nothing.** The test asserts both that only one session exists and that
  the status was requested exactly once. The second start returns the open session as it is, so
  the components already weighed stay weighed.
- **Another operator's session is a refusal that names the owner.** The error carries the owner's
  `operatorId` and `operatorName`, and the route test asserts the name reaches the browser.
- **Selecting a WEIGHED component leaves the session byte-for-byte as it was.** The test compares
  the whole component list, the active id and the measurement before and after the refused
  selection, so "nothing changes" is asserted on the aggregate's own terms rather than on a
  summary field.
- **The suggestion is by recipe order, not by array order.** The test reverses the component array
  and asserts the suggestion is still the first pending component in recipe order. An
  implementation that took the first pending element off the array would fail it.
- **An unreadable recipe is an unknown batch, but the adapter's own refusal is passed on
  unchanged.** Two tests cover both halves: a plain `Error` becomes `BATCH_NOT_FOUND` (404), while
  the adapter's `AppError` keeps its own code and status.
- **A blank path segment is refused at the boundary.** Posting to `.../components/%20/select` is
  answered 400 without the service being asked about a component that was never named.

### Failures found and corrected during this stage

One test failed on the first run.

| Failing expectation | Reality | Resolution |
|---|---|---|
| A JSON body of `null` is answered 400 with `INVALID_SESSION_REQUEST` | `express.json()` rejects a bare `null` before the route runs, and the shared error handler turns that parser error into a 500 | The test now sends `[]` and `{ batchId: 1234 }`, which reach the route and exercise the boundary check the route actually owns |

The parser behaviour is **not** a defect in this bolt: it applies to every route in the app, and
the shared error handler is outside this bolt's scope. It is recorded under Recommendations below.

## Integration Tests

20 tests run against the Express app with SuperTest, covering all three endpoints:

| Endpoint | Answers covered |
|----------|-----------------|
| `POST /weighing-session/sessions` | 200 with the session, the components and the suggestion; the status request to WEIGHING; 400 for a body that names no batch; 400 for a body that is not an object; 401 without a sign-in |
| `GET /weighing-session/sessions/:sessionId` | 200 with the session; 404 for an unknown session; 404 for another operator's session; 401 without a sign-in |
| `POST /weighing-session/sessions/:sessionId/components/:chemicalId/select` | 200 with the new state; the next suggestion; 404 for a component outside the recipe; 404 for an unknown session; 400 for a blank component id; 401 without a sign-in |

One further test asserts that the route is **not** mounted when the service is not supplied to
`createApp`, so the module stays optional in the wiring.

## Security Tests

None separate. The bolt adds no identity, no token handling and no data at rest beyond the
session record itself; the session guard is the shared `requireSession` middleware. The
security-relevant behaviour is covered by the route tests that assert a 401 on every endpoint
without a sign-in, and by the ownership rule: another operator's session is answered 404, not 403,
so its existence is not disclosed to a stranger.

## Performance Tests

None required and none run. The aggregate is O(n) over the component list with n in single digits,
the service makes two calls to the outside system, and the repository holds one document per
session. No hot path, no memoisation, no measurable budget.

## Coverage Report

The module's own coverage, measured with `--coverage.include='src/weighing-session/**/*.ts'`:

| Module | % Stmts | % Branch | % Funcs | % Lines |
|---|---|---|---|---|
| `weighing-session.ts` | 100 | 100 | 100 | 100 |
| `weighing-session-service.ts` | 100 | 94.73 | 100 | 100 |
| `weighing-session-routes.ts` | 100 | 90 | 100 | 100 |
| **All of `src/weighing-session`** | **100** | **96.22** | **100** | **100** |

The two uncovered branches are defensive fallbacks, not reachable behaviour: `batchIdFrom`'s
`body !== null` guard (the body parser rejects a bare `null` before the route runs) and
`viewOf`'s `?? null` for an active id that is not in the component list (the aggregate guarantees
the two agree). The `src/weighing-session/prisma-*.ts` and `session-repository.ts` files are
excluded from the coverage table, following the house pattern for the type-only port and the
Prisma-backed adapter, which are exercised by the Docker-based tests.

### Quality gate results

| Check | Command | Result |
|---|---|---|
| Unit + regression tests | `pnpm vitest run --reporter=dot` (api) | ✅ 1 447 passed / 1 447, 94 files |
| Unit + regression tests | `pnpm vitest run --reporter=dot` (shared) | ✅ 183 passed / 183, 10 files |
| Coverage (this module) | `pnpm vitest run src/weighing-session/ --coverage` | ✅ 100% stmt, 96.22% branch — over the 90% target |
| Typecheck (shared + api + web) | `pnpm -r typecheck` | ✅ clean |
| Lint | `pnpm lint` | ✅ clean, no warnings |
| Format | `pnpm format:check` | ✅ all files match Prettier style |

## Issues Found

| Issue | Severity | Status |
|---|---|---|
| The API's shared error handler turns a body-parser failure (a malformed or bare `null` JSON body) into a 500 `INTERNAL_ERROR` instead of a 400 | Medium | **Open — outside this bolt.** It affects every route in the app, not just the weighing session, and the shared error handler belongs to a different unit. The bolt's own boundary check refuses a body that parses but names no batch. |
| Four type errors in the new test files (an unused import, an indexed access under `noUncheckedIndexedAccess`, and a harness option typed too narrowly) | Low | Fixed — the import was dropped, the array was reversed instead of indexed, and the option widened to `Error` |
| Non-null assertions in a test were rejected by `@typescript-eslint/no-non-null-assertion` | Low | Fixed — the assertion was rewritten with array operations that keep the types honest |
| The Prisma model `WeighingSession` was deliberately left out of `PROTECTED_MODELS` | Low | By design — the session is working state, and only a confirmed weighing record is immutable |

No high or critical severity issues remain open.

## Recommendations

1. **The shared error handler should recognise a body-parser failure as a 400.** A client that
   sends a malformed body gets a 500 today, which sends the wrong signal to the caller and to any
   alert that watches for 5xx. The fix belongs in `src/api/src/errors/error-handler.ts` and is a
   change to shared behaviour, so it belongs to a bolt that owns that file.
2. **Unit 009 should decide whether a resumed session re-requests the batch status.** This bolt
   returns the open session without asking the outside system again, on the reading that the
   status request is a one-off notification rather than a state to be re-asserted. The resume
   story (`013-resume-interrupted-session`) should confirm that reading.
3. **The weighing record should carry the tolerance that was in force when the session opened.**
   The session already snapshots the recipe's target and tolerance, so the record can be written
   from the session rather than from the live recipe — which is the point of the snapshot.

## Ready for Operations

- [x] All acceptance criteria met (9/9)
- [x] Code coverage over the 90% target — 100% statements, 96.22% branches on `src/weighing-session`
- [x] No critical/high severity issues open
- [x] Performance targets met — no measurable surface, no measurement needed
- [x] Security tests passing — the session guard is the shared middleware; every endpoint is asserted to refuse an unauthenticated request, and another operator's session is answered 404 rather than 403
