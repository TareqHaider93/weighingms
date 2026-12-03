---
stage: test
bolt: 011-orgatex-integration
created: 2026-12-03T19:35:00Z
---

## Test Walkthrough: orgatex-integration (bolt 011: the OrgaTEX adapter, read side)

### Summary

Every acceptance criterion from the plan was checked against the code and against a live Dummy OrgaTEX, not
against the names of the tests. The unit suite is 341 tests over 27 files, all passing, and was run ten times
in a row with no failure. The new `src/orgatex` module covers 100% of statements and 95.55% of branches,
against a target of 90%. The type check, the lint and the format check are clean.

One defect was found and fixed during this stage, in this bolt's own code: the first version of
`getReleasedBatches` filtered the batch list by status before translating it, which meant a malformed entry
was silently dropped instead of refused. A test for "rejects a batch that is not an object" caught it. The
client now translates every entry first and selects the released ones afterwards.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 27 files, 341 tests, all passing |
| Unit tests, repeated | `pnpm test` x 10 | 10 consecutive clean runs, 341 tests each |
| Coverage | `pnpm test:coverage` | `src/orgatex` 100% statements / 95.55% branches / 100% functions; api project 98.96% / 95.81% |
| Type check | `pnpm typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean after reformatting four files |
| Dummy server and adapter against it | `tsx dummy-services/main.ts`, then `tsx tests/live/orgatex-adapter.live.ts` | all calls answered as the plan says |
| Import-boundary probe | `pnpm exec eslint <probe file>` | blocked, as designed |

### Coverage of the new modules

| Module | Statements | Branches | Functions |
|---|---|---|---|
| `orgatex/orgatex-client.ts` | 100% | 95.55% | 100% |
| `orgatex/orgatex-errors.ts` | 100% | 100% | 100% |
| `orgatex/testing/fake-orgatex-server.ts` | 100% | 75% | 100% |
| `src/config/config.ts` | 100% | 100% | 100% |
| **The new module as a whole** | **100%** | **95.55%** | **100%** |

`orgatex-types.ts` and `orgatex-port.ts` are excluded from coverage: they hold only types and emit no runtime
code. This is the pattern the repository already uses for its other type-only modules, and the exclusions were
added to `src/api/vitest.config.ts`.

Two branches in the client are left uncovered, at lines 67 and 169. Line 67 is the fallback for a `throw` that
is not an `Error`, and line 169 is the same fallback in the fetch failure path. Both are defensive branches
for a case the platform does not produce, and both are above the plan's 90% target.

### Acceptance Criteria, One by One

**1. A dummy recipe in g and kg, read through the adapter, gives all quantities as integer milligrams —
1240.0 g becomes 1 240 000 mg, 24.000 kg becomes 24 000 000 mg.**

Met, checked against the live dummy. The adapter read B-24187's recipe and returned:

| Position | Code | Name | Target | Tolerance |
|---|---|---|---|---|
| 1 | DYE-1180 | Remazol Brill. Blue RSPL | 1 240 000 mg | 6 000 mg |
| 2 | DYE-2204 | Remazol Red RB | 386 000 mg | 2 000 mg |
| 3 | DYE-4471 | Remazol Yellow RGB | 94 000 mg | 500 mg |
| 4 | AUX-0101 | Sodium Sulphate | 24 000 000 mg | 120 000 mg |
| 5 | AUX-0107 | Soda Ash | 9 600 000 mg | 48 000 mg |

The grams and the kilograms arrive as the same unit, and the values are exact: 1240.0 g and 24.000 kg are
the plan's own examples. Covered by the client test "translates grams and kilograms into whole milligrams",
which asserts 1 240 000 and 24 000 000 against the fake server.

**2. Malformed or incomplete external data is rejected with an error, and no partial data is passed on: a
missing field, a wrong type, an unknown unit, a quantity that is not a whole milligram.**

Met. Each refusal has its own test, and all of them raise `ORGTEX_RESPONSE_INVALID` (502):

| Refusal | Test |
|---|---|
| A missing field on a batch | "rejects a batch that is missing a field" |
| A batch that is not an object | "rejects a batch that is not an object" |
| A fabric that is not an object | "rejects a batch whose fabric is not an object" |
| A component count that is not a whole number | "rejects a batch whose component count is not a whole number" |
| A recipe that is not an object | "rejects a recipe that is not an object" |
| A component that is not an object | "rejects a component that is not an object" |
| A measurement that is not an object | "rejects a measurement that is not an object" |
| A value that is not text | "rejects a value that is not text" |
| An unknown unit | "rejects an unknown unit" |
| A quantity that is not a whole milligram | "rejects a quantity that is not a whole number of milligrams" |
| A component of an unknown kind | "rejects a component of an unknown kind" |
| Components that are not an array | "rejects a recipe whose components are not an array" |
| An answer that is not an object | "rejects an answer that is not an object" |
| Batches that are not an array | "rejects an answer whose batches are not an array" |
| An answer that is not JSON | "raises an invalid-response error when the answer is not JSON" |
| A truncated answer | "raises an invalid-response error when the answer is truncated" |
| An error status from the outside system | "raises an invalid-response error when the system answers with an error status" |

**No partial data** is covered by two tests. "passes on no component when one component of the recipe is bad"
puts a good component, a bad one and another good one in a recipe and asserts the whole read fails.
"rejects a batch that is not an object" covers the same rule across the batch list, and is the test that
found the defect described above.

**3. An unreachable outside system raises a typed unavailable error.**

Met. The test "raises an unavailable error when the system cannot be reached" closes the fake server and then
calls the adapter against its now-dead port. It asserts the code is `ORGTEX_UNAVAILABLE` and the status is
503. The live check does the same against `http://127.0.0.1:1` and printed
`AppError: The OrgaTEX system is not available`.

