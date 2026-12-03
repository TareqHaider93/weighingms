---
stage: test
bolt: 005-station-configuration
created: 2026-12-03T23:05:00Z
---

## Test Walkthrough: station-configuration (bolt 005: scales, rules and defaults as data)

### Summary

Every acceptance criterion from the plan was checked against the code, not against the names of the
tests. The unit suite is 310 tests over 21 files, all passing; the database suite is 13 tests over
3 files, all passing against the running MongoDB. The configuration module covers 100% of statements
and 98.96% of branches, above the 90% the plan asked for. The type check, the lint and the format
check are clean.

Two things need your attention, and one of them is a defect that this bolt cannot fix on its own:

1. **The tolerance percentage is measured in two different units across two bolts.** Bolt 005 stores
   it in basis points (50 = 0.5%); bolt 002's `ToleranceRule` takes it in whole percent (2 = 2%).
   The seeded 0.5% cannot be expressed in bolt 002's unit. This is described under *Finding* below.
2. **Story 003's second acceptance criterion is not fully met by this bolt alone.** It says a
   component with no recipe tolerance must be evaluated with the new default on the next evaluation.
   The "evaluation" half of that is bolt 002's `resolveTolerance`, which does not exist on this
   branch, so the criterion can only be met once bolt 002 is merged in.

### What Was Run

| Check | Command | Result |
|---|---|---|
| Unit tests | `pnpm test` | 21 files, 310 tests, all passing |
| Coverage | `pnpm test:coverage` | all files 99.57% statements / 98.22% branches / 100% functions |
| Database tests | `pnpm test:db` | 3 files, 13 tests, all passing (MongoDB was already up) |
| Type check | `pnpm typecheck` | clean across shared, api and web |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean after formatting three files |
| Prisma | `prisma generate`, `prisma db push` | both succeeded against the running database |

### Coverage of the new modules

| Module | Statements | Branches | Functions |
|---|---|---|---|
| `configuration-service.ts` | 100% | 98.43% | 100% |
| `configuration-routes.ts` | 100% | 100% | 100% |
| `seed-configuration.ts` | 100% | 100% | 100% |
| `testing/in-memory-configuration-repository.ts` | 100% | 100% | 100% |
| `testing/capturing-logger.ts` | 100% | 100% | 100% |
| **The configuration module as a whole** | **100%** | **98.96%** | **100%** |

The `prisma-configuration-repository.ts`, the interface file and the seed CLI are excluded from
coverage in `src/api/vitest.config.ts`, the same way the auth module excludes its Prisma
repository: they are exercised by the database suite instead, not by unit tests.

Three branches were uncovered when this stage started. All three were closed by adding tests:

- two scales sharing one id;
- a default tolerance naming one scale twice, and one naming a scale that is not stored;
- the failure path where the stored configuration is broken in a way the kernel reports as a plain
  `TypeError` rather than an `AppError` — this must reach the caller as a `TypeError` and must not be
  dressed up as "the configuration is unavailable".

One remaining uncovered branch is the `?? null` fallback in `changesBetween`. Both sides of that
comparison come from the same shape, so the fallback cannot be reached; it is dead defensive code and
was left in place with a comment saying so rather than being covered by an artificial test.

### Acceptance Criteria, One by One

**1. A fresh database seeded with the training configuration reads back the Precision and
Heavy-Duty scales, the 3 kg threshold and the 10% approaching value, all in milligrams.**

Met. `seed-configuration.ts` writes the two scales (3 000 000 mg / 32 000 000 mg), the threshold
(3 000 000 mg) and the approaching percentage (1000 basis points = 10%); `buildRuleConfiguration`
reads all of it back through the kernel's own factories. Covered by the service test "reads the
seeded scales, threshold and approaching percentage in milligrams" and, against the real database, by
the integration test "reads the seeded scales, threshold and approaching percentage back in
milligrams".

**2. The source code contains no scale capacity and no threshold outside the seed data.**

Met. Grepping `src/` for `3_000_000`, `32_000_000`, `3000000` and `32000000` finds them only in
`seed-configuration.ts` (the seed itself) and in test files. The production code under
`src/api/src/` reads every capacity and threshold from the database; the only numeric literal left
in the service is `MAX_STORED_INTEGER` (2 147 483 647), the limit of what MongoDB can store.

**3. Changing the threshold together with the Precision capacity makes a 3.500 kg target a Precision
weighing on the next read, with no restart.**

Met. `updateConfiguration` merges the change onto the stored configuration, rebuilds the whole thing
through `buildRuleConfiguration` and only then writes it. There is no cache: the next
`getRuleConfiguration` reads from the database and returns the new rule. The service test "applies a
new threshold together with a larger Precision capacity on the next read, with no restart" asserts
that a 3 500 000 mg target moves from the Heavy-Duty Scale to the Precision Scale across the change,
and the integration test does the same against MongoDB. The route test asserts the same through
`PUT /config`.

**4. A negative value, a capacity below the threshold, or a threshold above the Precision capacity is
rejected and the stored configuration is unchanged.**

Met. A negative threshold is refused by the kernel's own scale-selection factory; a threshold above
the Precision capacity is refused by the service with a message that names both values and says to
change the threshold and that capacity together; a capacity below the threshold is refused the same
way. Because the whole configuration is built before anything is saved, a refused update never
reaches the database. The integration test "changes nothing when an update is invalid" reads the
stored configuration before and after two different refused updates and asserts they are equal.

