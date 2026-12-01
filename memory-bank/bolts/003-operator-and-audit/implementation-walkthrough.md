---
stage: implement
bolt: 003-operator-and-audit
created: 2026-12-01T15:25:00Z
---

## Implementation Walkthrough: operator-and-audit (bolt 003: sign-in, sessions, role guard)

### Summary

Operators and supervisors can now sign in with a badge and PIN and receive a session; the API can require a signed-in session on any route, and can restrict a route to supervisors. PINs are stored only as salted hashes and session tokens only as hashes. Sign-out and expiry take effect immediately. The work was written test-first and the unit suite passes. The checks against the real database are written but run in Stage 3.

### Structure Overview

- Everything lives in a new `auth` folder of the API. It has three layers of concern: small security helpers (PIN hashing, token creation), a service that holds the rules (sign-in, authenticate, sign-out), and the HTTP side (middleware and routes).
- The service depends only on two repository interfaces and a clock, never on Prisma, so it is tested with in-memory stand-ins and a controllable clock. Prisma versions of the repositories exist separately.
- The application factory accepts an optional auth service; when it is given, the `/auth` routes are mounted. Without it the app behaves as before.
- Audit events and supervisor re-authorisation per action are not part of this bolt (bolt 004).

### Completed Work

- [x] `src/api/src/auth/operator.ts` - the operator and principal shapes and the two roles
- [x] `src/api/src/auth/operator-repository.ts`, `session-repository.ts` - the persistence interfaces the logic depends on
- [x] `src/api/src/auth/pin-hasher.ts` and its test - salted scrypt hashing and a constant-time check; never throws on a bad stored value
- [x] `src/api/src/auth/session-token.ts` and its test - random token creation and the stored hash
- [x] `src/api/src/auth/auth-service.ts` and its test - sign-in, authentication with expiry and revocation, sign-out; one identical refusal for every credential failure
- [x] `src/api/src/auth/auth-middleware.ts` and its test - bearer-token reading, the 401 and 403 guards
- [x] `src/api/src/auth/auth-routes.ts` and its test - sign-in, sign-out and "who am I" endpoints with input validation
- [x] `src/api/src/auth/seed-operators.ts` and its test - the labelled training operators, safe to run twice
- [x] `src/api/src/auth/seed-operators-cli.ts` - command line to add them to the local database
- [x] `src/api/src/auth/prisma-operator-repository.ts`, `prisma-session-repository.ts` - the MongoDB versions of the repositories
- [x] `src/api/src/auth/testing/in-memory-repositories.ts` - test support: in-memory repositories and a test clock
- [x] `src/api/prisma/schema.prisma` - the Operator and Session models and the Role enum
- [x] `src/api/src/config/config.ts` (+ test) - the new session lifetime setting
- [x] `src/api/src/app.ts`, `src/api/src/main.ts` - optional auth wiring and startup
- [x] `src/api/package.json`, `.env.example`, `src/api/vitest.config.ts` - the seed script, the new setting, coverage exclusions for database-backed and support files
- [x] `tests/database/operators.integration.test.ts` - Docker-backed test that only hashes reach the database (written; runs in Stage 3)

### Key Decisions

- **Server-side sessions with opaque tokens**, not self-contained tokens, so that sign-out and deactivation take effect at once.
- **One identical refusal** for an unknown badge, a wrong PIN and an inactive operator, with a hash comparison performed even for an unknown badge, so neither the message nor the timing reveals which badges exist.
- **Session lifetime is absolute**, defaulting to 8 hours and configurable. Shift handover is not modelled.
- **Training credentials are public and labelled** as such in the seed file. They are demonstration values, not secrets.
- **No lockout.** Repeated wrong PINs are not blocked (open question UQ-8); the scrypt cost is the only brake.

### Deviations from Plan

- The plan said no installation was needed; each worktree needed one `pnpm install --frozen-lockfile` (no new packages), which you approved.
- The plan listed the checks as one group; `prisma:generate` was needed first because the schema gained models.
- Prettier reformatted eight files created in this bolt (long lines), as the plan anticipated.

### Dependencies Added

- None. Hashing and token creation use Node's built-in `crypto`.

### Developer Notes

- Checks run and passed: 124 unit tests (13 files), 99% statement and 96.7% branch coverage, type check, ESLint, Prettier.
- Not yet run: the database project (`pnpm test:db`) and `db:push` for the new models; both need your approval in Stage 3.
- The seed command needs the database and the pushed schema: `pnpm --filter @weighingms/api seed:operators`.
- The training sign-ins are badge `B-1001` (operator) and `B-9001` (supervisor); their PINs are in the seed file.
- Sessions are never deleted when they expire; a clean-up job is a later improvement.
