---
stage: test
bolt: 003-operator-and-audit
created: 2026-12-01T15:40:00Z
---

## Test Report: operator-and-audit (bolt 003: sign-in, sessions, role guard)

### Summary

- **Unit tests**: 124/124 passed (13 files, projects `shared` and `api`); 65 of them are new in this bolt
- **Database tests (Docker)**: 7/7 passed (2 files): 3 new for this bolt, 4 foundation tests as a regression check
- **Coverage (unit tests)**: 99.09% statements (219/221), 96.72% branches (118/122), 100% functions, 99.09% lines
- **Static checks**: type check clean in all three packages, ESLint no findings, Prettier clean

### Test Files

- [x] `src/api/src/auth/pin-hasher.test.ts` - hash never contains the PIN, new salt each time, right and wrong PIN, other cost, seven malformed stored values return false without throwing
- [x] `src/api/src/auth/session-token.test.ts` - token shape and length, uniqueness, deterministic stored hash
- [x] `src/api/src/auth/auth-service.test.ts` - sign-in, only a token hash stored, no PIN hash returned, identical refusal for wrong PIN, unknown badge and inactive operator, hash check even for an unknown badge, expiry down to the exact minute, sign-out, deactivated and vanished operators, repeated sign-out
- [x] `src/api/src/auth/auth-middleware.test.ts` - bearer parsing and four malformed headers, 401 versus 403, operator refused and supervisor allowed, missing middleware detected
- [x] `src/api/src/auth/auth-routes.test.ts` - sign-in response, seven invalid bodies, wrong credentials, `me`, sign-out then refusal, no PIN or token in the logs, routes absent without an auth service
- [x] `src/api/src/auth/seed-operators.test.ts` - training operators created hashed, one operator and one supervisor, safe to run twice
- [x] `src/api/src/config/config.test.ts` - session lifetime default, override and six invalid values
- [x] `tests/database/operators.integration.test.ts` - against MongoDB: PIN stored only as a hash, token stored only as a hash and refused after sign-out, wrong PIN creates no session

### How the tests were driven

- **Test-first.** Tests and test support were committed before any implementation (`0b324b0`). The first run failed for the right reasons: seven files could not run or failed because the auth modules and the new setting did not exist. After the implementation (`acbeb2b`) all 124 passed.
- **Database checks.** The schema gained two models; `prisma:generate` and `db:push` created the collections and two unique indexes; the database project then passed.
- **Checked against the data, not only the tests.** After the run MongoDB held exactly the two training operators (each with a `scrypt$` hash that contains neither PIN), 0 sessions and 0 leftover test operators. Running the seed a second time created 0 and skipped 2.

### Acceptance Criteria Validation

- ✅ **A valid badge and PIN returns a session token and the operator's name**: service and route tests
- ✅ **A wrong PIN, an unknown badge and an inactive operator are refused with the same error and create no session**: service tests compare the responses
- ✅ **The stored operator holds a PIN hash and no plain PIN; the stored session holds a token hash and no token**: confirmed in the real database, by the test and by direct inspection
- ✅ **An operator session gets 403 on a supervisor-only route; a supervisor is allowed**: middleware tests
- ✅ **No token, an invalid token or an expired token gets 401**: middleware, service (expiry at the exact minute) and route tests
- ✅ **After sign-out the same token gets 401**: service, route and database tests
- ✅ **A deactivated operator's existing session is refused**: service test (not covered in the database tests)
- ✅ **No PIN, token or hash appears in the logs**: route test that signs in and out and inspects every log line
- ✅ **Unit coverage at least 90% for the auth module; type check, lint and format clean**: 98.2% statements and 94.8% branches in the auth folder

### Issues Found

- **Prettier reformatted eight files** (long lines) created in this bolt; formatted and re-checked.
- **A test-support file was in the way of the strict type check** until its types were corrected; no behaviour change.
- No defects were found in the delivered behaviour by the tests.

### Notes

- **Not tested:** the API running as a real HTTP server against the database end to end (no server was started; that needs your approval and is covered later by the end-to-end suite), session clean-up, lockout after repeated wrong PINs (open question UQ-8), and the web sign-in screen (UI bolt 019).
- **Training credentials** (public, labelled): badge `B-1001` (operator R. Karim) and `B-9001` (supervisor S. Ahmed). The two operators are now in the local database.
- MongoDB is still running in Docker; the two new collections remain in the `weighingms` database.
