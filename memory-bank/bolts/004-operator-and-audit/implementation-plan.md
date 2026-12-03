---
stage: plan
bolt: 004-operator-and-audit
created: 2026-12-01T15:27:00Z
---

## Implementation Plan: operator-and-audit (bolt 004: supervisor authorisation and the audit trail)

### Objective
Give the weighing session two building blocks: a way to check that a **supervisor** has just authorised an action with their own PIN, and an **immutable audit trail** of privileged and exceptional actions. Together with bolt 003 (sign-in and sessions) this completes unit 002.

### Stories in Scope
- **003-supervisor-authorization** (Must), FR-42 (and FR-26 support): a valid supervisor PIN authorises one action; an operator's PIN is refused; the next action needs the PIN again.
- **004-audit-event-trail** (Must), FR-43, NFR-10: each override, quit, reprint or calibration block leaves one immutable event with type, actor, detail and time; events can't be changed or deleted; they can be queried by type and date.

### Deliverables

**`src/api/prisma/schema.prisma`** (modified): a new `AuditEvent` model (event id, type, actor, optional session, detail, time).

**`src/api/src/auth/`** (additions)
- `supervisor-authorization.ts` + `.test.ts`: `authorizeSupervisor` takes the supervisor's badge and PIN and returns who authorised and when, or refuses
- `auth-routes.ts` (modified): none; this is a service for other units (the override flow), not a public endpoint

**`src/api/src/audit/`** (new)
- `audit-event.ts`: event types (`OVERRIDE`, `ABANDON`, `REPRINT`, `CALIBRATION_BLOCK`) and the event shape
- `audit-repository.ts`: append and query interface (there is no update or delete method)
- `audit-service.ts` + `.test.ts`: `record` (assigns id and time from the injected clock) and `query` (by type, date range, limit; newest first)
- `audit-routes.ts` + `.test.ts`: `GET /audit`, supervisor-only
- `prisma-audit-repository.ts`: MongoDB version
- `testing/in-memory-audit-repository.ts`: test support

**`src/api/src/persistence/prisma-client.ts`** (modified): `AuditEvent` added to the protected models, so the existing guard refuses any update or delete in the database layer too.

**`src/api/src/app.ts`, `main.ts`** (modified): mount `/audit` and create the services.

**`tests/database/audit.integration.test.ts`** (new, Docker): events are stored, queryable and cannot be updated or deleted through the guarded client.

No new dependencies.

### Requirements and Stories Implemented
FR-42, FR-43, NFR-10; supports FR-26 (override). Unit 002 stories 003 and 004. After this bolt unit 002 is complete.

### APIs Involved
- **WeighingMS API (new):** `GET /audit?type=&from=&to=&limit=` (supervisor-only). The supervisor authorisation is an internal service call, used by unit 009's override.
- **Dummy APIs:** none.
- External: MongoDB via Prisma.

### Dependencies
- Bolt 003 (sessions, roles, PIN hashing): merged.
- Nothing new to install; each new worktree needs the usual frozen install.

### Technical Approach
- **Test-first** with in-memory repositories and a test clock, as in bolt 003.
- **A supervisor authorisation is a PIN check, not a session.** Each call needs the badge and PIN again, and returns nothing reusable, so "fresh PIN for every action" holds by construction. Failure is the same refusal whether the badge is unknown, the PIN is wrong, or the person is not a supervisor, with the same hash comparison for an unknown badge (no account enumeration).
- **Immutable by two layers:** the repository interface has no update or delete, and the Prisma guard from the foundation bolt refuses them on the `AuditEvent` model.
- **No unaudited action.** `record` throws when the event cannot be written (HTTP 503). Callers must await it before completing the action, so an action never happens without its event.
- **Event detail** is a small JSON object (at most 8 KB), checked on write. It must never contain a PIN or token.
- **Parallel work:** bolts 005 and 006 also add Prisma models and app wiring. The conflicts are mechanical (adjacent additions) and are resolved when merging, one bolt at a time.

### Decisions Requested at This Checkpoint
1. **Authorisation input.** The supervisor identifies themselves with badge and PIN at the moment of the action. An alternative is to reuse the signed-in supervisor session plus PIN; I propose the badge-and-PIN form because an operator station may be signed in as the operator.
2. **Retention.** Events are never deleted or archived by the application (BRD: 5 years minimum). Archiving is a later concern.
3. **Detail size limit** of 8 KB per event.

### Commands That Need Your Approval
Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`** and copying `.env` into this worktree: no new packages; asked separately (batched with the other bolts).
3 - **`pnpm --filter @weighingms/api prisma:generate`**, **`db:push`** and **`pnpm test:db`**: the schema gains a model; the database tests need the running MongoDB.
4 - **Type check, lint and format check**: compile-type commands.

### Acceptance Criteria
- [ ] A valid supervisor badge and PIN returns the supervisor's identity and the time
- [ ] An operator's PIN, a wrong PIN and an unknown badge are all refused, with the same refusal for the last two, and nothing is returned that could be reused
- [ ] A second privileged action needs the PIN again
- [ ] Each of the four event types is stored with type, actor, detail and time
- [ ] A stored event cannot be updated or deleted, in the code or in the database
- [ ] Events can be queried by type and date range, newest first, and only by a supervisor
- [ ] If an event cannot be written, `record` fails so the caller can refuse the action
- [ ] No PIN or token is stored in an event or written to a log
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points
- A short PIN is guessable and there is still no lockout (UQ-8).
- Schema and app-wiring changes overlap with bolts 005 and 006.

### Out of Scope
The override decision itself and the quit and reprint flows that write events (units 009 and 007), an audit export, a screen for the audit trail, archiving.
