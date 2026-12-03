---
stage: implement
bolt: 007-dummy-services
created: 2026-12-01T16:45:00Z
---

## Implementation Walkthrough: dummy-services (bolt 007: skeleton and the Dummy OrgaTEX)

### Summary

There is now a separate training process, the dummy external services, with its own entry point and port (4100). It serves four seeded batches and their recipes like OrgaTEX would, accepts the actual consumption once (idempotently), moves a batch's status forward only, and can be reset to the seed. A lint rule keeps the API and the dummy code apart. The work was written test-first and the unit tests passed in the implementing agent's run. The type check, lint, format check and a real server start have not been run (Stage 3; the server start is the workbook's Step 18 and needs your approval at that time).

### Structure Overview

- `src/api/dummy-services/` is a folder inside the API workspace with its own `main.ts`, its own small Express app, its own configuration and its own error format. It reads no database.
- State lives in memory (`state.ts`) and returns to the seed on `POST /admin/reset` or on restart. Clocks are injectable so records are testable.
- OrgaTEX behaviour sits under `orgatex/`: seed data, a batch store (statuses and forward-only moves), a consumption store (idempotency) and a request validator, wired together by the routes.
- The boundary is enforced by ESLint: files in `src/api/src` may not import anything from `dummy-services`, and files in `dummy-services` may not import from the API's `src` except logging, errors and config.

### Completed Work

- [x] `dummy-services/main.ts` - starts the server on the dummy port with a clean shutdown
- [x] `dummy-services/app.ts` and its test - request logging with a request id, `GET /health`, `POST /admin/reset`, `/api` mounted
- [x] `dummy-services/state.ts` and its test - in-memory state with a deterministic reset
- [x] `dummy-services/config.ts` and its test - `DUMMY_SERVICES_PORT` (default 4100), no database setting needed
- [x] `dummy-services/dummy-error.ts` - the dummy's own error body (`httpStatus`, `errorCode`, `errorMessage`), the not-found and error handlers
- [x] `dummy-services/orgatex/seed-data.ts` and its test - B-24187 (5 components), B-24188 (5), B-24190 (7), B-24191 (4)
- [x] `dummy-services/orgatex/batch-store.ts`, `consumption-store.ts`, `consumption-request.ts` and their tests
- [x] `dummy-services/orgatex/orgatex-routes.ts` and its test - the batch, recipe, consumption and status endpoints
- [x] `eslint.config.mjs` - the two import-boundary rules (not yet run against a probe)
- [x] `src/api/package.json` (scripts `dummy:start`, `dummy:dev`), `src/api/tsconfig.json` (dummy folder included in the type check), `src/api/vitest.config.ts` (dummy tests and coverage included)
- [x] `.env.example`, `src/api/src/config/config.ts` and `config.test.ts` - the port variable was renamed to `DUMMY_SERVICES_PORT`

### Key Decisions

- **Quantities are decimal text plus a unit**, for example `{ "value": "94.0", "unit": "g" }`, never a number: dyes in grams and auxiliaries in kilograms, as the mockup shows. The OrgaTEX adapter (bolt 011) does the exact conversion.
- **Idempotency.** The first post with a key returns 201; the same key again returns 200 with the stored record. Both carry an `Idempotent-Replayed` header. A different key for a batch that already has a record is 409 `CONSUMPTION_ALREADY_RECORDED`; a missing key is 400 `IDEMPOTENCY_KEY_REQUIRED`. The check order is unknown batch (404), then key (400), then body (400).
- **The consumption body must list every recipe component exactly once**, otherwise 400 `INVALID_CONSUMPTION`.
- **Status moves forward only** (`RELEASED`, `WEIGHING`, `WEIGHED`). Any move from `QUEUED` or any backward or skipping move is 409 `INVALID_STATUS_TRANSITION`; repeating the current status is a harmless 200.
- **Boundary rules use regular expressions** with a negative look-ahead, chosen over gitignore-style negation because that could not be checked without running lint.
- **No helmet.** An Aikido finding (Express without helmet) was left, because this is a local training stand-in and helmet would be a new dependency.

### Deviations from Plan

- **Port variable renamed.** The repository already had `DUMMY_PORT`; the plan said `DUMMY_SERVICES_PORT`. It was renamed everywhere, including the config test. The local, untracked `.env` still says `DUMMY_PORT=4100`; the default is 4100 either way, but the file should be updated.
- **Extra files:** `config.ts`, `dummy-error.ts`, `batch-store.ts`, `consumption-request.ts` and `seed-data.test.ts`.
- **Extra edits:** `src/api/tsconfig.json`, `src/api/src/config/config.ts` (two helpers exported for reuse) and `config.test.ts`.
- **Supertest was already installed**, so it is used for the route tests.
- The Compose service remains deferred, as the plan's Decision 1 proposed.
- `GET /api/batches/:id/consumption` answers 404 `CONSUMPTION_NOT_FOUND` for a known batch with no record yet.

### Dependencies Added

- None.

### Developer Notes

- Reported by the implementing agent: the whole API project ran 20 files and 208 tests, all passing; the new dummy files are at 100% coverage except `dummy-error.ts` (about 90%, one branch) and `main.ts`. I did not re-run them. Figures will be confirmed in Stage 3.
- `main.ts` is meant to be excluded from coverage. The agent saw it listed at 0% in one run, so the exclude path needs a check.
- Not run: type check, ESLint (including a probe that the boundary rules actually block an import), Prettier (formatted by hand), and starting the server.
- The workbook's curl calls (Step 18) will run in Stage 3 once you approve starting the server; no database or Docker is needed.
