---
stage: test
bolt: 034-project-foundation
created: 2026-12-01T14:42:00Z
---

## Test Report: project-foundation

### Summary

- **Unit tests**: 59/59 passed (7 files, projects `shared` and `api`)
- **Database tests (Docker)**: 4/4 passed (1 file, project `db`)
- **Coverage (unit tests)**: 100% statements (83/83), 100% branches (54/54), 100% functions (20/20), 100% lines (82/82)
- **Static checks**: type check clean in `shared`, `api` and `web`; ESLint no findings; Prettier clean

### Test Files

- [x] `src/shared/src/errors/app-error.test.ts` - the application error: code, status, details, response shape, copies, cause, type guard
- [x] `src/api/src/config/config.test.ts` - environment validation: defaults, overrides, missing and invalid values, all problems at once, no value echoed
- [x] `src/api/src/logging/logger.test.ts` - JSON lines, level filtering, redaction of PINs, passwords, tokens and authorization data
- [x] `src/api/src/errors/error-handler.test.ts` - application errors, generic 500, stack only when allowed, warn versus error logging, not-found, headers already sent
- [x] `src/api/src/persistence/health.test.ts` - database ok, failure, non-Error failure and timeout
- [x] `src/api/src/persistence/protected-records.test.ts` - every blocked operation refused, reads and creates allowed, other models unaffected, extension forwards or refuses
- [x] `src/api/src/app.test.ts` - `GET /health` 200 and 503, standard not-found error, request id, request logging without secrets
- [x] `tests/database/replica-set.integration.test.ts` - against the real MongoDB replica set: health, committed transaction, rolled-back transaction, protected record refuses update and delete

### How the tests were driven

- **Test-first.** The tests were written and committed before any implementation (`aee1756`). The first run failed for the right reasons: all 7 files could not run because the modules did not exist yet. After the implementation (`1ef6b90`) the same tests passed.
- **Database checks.** Docker Compose started MongoDB 7 as the replica set `rs0`; its single member reached state PRIMARY. The schema was applied with `db push`, then the database project was run.
- **The tests were checked against the data.** After the run, the database held 2 probe documents (the committed transaction wrote 2; the rolled-back one wrote none) and 0 protected documents (the test removed its own).
- **Lint rules were proven, not only configured.** A temporary file using `any` and `console.log` was rejected by ESLint on both rules, then deleted.

### Acceptance Criteria Validation

- ✅ **The workspace lists `shared`, `api` and `web`**: confirmed by the workspace dependency listing (three packages plus the root).
- ✅ **`strict` is on, `any` is rejected, lint, format and test commands are defined**: strict in the base configuration; ESLint rejected `any` and `console` on a probe file; `lint`, `format:check`, `typecheck`, `test`, `test:coverage` and `test:db` scripts exist.
- ✅ **No secret is committed; `.env` is ignored; only `.env.example` exists**: `.env` is git-ignored (confirmed), the pre-commit secret scan passed on every commit.
- ✅ **`docker compose up` starts MongoDB as a replica set that reports healthy**: container healthy, replica set `rs0` PRIMARY with `ok=1`.
- ✅ **A multi-document transaction is accepted by the database**: database test passed and 2 documents were found afterwards.
- ✅ **The health check reports ok when the database is up and unavailable when it is not**: ok against the real database (database test); unavailable on failure and on timeout (unit tests). Stopping the real database to see the failure end to end was not done.
- ✅ **A protected record cannot be updated or deleted through the Prisma extension**: refused with the typed immutable-record error against the real database, and the stored value stayed unchanged.
- ✅ **A domain error returns the standard body with its status; an unknown error returns a generic 500 and no stack in production**: error handler unit tests.
- ✅ **Each request is logged with method, path, status, duration and request id; secrets are redacted**: app and logger unit tests.
- ✅ **Unit tests pass with 100% coverage on `src/shared`**: 100% on every measured file.

### Issues Found

- **Prisma 7 does not support MongoDB.** Found during Stage 2 preparation; resolved by decision DS-1 (Prisma 6.19.3). Not a defect in the delivered code.
- **TypeScript 7 incompatible with `typescript-eslint`.** Resolved by pinning TypeScript 6.0.3.
- **The database test could not import `dotenv`** (found by the type check); fixed with Node's built-in env loader.
- **pnpm 12 ignored the first install-script allow-list**; fixed with `pnpm approve-builds` for four named packages.

### Notes

- Not covered by any test: `main.ts` (process wiring and signal handling), `prisma-client.ts` for unit coverage (exercised by the database tests), the `web` placeholder app, and starting the API against the database end to end. These are covered later by bolts that build on them and by the end-to-end suite.
- MongoDB is left running in Docker (`weighingms-mongo`) and the volume `weighingms-mongo-data` keeps its data. `docker compose down` stops it without deleting the volume.
- Known limitations carried from the walkthrough: the guard does not cover raw database commands, and the logger does not scrub free-text error messages.
