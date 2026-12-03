---
stage: test
bolt: 004-operator-and-audit
created: 2026-12-03T18:40:00Z
---

## Test Walkthrough: operator-and-audit (bolt 004: supervisor authorisation and the audit trail)

### Summary

Every acceptance criterion from the plan was checked against the code, not against the names of the
tests. The unit suite is 295 tests over 21 files, all passing; the database suite is 14 tests over
3 files, all passing against the running MongoDB. The audit module — `audit-event.ts`,
`audit-repository.ts`, `audit-service.ts`, `audit-routes.ts` and the in-memory repository — is at
100% of statements, 100% of branches and 100% of functions, and `supervisor-authorization.ts` is
also at 100% across all three. The plan asked for 90%. The type check, the lint and the format
check are clean.

Two things were found and fixed, neither of them a behaviour change. Three files needed
reformatting, which `pnpm format:check` caught. And a note was added to the supervisor
authorisation test to record why it does not share the flake that bolt 007's auth test had.

Nothing was found that needed fixing in the implementation.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 21 files, 295 tests, all passing |
| Coverage | `pnpm test:coverage` | all files 99.47% statements / 98.47% branches / 100% functions |
| Database tests | `pnpm test:db` | 3 files, 14 tests, all passing (MongoDB was already up) |
| Type check | `pnpm typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean — three files needed reformatting first |
| Prisma | `prisma generate`, `prisma db push` | both succeeded; the schema was already in sync |

The type check failed at first with `Cannot find module '../../generated/prisma/client'`. That is
the generated Prisma client, which is gitignored and so absent from a fresh worktree; running
`prisma generate` in `src/api` fixed it. No source change was involved.

### Coverage of the new modules

| Module | Statements | Branches | Functions |
|---|---|---|---|
| `audit/audit-event.ts` | 100% | 100% | 100% |
| `audit/audit-service.ts` | 100% | 100% | 100% |
| `audit/audit-routes.ts` | 100% | 100% | 100% |
| `audit/testing/in-memory-audit-repository.ts` | 100% | 100% | 100% |
| `auth/supervisor-authorization.ts` | 100% | 100% | 100% |
| **The audit module and the supervisor authoriser as a whole** | **100%** | **100%** | **100%** |

`audit/audit-repository.ts` is an interface with no executable statements, and
`prisma-audit-repository.ts` is exercised by the database suite instead — the same arrangement the
auth module uses.

### Acceptance Criteria, One by One

**1. A valid supervisor badge and PIN returns the supervisor's identity and the time.**

Met. `authorizeSupervisor(badgeId, pin)` returns `{ supervisorId, name, authorizedAt }`, where the
time comes from the injected clock, not from the system clock. The service test "returns who
authorised and when for a valid supervisor badge and PIN" and "takes the time from the clock at the
moment of the check" cover both halves.

**2. An operator's PIN, a wrong PIN and an unknown badge are all refused, with the same refusal
for the last two, and nothing is returned that could be reused.**

Met. Every refusal is the same `AppError`: code `SUPERVISOR_AUTHORIZATION_REFUSED`, status 403,
message "Supervisor badge or PIN is not valid". The test "gives the same refusal for an unknown
badge, a wrong PIN, an operator and an inactive supervisor" compares the whole `toResponse()`
body, not just the code, across four cases — an unknown badge, a wrong PIN, an operator's own
valid PIN and an inactive supervisor.

The response body is deliberately identical in all four cases, so it cannot be used to tell an
existing badge from a non-existent one. The *reason* goes to the log (`unknown badge`, `wrong
PIN`, `inactive`, `not a supervisor`) but never to the caller.

Nothing reusable is returned either: the result is an identity and a timestamp, and there is no
session, no token and no PIN in it. The test "returns nothing that could be reused as a
credential" asserts this. The method's own doc comment says it is "a PIN check, not a session".

**3. A second privileged action needs the PIN again.**

Met, and it holds by construction rather than by a timeout. The authoriser keeps nothing: the
`SupervisorAuthorization` it returns is a plain value with no handle, and the service has no
session store at all. The test "needs the PIN again for every action" checks that a second
privileged action cannot proceed on the strength of the first.

**4. Each of the four event types is stored with type, actor, detail and time.**

Met. `AUDIT_EVENT_TYPES` holds exactly `OVERRIDE`, `ABANDON`, `REPRINT` and
`CALIBRATION_BLOCK`. The database test "stores each of the four event types with its actor, detail
and time" records one event of each type and reads all four back from MongoDB, checking the type,
the actor, the session, the nested detail and that the time is a `Date`. A separate test stores an
event with no session and checks the field is absent rather than null.

**5. A stored event cannot be updated or deleted, in the code or in the database.**

Met, in two independent layers.

*In the code*: the `AuditRepository` interface has exactly two methods, `append` and `query`. There
is no update and no delete to call. The unit test "offers no way to update or delete an event"
asserts the interface itself has no such member, and the database test "gives the repository no way
to update or delete" checks the concrete `PrismaAuditRepository` has no `update`, `upsert`,
`delete`, `deleteMany` or `remove` property either.

*In the database*: `AuditEvent` was added to `PROTECTED_MODELS` in `prisma-client.ts`, so the
foundation bolt's guard applies to it. The database test "refuses to change or delete an event
through the guarded client" runs the five blocked operations — `update`, `updateMany`, `upsert`,
`delete` and `deleteMany` — against the real guarded client and expects each to be refused with
`RECORD_IMMUTABLE`; it then reads the event back and asserts it is byte-for-byte unchanged.

The route layer has no way to change an event either. The test "has no route that creates, updates
or deletes an event" issues `PUT`, `PATCH`, `DELETE` and `POST` to `/audit` and expects 404 for
each.

**6. Events can be queried by type and date range, newest first, and only by a supervisor.**

Met. `GET /audit` takes `type`, `from`, `to` and `limit`. The guard is `requireSession(auth)`
followed by `requireRole("SUPERVISOR")`, so an unauthenticated call is 401 and an operator's
session is 403 `FORBIDDEN` — covered by the route tests "answers 401 without a session" and
"answers 403 FORBIDDEN to an operator". The route is mounted only when both the auth service and
the audit service are given, which is covered by "does not expose the audit route".

The ordering is newest first, and the tie-break is deterministic: the Prisma repository orders by
`occurredAt desc, id desc`, and the unit test "keeps the newest first when two events share the
same time" checks that two events with the same time come back in a stable order rather than in
an arbitrary one.

The date range includes the start and excludes the end (`gte` / `lt`), which is checked at three
levels: the service test "includes the start of the date range and excludes its end", the route
test of the same name, and the database test of the same name against real MongoDB.

**7. If an event cannot be written, `record` fails so the caller can refuse the action.**

Met. When the repository throws, `record` catches it and throws `AUDIT_WRITE_FAILED` with status
503 and the original error as the cause. The service test "fails with 503 when the event cannot be
written, so the caller can refuse the action" checks the code, the status, the cause and that
nothing was stored. The database test of the same name covers the real failure — the write
genuinely fails against MongoDB, not a mock.

**8. No PIN or token is stored in an event or written to a log.**

Met, in three places.

*In an event*: `checkedDetail` refuses a detail whose keys look like a credential. The key is
normalised (lowercased, non-alphanumerics stripped) and matched against
`/(pin|pinhash|token|password|authorization)$/`, so `PIN`, `supervisorPin`, `pinHash`, `token`,
`session_token`, `password` and `authorization` are all refused, including nested inside arrays
and objects. The test table covers nine cases. The refusal message does not echo the value: the
test asserts the error response does not contain `4821`. The pattern is anchored, so ordinary keys
that merely look similar — `shipping`, `margin`, `tokenCount`, `pinned` — are accepted, which is
covered by the test "accepts ordinary keys that merely look similar to secret names". A detail
that is not a JSON object, or that is too large, is refused too; the size limit is 8 KB counted in
bytes, not characters.

*In a log*: the authoriser logs `{ badgeId, reason }` and never the PIN. The test "logs a refused
attempt without the PIN" checks the log contains the badge and the refusal but not any of the
three PINs used in the test. A successful authorisation is not logged as a refusal, which is
covered by the test of that name.

*In the HTTP layer*: the audit route's test "never writes the token to the logs" checks the
supervisor's bearer token is not in the log output.

**9. Unit tests at least 90% for the new modules; type check, lint and format clean.**

Met. The audit module and the supervisor authoriser are at 100% statements, 100% branches and
100% functions. The type check, lint and format check are all clean.

### Notes

- **The audit trail is immutable by two independent layers**, and both were exercised against the
  real database rather than a mock. That matters because the two layers fail differently: the
  interface protects against code that calls the wrong method, the guard protects against code
  that reaches past the repository.
- **A refused authorisation is 403, not 401.** The person is signed in at the station, so the
  screen must not treat a refused supervisor PIN as an expired session. This is recorded in a
  comment next to the error.
- **An unknown badge still costs a hash comparison.** The authoriser keeps a real hash to compare
  against when the badge is unknown, so that case takes as long as a wrong PIN. The test "checks a
  PIN hash even for an unknown badge so timing does not reveal it" spies on the hasher and asserts
  `verify` was called once.
- **The detail size limit counts bytes, not characters**, so a multi-byte character cannot
  smuggle more detail past the limit than the limit allows. The test "counts bytes, not characters
  against the size limit" covers it.
- **`record` copies the detail.** The event holds a private JSON copy, so a caller that mutates
  the object it passed in cannot alter a stored event afterwards. Covered by the test "keeps a
  copy of the detail, so later changes by the caller do not alter the event".
- **The limit defaults to 100 and is capped at 500**, and a limit that is not a whole number in
  range is refused with `AUDIT_QUERY_INVALID`.
- **The status update and query do not overlap with the other open bolts.** This bolt changes
  `src/api/prisma/schema.prisma`, `src/api/src/app.ts`, `src/api/src/main.ts` and
  `src/api/src/persistence/prisma-client.ts`; bolts 005 and 006 also add Prisma models and app
  wiring. The conflicts are mechanical — adjacent additions — and are resolved when merging, one
  bolt at a time.
- **The supervisor authorisation is a service, not a route, and it is deliberately not wired up
  yet.** The plan says so explicitly: it is for unit 009's override flow, not a public endpoint,
  so there is no `POST /auth/supervisor` route to test. Searching the source confirms
  `createSupervisorAuthorizer` is defined in `src/api/src/auth/supervisor-authorization.ts` and
  referenced nowhere else — it is not imported by `app.ts` or `main.ts`, and no other module
  calls `authorizeSupervisor`. The audit service, by contrast, *is* wired: `main.ts` builds it
  over `PrismaAuditRepository` and `app.ts` mounts `/audit` when it is given. So the authoriser is
  currently unreachable in production, which is correct for this bolt but means unit 009 must
  both call it and wire it.
- **This bolt's supervisor test does not share bolt 007's flake.** Bolt 007 found that the auth
  log assertion matched a PIN inside a random UUID request id. The supervisor test uses a bare
  `createLogger` rather than the HTTP app, so there is no request id in its output and the
  assertion is sound as written.