**5. The default tolerance per scale is seeded near 0.5% with an absolute minimum, can be changed, and
the change applies on the next read.**

Met for storage and change; **blocked at the evaluation step** by the finding below. The seed holds
50 basis points (0.5%) on both scales, with a minimum of 200 mg on the Precision Scale and 5 000 mg
on the Heavy-Duty Scale. A change is applied on the next read, covered by the service test "applies a
changed default tolerance on the next read" and the integration test "applies a changed default
tolerance on the next read". What cannot be shown on this branch is a *component with no recipe
tolerance* being evaluated with that default, because that evaluation is bolt 002's code.

**6. `PUT /config` is refused for an operator and allowed for a supervisor.**

Met. The route is `requireSession(auth)` then `requireRole("SUPERVISOR")`. The route test "is
refused for an operator and changes nothing" asserts the refusal and that the stored configuration
did not change; the test "lets a supervisor change the threshold with the Precision capacity, and the
next read shows it" asserts the supervisor path. `GET /config` is open to any signed-in user and
answers 401 without a session.

**7. Unit tests at least 90% for the new modules; type check, lint and format clean.**

Met. The configuration module is at 100% statements and 98.96% branches. Type check, lint and format
check are all clean. Three files were not formatted when this stage started
(`configuration-service.test.ts`, `testing/in-memory-configuration-repository.ts` and
`tests/database/configuration.integration.test.ts`); they were formatted and the check now passes.

### Finding: the tolerance percentage is in two different units

Bolt 002's kernel and bolt 005's storage do not agree on how a percentage is written down.

| | Unit | Range | The seeded default |
|---|---|---|---|
| Bolt 002 `ToleranceRule.percentage` | whole percent | 0 to 100, `Number.isSafeInteger` | would have to be `1` (1%) or `0` (0%) |
| Bolt 005 `DefaultTolerance.percentageBasisPoints` | whole basis points | 1 to 10 000 | 50 (0.5%) |

`createToleranceRule` refuses a fractional percent, so 50 basis points cannot be handed to it as
0.5. Converting by rounding (`Math.round(50 / 100)`) gives 1, which is **twice** the seeded default;
rounding the other way gives 0, which discards the percentage and leaves only the minimum.

The two bolts also differ on the floor of the range: bolt 002 accepts a percentage of 0, bolt 005
refuses basis points below 1 (a percentage of zero is a documented rejected edge case in story 003).

Why this is a defect and not a difference of taste: the plan for this bolt said the two "fit together
without waiting for each other", and that turned out to be true for the *shape* of the rule (a
percentage and a minimum) but false for its *unit*. The two bolts were written against different
assumptions about how finely a percentage can be expressed, and neither recorded the assumption.

**The direction of the fix is a decision, not an implementation detail**, because both bolts are
merged-or-merged-soon and the answer changes which of them has to move:

- *Move bolt 002 to basis points.* `ToleranceRule.percentage` becomes a whole number of basis points.
  One unit everywhere; 0.5% is representable. The rounding rule in ADR-2 changes form —
  `(targetMg * basisPoints + 5000) / 10000` — but keeps its meaning, because the half-up rounding of
  the scaled product is the same arithmetic one unit finer. Bolt 002's public API changes, so it is
  the larger change.
- *Move bolt 005 to whole percent.* The seed's 0.5% becomes 1%, and the "near 0.5%" acceptance
  criterion can no longer be met as written. This is the cheaper change but it breaks a stated
  criterion and makes the default tolerance twice as wide as intended.

The first is the better answer, because "near 0.5%" is a written acceptance criterion and 0.5% is a
value the domain actually uses. It also removes a class of silent rounding bug: with one unit there
is no conversion, and therefore no place for a value to be quietly doubled or dropped.

**This is not fixed in this bolt.** Bolt 002 is on a separate branch with its own pull request
(#10), so its kernel is not present on this branch and the change cannot be made here. It needs to
be raised as a checkpoint with the decision above, and then applied in whichever bolt the decision
names.

### Other Notes

- **Changes are logged, not audited**, as the plan decided. A successful change logs the operator id
  and each changed field's old and new value; an update that changes nothing logs nothing. Covered
  by three service tests and by the route test "logs who changed the configuration".
- **The 4 kg example works when the threshold and the Precision capacity change together.** A
  threshold-only change is refused with a message that says so. This was decision 1 of the plan and is
  covered by three separate tests.
- **`GET /config` answers 503 `CONFIGURATION_UNAVAILABLE`** when nothing is stored or when what is
  stored is not valid; the invalid case is also logged at error level. This error code was not in the
  plan.
- **The seed is safe to run twice** and never overwrites a configuration a supervisor has changed.
  Covered by the unit test and by the integration test "leaves the stored configuration alone when
  the seed runs a second time".
- **The integration test clears the three collections before it runs and puts back whatever was
  stored before when it finishes**, because the configuration is a single set of records. Running it
  against a database that holds real data is therefore safe, but it does briefly empty those three
  collections.
- The `configuration-routes.ts` view shows `minimumMg` as a branded `Quantity`, which is a plain
  number at runtime. The API's JSON output is unaffected, but the type is the kernel's rather than a
  plain `number`; this is intentional and consistent with ADR-1.
