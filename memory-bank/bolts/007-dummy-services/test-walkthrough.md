---
stage: test
bolt: 007-dummy-services
created: 2026-12-03T18:30:00Z
---

## Test Walkthrough: dummy-services (bolt 007: skeleton and the Dummy OrgaTEX)

### Summary

Every acceptance criterion from the plan was checked against the code and against a real server,
not against the names of the tests. The unit suite is 312 tests over 26 files, all passing; the
dummy-services module covers 96% of statements, 95.45% of branches and 100% of functions, against
a target of 90%. The type check, the lint and the format check are clean. The dummy server was
started and the workbook's Step 18 calls were run against it over HTTP.

Two things were found and fixed. The first is a defect in a bolt 003 test that surfaced here, not a
defect in this bolt's code: the auth log assertion matched the PIN `4821` anywhere in the raw log
text, and `pino-http` generates a random UUID request id, so a request id containing the digits
`4821` made the test fail about once in twenty runs. The PIN was never actually logged. The
assertion now parses each log line as JSON and drops the request id before checking, which keeps
the intent and removes the coincidence. The first form of that fix used a destructuring
rest pattern, which the repository's `no-unused-vars` rule rejects, so it was rewritten to delete
the two `id` keys instead.

The second is a formatting defect: three files needed reformatting, which `pnpm format:check`
caught. No behaviour changed.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 26 files, 312 tests, all passing |
| Unit tests, repeated | `pnpm test` x 20 | 20 consecutive clean runs after the log-assertion fix |
| Coverage | `pnpm test:coverage` | all files 99.11% statements / 98.08% branches / 100% functions |
| Type check | `pnpm typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean after reformatting three files |
| Server start and Step 18 calls | `node --import tsx dummy-services/main.ts`, then `curl` | all calls answered as the plan says |
| Import-boundary probes | `pnpm exec eslint <probe file>` x 3 | blocked, blocked, allowed — as designed |

The type check failed at first with `Cannot find module '../../generated/prisma/client'`. That is
the generated Prisma client, which is gitignored and so absent from a fresh worktree; running
`pnpm exec prisma generate` in `src/api` fixed it. No source change was involved.

### Coverage of the new modules

| Module | Statements | Branches | Functions |
|---|---|---|---|
| `app.ts` | 100% | 100% | 100% |
| `config.ts` | 100% | 100% | 100% |
| `state.ts` | 100% | 100% | 100% |
| `dummy-error.ts` | 90% | 91.66% | 100% |
| `orgatex/orgatex-routes.ts` | 100% | 100% | 100% |
| `orgatex/seed-data.ts` | 100% | 100% | 100% |
| `orgatex/batch-store.ts` | 100% | 100% | 100% |
| `orgatex/consumption-store.ts` | 100% | 100% | 100% |
| `orgatex/consumption-request.ts` | 100% | 100% | 100% |
| **The dummy-services module as a whole** | **96%** | **95.45%** | **100%** |

The one gap is `dummy-error.ts` lines 73-74: the `res.headersSent` guard, which hands the error
to Express's default handler instead of writing a body when the response has already started.
That is a defensive branch for a case the dummy cannot produce on its own — every route in it
throws before it writes, so the response is never half-sent. It is left uncovered and is above
the plan's 90% target.

`main.ts` is excluded from coverage: it is the process entry point, and starting the server is
covered by the Step 18 calls instead.

### Acceptance Criteria, One by One

**1. The dummy services start as their own process on port 4100 and answer `GET /health`.**

Met. The server was started on port 4100 and answered `{"status":"ok","service":"dummy-services"}`
with HTTP 200. It is a separate process from the API, with its own entry point
(`dummy-services/main.ts`), its own port setting and no database. Covered by the app test "GET
/health answers 200 and ok" and by the live server above.

**2. `POST /admin/reset` returns all state to the seed.**

Met. The live server was moved to `WEIGHED` with a consumption record stored, then
`POST /admin/reset` answered `{"status":"reset"}` with HTTP 200. Afterwards `GET
/api/batches/B-24187` showed `RELEASED` again and `GET /api/batches/B-24187/consumption`
answered 404 `CONSUMPTION_NOT_FOUND`. Covered by the app test "POST /admin/reset returns all state
to the seed", the state test of the same name and the batch-store test "returns every batch to the
seed on reset".

**3. `GET /api/batches` returns B-24187, B-24188, B-24190 and B-24191 with order, machine,
fabric, shade, component count and status; at least two are `RELEASED` and at least one is
`QUEUED`.**

Met. The live call returned all four:

| Batch | Order | Machine | Fabric | Weight | Shade | Components | Status |
|---|---|---|---|---|---|---|---|
| B-24187 | SO-9931 | JET-04 | 100% CTN knit | 480 kg | Teal 4C | 5 | RELEASED |
| B-24188 | SO-9931 | JET-07 | 100% CTN knit | 520 kg | Teal 4C | 5 | QUEUED |
| B-24190 | SO-9944 | JET-02 | CVC fleece | 310 kg | Navy 12 | 7 | RELEASED |
| B-24191 | SO-9947 | WINCH-01 | Viscose jersey | 190 kg | Rose 08 | 4 | QUEUED |

Two are `RELEASED` and two are `QUEUED`. Covered by the route test "lists the four seeded batches
with their summary fields" and the seed test "gives each batch its order, machine, fabric, shade
and status".

**4. B-24187's recipe has five components with name, code, target and tolerance, and the unit
mix of the mockup.**

Met. The live call returned the five components with position, code, name, kind, target,
tolerance and lot number. The dyes carry grams and the auxiliaries carry kilograms, and every
quantity is exact decimal text rather than a number, as the mockup shows:

| Position | Code | Name | Target | Tolerance |
|---|---|---|---|---|
| 1 | DYE-1180 | Remazol Brill. Blue RSPL | 1240.0 g | 6.0 g |
| 2 | DYE-2204 | Remazol Red RB | 386.0 g | 2.0 g |
| 3 | DYE-4471 | Remazol Yellow RGB | 94.0 g | 0.5 g |
| 4 | AUX-0101 | Sodium Sulphate | 24.000 kg | 0.120 kg |
| 5 | AUX-0107 | Soda Ash | 9.600 kg | 0.048 kg |

Covered by the route test "returns the five components of B-24187 with target and tolerance", the
seed test "gives B-24187 the five components of the mockup" and the seed test "serves dyes in
grams and auxiliaries in kilograms as exact decimal text".

**5. An unknown batch is a 404 in the dummy's own error format.**

Met. The live call for `B-99999` answered HTTP 404 with the dummy's body
`{"httpStatus":404,"errorCode":"BATCH_NOT_FOUND","errorMessage":"Batch B-99999 does not exist"}`
— deliberately not the WeighingMS API error shape, so the adapter has real translation to do. An
unknown route answers 404 `ROUTE_NOT_FOUND` the same way. Covered by the route test "answers an
unknown batch with 404 in the dummy's own error format", the app test "answers an unknown route
with 404 in the dummy's own error format" and the four unknown-batch tests across the routes.

**6. The same consumption posted twice with one key stores one record; a different key for the
same batch is 409; no key is 400.**

Met, checked live in order:

| Call | Result |
|---|---|
| POST with `Idempotency-Key: k-1` | 201, record `CONS-0001` |
| POST with `Idempotency-Key: k-1` again | 200, `Idempotent-Replayed: true`, same record |
| POST with `Idempotency-Key: k-2` | 409 `CONSUMPTION_ALREADY_RECORDED` |
| POST with no key | 400 `IDEMPOTENCY_KEY_REQUIRED` |
| POST with a blank key | 400 `IDEMPOTENCY_KEY_REQUIRED` |
| GET the stored record | 200, the same `CONS-0001` |

The check order is unknown batch (404), then key (400), then body (400). A body missing recipe
components is refused with 400 `INVALID_CONSUMPTION` and names what is missing; the live call for
B-24190 with one component answered "Components missing: DYE-3310, DYE-2204, AUX-0101, AUX-0107,
AUX-0215, AUX-0302". Covered by the route tests "stores one record with five components and can
read it back", "returns the stored record again for the same key without a second record",
"refuses a different key for a batch that already has consumption with 409", "refuses a post
without an Idempotency-Key with 400" and "refuses an incomplete body with 400 and stores
nothing", and by the consumption-store tests for the same three outcomes.

**7. Status moves only `RELEASED`, `WEIGHING`, `WEIGHED`; a `QUEUED` batch is refused.**

Met, checked live:

| Call | Result |
|---|---|
| PATCH B-24187 to `WEIGHING` | 200, previous `RELEASED` |
| PATCH B-24187 to `WEIGHED` | 200, previous `WEIGHING` |
| PATCH B-24187 back to `WEIGHING` | 409 `INVALID_STATUS_TRANSITION` |
| PATCH B-24188 (QUEUED) to `WEIGHING` | 409 `INVALID_STATUS_TRANSITION` |
| PATCH to `CANCELLED` | 400 `INVALID_STATUS` |

Repeating the current status is a harmless 200 with no change. Covered by the route test "moves
RELEASED to WEIGHING and then WEIGHED", "answers a repeated status with 200 and no change",
"refuses to move a QUEUED batch with 409", "refuses to skip WEIGHING with 409", and by the
batch-store tests for each move.

**8. The lint rule blocks an API file importing dummy code (shown by a probe) and a dummy file
importing API business logic.**

Met. Three probes were run with `pnpm exec eslint` against throwaway files, each deleted
afterwards:

| Probe | Result |
|---|---|
| `src/api/src/probe-api.ts` importing `../dummy-services/orgatex/orgatex-routes` | error — "The API must not import the dummy services; call them over HTTP through an adapter" |
| `src/api/dummy-services/probe-business.ts` importing `../src/configuration/configuration-service` | error — "The dummy services must not import API business logic; only logging, errors, config and @weighingms/shared" |
| `src/api/dummy-services/probe-allowed.ts` importing `src/logging/logger`, `src/errors/app-error`, `src/config/config` | no error |

The third probe matters as much as the first two: the rule must not be so broad that the dummy
cannot use the helpers it is allowed to use. `git status` after the probes shows no leftover
probe files.

**9. Unit tests at least 90% for the new modules; type check, lint and format clean.**

Met. The dummy-services module is at 96% statements, 95.45% branches and 100% functions, against
a 90% target. The type check, the lint and the format check are all clean.

### Notes

- **The plan's Checkpoint 5 rule was followed.** The unit tests were written with the
  implementation and run only after the plan was approved; the server start for Step 18 was
  requested separately and run after the plan approval as well. No package was installed, no
  container was built and no database was touched by this bolt.
- **The Compose service is still deferred**, as the plan's Decision 1 proposed. The dummy runs as
  a separate process with `pnpm dummy:start` / `pnpm dummy:dev`; the Compose service arrives when
  the API itself is containerised.
- **The port variable was renamed** from the plan's `DUMMY_SERVICES_PORT` to the repository's
  existing `DUMMY_PORT`, because the repository already had a `DUMMY_PORT` and the plan's name was
  wrong. The default is 4100 either way.
- **The `Idempotent-Replayed` header** was not in the plan. It was added so a caller can tell a
  first post from a replay without comparing bodies. Both paths carry it; the header is `true`
  on the replay and `false` on the first post.
- **Two error codes beyond the plan**: `INVALID_JSON` (400, for a malformed body) and
  `INVALID_STATUS` (400, for a status value that is not `WEIGHING` or `WEIGHED`). The plan named
  only the not-found and idempotency codes.
- **The status update and the consumption read-back are proposed contracts** (UQ-9), as the plan
  said. They exist so the write-back can be demonstrated; the OrgaTEX adapter in bolt 011 will
  treat them as provisional.
- **The consumption body must list every recipe component exactly once**, in any order. A
  component sent twice is rejected, as is one that is not in the recipe.
- **The seed returns fresh data on every call**, so a caller that mutates the batches it received
  cannot corrupt the next caller. Covered by the seed test "returns fresh data on every call so a
  change does not leak".
- **A bolt 003 test was fixed here.** `src/api/src/auth/auth-routes.test.ts` asserted that the
  raw log text does not contain the PIN `4821`. `pino-http` writes a random UUID as the request
  id, and a UUID that happens to contain `4821` made the assertion fail about once in twenty
  runs. The assertion now parses each log line as JSON and deletes the two `id` keys before
  checking, so the PIN and the token are still checked in the message, the request body and the
  error, but a coincidental UUID no longer trips it. The suite was run twenty times afterwards
  with no failure. The same defect is present on every branch that carries this test file, so the
  fix should be merged forward rather than left on this branch.
- The changes to `eslint.config.mjs`, `src/api/package.json`, `src/api/tsconfig.json`,
  `src/api/vitest.config.ts`, `src/api/src/config/config.ts` and `config.test.ts` overlap with
  bolts 004, 005 and 006; they are resolved at merge time.
