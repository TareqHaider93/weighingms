---
stage: implement
bolt: 004-operator-and-audit
created: 2026-12-01T16:30:00Z
---

## Implementation Walkthrough: operator-and-audit (bolt 004: supervisor authorisation and the audit trail)

### Summary

Two building blocks now exist for the weighing session. A supervisor can be checked with their own badge and PIN at the moment of an action, and the check returns nothing that can be reused. Privileged and exceptional actions can be written to an append-only audit trail, which supervisors can query by type and date. The work was written test-first and the unit suite passed in the implementing agent's run. The type check, lint, format check, Prisma and database checks have not been run (Stage 3, each needs your approval).

### Structure Overview

- `auth/supervisor-authorization` is a service, not a route: unit 009's override flow will call it. It depends on the operator repository, the PIN hasher and a clock.
- A new `audit` folder holds the event shape, a repository interface with **append and query only**, a service that records and queries events, the supervisor-only route, and the Prisma and in-memory repositories.
- Immutability has two layers: the repository interface has no update or delete, and `AuditEvent` is registered as a protected model, so the guarded Prisma client refuses update, upsert and delete.
- The application factory takes an optional audit service; `/audit` is mounted only when both auth and audit are given, so the route can always require a supervisor.

### Completed Work

- [x] `src/api/src/auth/supervisor-authorization.ts` and its test (11 tests) - `authorizeSupervisor(badgeId, pin)` returns the supervisor's id, name and time, or one identical refusal
- [x] `src/api/src/audit/audit-event.ts`, `audit-repository.ts` - event types (`OVERRIDE`, `ABANDON`, `REPRINT`, `CALIBRATION_BLOCK`), the event shape and the repository interface
- [x] `src/api/src/audit/audit-service.ts` and its test (48 tests) - `record` (id and time from the injected clock, detail rules) and `query` (type, date range, limit, newest first)
- [x] `src/api/src/audit/audit-routes.ts` and its test (about 20 tests) - `GET /audit`, supervisor only, strict query validation
- [x] `src/api/src/audit/prisma-audit-repository.ts`, `testing/in-memory-audit-repository.ts` - the MongoDB and test versions
- [x] `src/api/prisma/schema.prisma` - `AuditEventType` enum and the `AuditEvent` model, indexed on type with time and on time
- [x] `src/api/src/persistence/prisma-client.ts` - `AuditEvent` added to the protected models
- [x] `src/api/src/app.ts`, `main.ts` - optional audit wiring and service creation
- [x] `src/api/vitest.config.ts` - coverage exclusions for the interface and Prisma files (mirrors the auth module; not in the plan's file list)
- [x] `tests/database/audit.integration.test.ts` - Docker-backed test, written, not run

### Key Decisions

- **One identical refusal, status 403.** An unknown badge, a wrong PIN, an operator and an inactive supervisor all get `SUPERVISOR_AUTHORIZATION_REFUSED`. The hash comparison also runs for an unknown badge. 403 rather than 401 so a screen does not read it as an expired session. A refused attempt is logged with the badge and a reason, never the PIN.
- **A failed write fails the action.** `record` throws `AUDIT_WRITE_FAILED` (503), so a caller that awaits it can refuse the action rather than leave it unaudited.
- **Detail rules beyond the plan.** Detail is capped at 8 KB measured in bytes and stored as a JSON copy. Any key ending in pin, pinhash, token, password or authorization (nested, any case) is refused, which enforces "no PIN or token in events".
- **Query limits.** Default 100, maximum 500. `from` is inclusive, `to` is exclusive, and a range that ends before it starts is refused. A repeated query parameter is a 400.
- **Not wired in `main.ts`.** The supervisor authorizer is created by unit 009 when it first has a consumer; an unused constant would fail lint.

### Deviations from Plan

- Extra error codes `AUDIT_EVENT_INVALID` (400) and `AUDIT_QUERY_INVALID` (400).
- `src/api/vitest.config.ts` was edited for coverage exclusions.
- Working-copy line endings of ten files were converted from CRLF to LF by me after the agent finished (git already stores LF).

### Dependencies Added

- None.

### Developer Notes

- Reported by the implementing agent: the whole API project ran 15 files and 191 tests, all passing, with coverage thresholds met (99.35% statements and 97.98% branches overall). I did not re-run them. Figures will be confirmed in Stage 3.
- Not run: type check, ESLint, Prettier (formatted by hand), `prisma:generate`, `db:push` and `pnpm test:db`.
- The type check cannot pass until `prisma:generate` runs: `prisma-audit-repository.ts` and the integration test use `auditEvent`, and the repository casts the stored detail with `as AuditDetail`.
- On equal timestamps the database query breaks ties by id, which is a random id, so the order of same-instant events is not meaningful. The in-memory repository uses insertion order.
- Merge: the changes to `schema.prisma`, `app.ts`, `main.ts` and `vitest.config.ts` are additive and overlap with bolts 005 and 006.
