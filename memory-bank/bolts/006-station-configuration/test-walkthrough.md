---
stage: test
bolt: 006-station-configuration
created: 2026-12-03T23:35:00Z
---

## Test Walkthrough: station-configuration (bolt 006: container master and lookup)

### Summary

Every acceptance criterion from the plan was checked against the code, not against the names of the
tests. The unit suite is 246 tests over 21 files, all passing; the database suite is 12 tests over
3 files, all passing against the running MongoDB. The containers module covers 100% of statements,
100% of branches and 100% of functions — the plan asked for 90%. The type check, the lint and the
format check are clean. Nothing was found to fix.

This bolt had no coverage gaps to close, unlike bolt 005, so no test was added and no source file
was changed in this stage. The only change is this report and the status cascade.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 21 files, 246 tests, all passing |
| Coverage | `pnpm test:coverage` | all files 99.4% statements / 98.04% branches / 100% functions |
| Database tests | `pnpm test:db` | 3 files, 12 tests, all passing (MongoDB was already up) |
| Type check | `pnpm typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean — no file needed reformatting |
| Prisma | `prisma generate`, `prisma db push` | both succeeded against the running database |

The type check failed at first with `Cannot find module '../../generated/prisma/client'`. That is
the generated Prisma client, which is gitignored and so absent from a fresh worktree; running
`prisma generate` in `src/api` fixed it. No source change was involved.

### Coverage of the new modules

| Module | Statements | Branches | Functions |
|---|---|---|---|
| `container-service.ts` | 100% | 100% | 100% |
| `container-routes.ts` | 100% | 100% | 100% |
| `seed-containers.ts` | 100% | 100% | 100% |
| `testing/in-memory-container-repository.ts` | 100% | 100% | 100% |
| **The containers module as a whole** | **100%** | **100%** | **100%** |

The `prisma-container-repository.ts`, the interface file and the seed CLI are excluded from
coverage in `src/api/vitest.config.ts` and exercised by the database suite instead, the same way
the auth module does it.

### Acceptance Criteria, One by One

**1. Looking up a seeded id or tag returns the container and its tare in milligrams (214,000 for
C-12; 1,850,000 for D-03).**

Met. `seed-containers.ts` holds the six training containers: C-09, C-11 and C-12 as buckets of
214 000 mg, D-03 and D-05 as drums of 1 850 000 mg, and C-13 as a bucket of the same tare that is
marked out of service. The service looks the id up and the tag up in parallel and prefers the id.
The service test "finds a container by its id and returns the tare in milligrams" and "finds a
container by the tag a scanner delivers" cover both routes to the same container, and the
integration test "reads the seeded containers back with the right tare in milligrams" checks the
same two values against MongoDB.

**2. An unknown id or tag is refused with `CONTAINER_NOT_FOUND`.**

Met. The service throws `CONTAINER_NOT_FOUND` with status 404 and the offending text in the
details. Covered by the service test "refuses an unknown id or tag with CONTAINER_NOT_FOUND", the
route test "answers 404 CONTAINER_NOT_FOUND for an unknown container" and the integration test of
the same name.

**3. A container marked out of service is refused with `CONTAINER_OUT_OF_SERVICE`.**

Met. The service throws `CONTAINER_OUT_OF_SERVICE` with status 409 and the container id in the
details. Out of service is data: there is no API to change it, which the plan decided. Covered by
the service test "refuses a container that is out of service with CONTAINER_OUT_OF_SERVICE" (which
checks both the id and the tag are refused), the route test "answers 409 CONTAINER_OUT_OF_SERVICE
for C-13" and the integration test of the same name.

**4. A stored tare that is not a valid quantity is refused rather than used.**

Met. The tare goes through the shared kernel's `quantityFromMilligrams`, so a value that is not a
whole number of milligrams is rejected. The service catches that and rethrows
`CONTAINER_TARE_INVALID` with status 500, because bad stored data is a server fault rather than bad
input. Covered by a table-driven test over five bad values — a fraction of a milligram, a negative
number, `NaN`, infinity and a value beyond the safe integer range.

**5. The route needs a signed-in user (401 otherwise).**

Met. The route is `requireSession(auth)`. Covered by the route tests "answers 401 without a
signed-in user" and "answers 401 for a token that was never issued". The route is mounted only when
both the auth service and the container service are given, so it can always require a session;
that is covered by "does not expose the container route without the container service" and "does
not expose the container route without a way to sign in".

**6. The seed creates six containers and can be run twice without duplicates.**

Met. `TRAINING_CONTAINERS` holds exactly six entries. The seed skips any container whose id already
exists, so a second run creates nothing and never overwrites an edited container. Covered by the
seed unit test and by the integration test "does not duplicate containers when seeded again", which
asserts `created: 0` and `skipped: 6` on the second run.

**7. Unit tests at least 90% for the new modules; type check, lint and format clean.**

Met. The containers module is at 100% statements, 100% branches and 100% functions. Type check, lint
and format check are all clean, with no file needing reformatting.

### Notes

- **Lookup prefers the id, and refuses to guess.** When the id and the tag point at two different
  containers the request is refused with `CONTAINER_AMBIGUOUS` (500) rather than picking one.
  Covered by the service test of that name. When the id and the tag are the same text for the same
  container the lookup succeeds, covered by "accepts a container whose id and tag are the same text".
- **A tare of zero is accepted.** A container that weighs nothing empty is legitimate. Covered by
  "accepts a tare of zero".
- **Two error codes beyond the plan.** `CONTAINER_TARE_INVALID` and `CONTAINER_AMBIGUOUS`, both
  500. The plan named only `CONTAINER_NOT_FOUND` (404) and `CONTAINER_OUT_OF_SERVICE` (409).
- **The route rejects an id or tag longer than 128 characters** with 400 `VALIDATION_ERROR`. The
  plan's route description did not mention this limit.
- **The integration test does not clear the collections.** Containers are ordinary seed data, so
  the test seeds them and leaves them in place. This is different from bolt 005's configuration
  test, which clears its collections because the configuration is a single set of records.
- **Tare is stored as a 32-bit integer**, so about 2 147 kg at most — far above any container.
- The changes to `schema.prisma`, `app.ts`, `main.ts`, `package.json` and `vitest.config.ts` are
  additive and overlap with bolts 004 and 005; they are resolved at merge time.
