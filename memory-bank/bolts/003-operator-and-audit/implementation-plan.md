---
stage: plan
bolt: 003-operator-and-audit
created: 2026-12-01T14:55:00Z
---

## Implementation Plan: operator-and-audit (bolt 003: sign-in, sessions, role guard)

### Objective
Let an operator sign in with a badge and PIN and receive a short-lived session, and let the API refuse supervisor-only routes to operators and refuse expired or signed-out sessions. This is the identity base that the weighing session, overrides and supervisor views build on. The audit trail and supervisor re-authorisation are bolt 004.

### Stories in Scope
- **001-operator-sign-in** (Must), FR-41. Four acceptance criteria: valid sign-in issues a session and exposes the operator's name; a wrong PIN refuses access and creates no session; an inactive operator is refused; the PIN is stored only as a hash.
- **002-role-guard-and-session-expiry** (Must), FR-42. Three criteria: an operator session gets 403 on a supervisor-only route; an expired token gets 401; a signed-out token is refused.

### Deliverables

What will change and which files will be created (existing code is changed only where noted):

**`src/api/prisma/schema.prisma`** (modified): two new models, `Operator` (operator id, name, badge id, role, PIN hash, active flag) and `Session` (hash of the session token, operator, issued-at, expires-at, revoked flag). The badge id is unique.

**`src/api/src/auth/`** (new)
- `pin-hasher.ts` + `.test.ts`: PIN hashing and checking with Node's built-in scrypt, a random salt per PIN and a constant-time comparison
- `session-token.ts` + `.test.ts`: creates a random 256-bit token and the hash that is stored; the token itself is never stored
- `operator.ts`: the operator and role types (roles `OPERATOR` and `SUPERVISOR`)
- `operator-repository.ts`, `session-repository.ts`: repository interfaces (find by badge, create session, find by token hash, revoke) and their Prisma implementations
- `auth-service.ts` + `.test.ts`: sign-in, sign-out and session verification, with an injected clock so expiry is tested without waiting
- `auth-middleware.ts` + `.test.ts`: `requireSession` (reads the bearer token, answers 401) and `requireRole` (answers 403)
- `auth-routes.ts` + `.test.ts`: `POST /auth/sign-in`, `POST /auth/sign-out`, `GET /auth/me`
- `seed-operators.ts`: training operators (see Decisions)

**`src/api/src/app.ts`** (modified): accepts an optional auth service and mounts the routes.

**`tests/database/operators.integration.test.ts`** (new, Docker): proves against the real database that the stored operator has a hash and no plain PIN, and that a session stores only a token hash.

No new dependencies: hashing and tokens use Node's `crypto`.

### Requirements and Stories Implemented
FR-41 and FR-42; NFR-09 (hashed PINs, short-lived tokens, nothing secret in logs). Unit 002 stories 001 and 002. Stories 003 and 004 of the unit (supervisor authorisation and the audit trail) are bolt 004.

### APIs Involved
- **WeighingMS API (new):** `POST /auth/sign-in` (badge, PIN to token and operator), `POST /auth/sign-out`, `GET /auth/me`, and the two middleware used by later routes. Errors use the standard format: `INVALID_CREDENTIALS` (401), `UNAUTHENTICATED` (401), `FORBIDDEN` (403).
- **Dummy APIs:** none. The badge scan itself arrives from the scanner in unit 006; here the badge id is just a value the caller supplies.
- External: MongoDB via Prisma.

### Dependencies
- Bolt 034 (foundation): complete and merged.
- Nothing new to install. The Prisma client must be regenerated and the schema pushed after the model change.

### Technical Approach
- **Test-first** (coding standard): hasher, token, service (with in-memory fake repositories and a controllable clock), middleware and routes are driven by tests that are written and committed before their implementation.
- **Sessions are opaque random tokens kept server-side**, not self-contained tokens. Reason: the criterion "after sign-out the token is refused" needs the server to be able to revoke a token immediately, which a self-contained token cannot do without a deny list.
- **No account enumeration.** Unknown badge, wrong PIN and inactive operator all answer the same `INVALID_CREDENTIALS`; the work of hashing is done even for an unknown badge so timing does not give the answer away.
- **Never logged.** PINs, tokens and hashes are in the logger's redaction list already; the routes also avoid putting them in error details.
- **Parallel with bolt 001:** bolt 001 only touches `src/shared`. This bolt touches `src/api`, so the two branches do not collide. Neither adds a dependency, so `pnpm-lock.yaml` is unchanged by both.

### Decisions Requested at This Checkpoint
1. **Session lifetime.** The standards say "short-lived". I propose an absolute lifetime of **8 hours**, one shift, configurable by an environment setting; shift handover is not modelled (assumption A-9). A shorter lifetime would force re-sign-in mid-batch.
2. **Training operators.** The seed creates two demo users from the mockup: *R. Karim* (operator) and a supervisor. Their demo badge ids and PINs would sit in the public repository's seed file, clearly labelled **training credentials, not for production**. Alternatives: read them from environment variables so no PIN is in the repository.
3. **No lockout in this bolt.** Repeated wrong PINs are not blocked (open question UQ-8). A four-digit PIN is weak against guessing, so scrypt's cost is the only brake. I will note this as a known limitation; a lockout can be added when FCI decides the policy.

### Commands That Need Your Approval
Approving this plan covers only the first row, as you set earlier.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm --filter @weighingms/api prisma:generate`**: the schema gains two models. Local generation only.
3 - **`pnpm --filter @weighingms/api db:push`**: creates the two collections in the running MongoDB. MongoDB is already running in Docker.
4 - **`pnpm test:db`**: runs the database tests against the running MongoDB.
5 - **Type check, lint and format check** (`pnpm typecheck`, `pnpm lint`, `pnpm format:check`): compile-type commands.

No installation and no Docker start are needed. All commands run inside this bolt's own worktree.

### Acceptance Criteria
- [ ] A valid badge and PIN returns a session token and the operator's name
- [ ] A wrong PIN, an unknown badge and an inactive operator are all refused with the same error and create no session
- [ ] The stored operator holds a PIN hash and no plain PIN; the stored session holds a token hash and no token
- [ ] An operator session gets 403 on a supervisor-only route; a supervisor session is allowed
- [ ] A request with no token, an invalid token or an expired token gets 401
- [ ] After sign-out the same token gets 401
- [ ] A deactivated operator's existing session is refused
- [ ] No PIN, token or hash appears in the logs
- [ ] Unit tests pass at 90% or more for the auth module; type check, lint and format are clean

### Risks and Open Points
- **Weak PINs and no lockout** (see Decision 3).
- **Demo credentials in a public repository** (see Decision 2).
- **Prisma 6.19 extension typing** was fine in bolt 034; the new repositories reuse the same client factory.

### Out of Scope
Supervisor re-authorisation per action and the audit trail (bolt 004), the sign-in screen (UI bolt 019), badge scanning (unit 006), lockout, shift handover, single sign-on.