**4. Only released batches are returned.**

Met, checked against the live dummy. The dummy seeds four batches — B-24187 and B-24190 `RELEASED`, B-24188
and B-24191 `QUEUED` — and the adapter returned exactly two:

```
released batches: 2
  B-24187 SO-9931 JET-04 100% CTN knit Teal 4C components=5
  B-24190 SO-9944 JET-02 CVC fleece Navy 12 components=7
```

Covered by the client test "returns only the released batches", which puts four batches with four different
statuses into the fake server and asserts only the two `RELEASED` ones come back.

**5. The adapter does not import the dummy code (shown by a lint probe).**

Met. A throwaway probe file was created and deleted afterwards:

| Probe | Result |
|---|---|
| An API file importing `../../dummy-services/orgatex/seed-data` | error — "The API must not import the dummy services; call them over HTTP through an adapter" |
| The real adapter, `src/api/src/orgatex/` | no error |

This is the first real use of the rule bolt 007 added. `git status` after the probe shows no leftover file.

**6. The business types carry milligrams and no unit, so a caller cannot tell grams from kilograms.**

Met. The test "gives the caller no way to tell grams from kilograms" reads `2.000 kg` and `2000 g` and
asserts both become 2 000 000 mg. It also asserts that the component object has no `unit` key.

**7. Unit tests at least 90% for the new modules; type check, lint and format clean.**

Met. The new module is at 100% statements, 95.55% branches and 100% functions. The type check, the lint and
the format check are all clean.

### Notes

- **The plan's Checkpoint 5 rule was followed.** The unit tests were written before the implementation and
  run only after the plan was approved. The dummy server was started and the adapter was run against it
  after that approval as well. No package was installed, no container was built and no database was touched
  by this bolt.
- **The adapter's base URL is a URL, not a port.** `ORGTEX_BASE_URL` defaults to `http://localhost:4100`,
  which is the dummy's port during training. The real OrgaTEX is not on this machine, so the setting has to
  be a URL. The value is validated: only `http` and `https` are accepted, and a trailing slash is removed.
- **The timeout is a fixed 5 seconds**, as Decision 3 of the plan proposed. It is not in the configuration
  file, because that file is already crowded and the value does not vary with the environment.
- **The adapter is not consumed by anything yet.** Unit 008's bolt 017 is its first consumer, so until then
  it is exercised only by its own tests. `main.ts` creates it at startup and logs the base URL.
- **The live check script lives under `tests/`, not in `src/api/src/`.** The repository's lint rule forbids
  `console` in production code; `tests/**` is where console is allowed. It is a script, not a test, and it
  is deliberately not part of `pnpm test`, because it needs a live process on port 4100.
- **The wire format is the dummy's proposed contract** (UQ-9), not the real OrgaTEX. When the real format
  is known, only `orgatex-client.ts` changes — the business types and the port do not.
- **The changes to `src/api/src/config/config.ts`, `config.test.ts` and `src/api/vitest.config.ts`** overlap
  with bolts 004, 005 and 006; they are resolved at merge time.
