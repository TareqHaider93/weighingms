---
unit: 001-weighing-rules
bolt: 002-weighing-rules
stage: test
status: complete
updated: 2026-12-03T16:50:00Z
---

# Test Report - Weighing Rules (tolerance, classification, hints, surplus)

## Test Summary

| Category | Passed | Failed | Skipped | Coverage |
|----------|--------|--------|---------|----------|
| Unit | 183 | 0 | 0 | 100% |
| Integration | 0 | 0 | 0 | n/a |
| Security | 0 | 0 | 0 | n/a |
| Performance | 0 | 0 | 0 | n/a |
| **Total (this bolt)** | **183** | **0** | **0** | **100%** |
| Whole workspace (regression) | 297 | 0 | 0 | 100% on `src/shared` |

The unit count of 183 covers the `src/shared` package (bolt 001's 114 tests plus this bolt's 69 new
ones). The workspace figure of 297 covers all 22 test files across `shared`, `api` and `web`.

**Scope note.** This bolt is a pure, stateless kernel with no HTTP surface, no persistence and no I/O,
so it has no integration, security or performance tests to run — the unit brief places all three out
of scope, and the technical design records that there is no network or data-at-rest surface to
exercise. The workspace figure includes the API's pre-existing suites, which were run to confirm the
bolt introduced no regression.

## Acceptance Criteria Validation

Every written acceptance criterion was verified **against the implementation**, not merely against a
test named after it. `src/shared/src/weighing-rules/acceptance-traceability.test.ts` asserts each
criterion directly; it is a permanent traceability suite, not a throwaway check.

| Story | Criteria | Status |
|-------|----------|--------|
| 003 | 1.000 kg with a recipe tolerance of 0.010 kg gives 0.990–1.010 kg **inclusive** | ✅ |
| 003 | A component with no recipe tolerance uses the configured default for the selected scale | ✅ |
| 003 | When the percentage gives a smaller value than the minimum, the minimum is used | ✅ |
| 003 | *Edge:* tolerance larger than the target clamps the lower bound at 0 | ✅ |
| 004 | Yellow RGB 94.0 g ±0.5 g read at 93.4 g → UNDER | ✅ |
| 004 | Yellow RGB 94.0 g ±0.5 g read at 93.5 / 94.0 / 94.5 g → ACCEPTABLE | ✅ |
| 004 | Yellow RGB 94.0 g ±0.5 g read at 94.6 g → OVER | ✅ |
| 004 | PDF example 1.000 kg ±0.010 kg read at 0.980 / 0.995 / 1.000 / 1.008 / 1.020 kg → UNDER / ACCEPTABLE / ACCEPTABLE / ACCEPTABLE / OVER | ✅ |
| 004 | Two scales with different resolution can give different results | ✅ |
| 004 | *Edge:* a reading of 0 mg → UNDER | ✅ |
| 004 | *Edge:* integer-milligram arithmetic only | ✅ |
| 005 | A weight within one scale resolution step flags "Target achieved" | ✅ |
| 005 | A weight at 91% of the target flags "Approaching" while still UNDER | ✅ |
| 005 | Target 94.0 g read at 96.4 g → surplus +2.4 g and 2.55% of target | ✅ |
| 005 | The hints never change the three-state result | ✅ |
| 005 | *Edge:* a reading exactly at the lower band edge → ACCEPTABLE, no approaching hint | ✅ |

**All 16 criteria met. Zero open.**

## Unit Tests

183 tests across 5 new test files in `src/shared/src/weighing-rules/`:

| File | Tests | Covers |
|---|---|---|
| `tolerance-rule.test.ts` | 7 | The rule's validation and immutability |
| `weighing-target.test.ts` | 11 | The derived band, the zero clamp, both error paths |
| `weight-classifier.test.ts` | 45 | The three states, both hints, the surplus, the tolerance resolution, scale-specific evaluation, hint stability |
| `acceptance-traceability.test.ts` | 16 | Every acceptance criterion of stories 003–005, asserted against the implementation |
| `index.test.ts` (updated) | 1 | The package's public surface |
| **Total (this bolt's new tests)** | **69** | |

### Notable tests

- **The band edges are inclusive at both ends.** 93 500 mg and 94 500 mg both classify as `ACCEPTABLE`
  against a 93 500–94 500 mg band; 93 400 mg and 94 600 mg do not. This is the boundary the workbook
  cases exist to pin down, and it is where an off-by-one would be invisible in normal use.
- **The approaching threshold is inclusive.** 91% of a 94 000 mg target (85 540 mg) is `UNDER` *and*
  flagged `isApproaching` — both conditions hold simultaneously, which is the criterion FR-21 states.
- **A reading exactly at the lower band edge gets no approaching hint.** 93 500 mg is `ACCEPTABLE`,
  not approaching — story 005's named edge case.
- **The hints are structurally incapable of changing the result.** `classify` produces the
  classification, the hints and the surplus in one call, so there is no code path that computes a
  hint and then recomputes a classification. The test asserts stability across a 10% and a 90%
  approaching percentage for every boundary reading.
- **The approaching threshold never sits above FR-21's boundary.** For a 94 001 mg target the true
  90% threshold is 84 600.9 mg; the implementation yields 84 600 mg. A half-up rounding would have
  produced 84 601 mg and moved the definition of the boundary (ADR-2).
- **A recipe tolerance of zero is not the same as no recipe tolerance.** `resolveTolerance` returns the
  zero, so a recipe may deliberately specify no tolerance.
- **The rule's minimum is a floor, not a cap.** A rule of 2% with a 30 000 mg minimum against a
  1 000 000 mg target yields 30 000 mg, not 20 000 mg (ADR-2).

### Failures found and corrected during this stage

Three tests failed on the first implementation run. **All three were incorrect test expectations, not
implementation defects**; each was verified arithmetically before being corrected:

| Failing expectation | Reality | Resolution |
|---|---|---|
| 93 600 mg on a 100 mg scale flags Target achieved | 400 mg from the target is four resolution steps | Expectation corrected to `false` |
| 1 000 100 mg on a 1 000 mg scale does not flag Target achieved | 100 mg is inside a 1 000 mg step | Expectation corrected to `true` |
| 94 500 mg on a 1 000 mg scale does not flag Target achieved | 500 mg is inside a 1 000 mg step | Expectation corrected to `true` |

## Integration Tests

None. The bolt adds no HTTP endpoint, no persistence and no external integration — the technical
design's API section states "No HTTP endpoints are added by this bolt" and the data-persistence
section states "Nothing is persisted by this bolt."

The API's pre-existing integration suites (SuperTest against the Express app) were run unchanged as
a regression check and all pass.

## Security Tests

None required, and none possible at this layer. The bolt introduces no identity, no session, no data
at rest, no network surface and no user input path beyond the validating factories. The one
security-relevant concern in the design — input validation — is covered by unit tests asserting that
invalid input produces an `AppError` with HTTP 400 and a machine-readable code, never a silent
coercion.

## Performance Tests

None required. Every function is O(1) with no allocation beyond the returned value object, and the
decision path performs a handful of integer comparisons. The design records that no memoisation is
wanted: the inputs are tiny and the calls are not hot enough to justify caching complexity.

## Coverage Report

100% statements, branches, functions and lines on every file in `src/shared` — the target set by
NFR-04 and the coding standard.

| Module | % Stmts | % Branch | % Funcs | % Lines |
|---|---|---|---|---|
| `tolerance-rule.ts` | 100 | 100 | 100 | 100 |
| `weighing-target.ts` | 100 | 100 | 100 | 100 |
| `weight-classification.ts` | 100 | 100 | 100 | 100 |
| `weight-hints.ts` | 100 | 100 | 100 | 100 |
| `surplus.ts` | 100 | 100 | 100 | 100 |
| `weight-classifier.ts` | 100 | 100 | 100 | 100 |
| `errors.ts` | 100 | 100 | 100 | 100 |
| **All of `src/shared`** | **100** | **100** | **100** | **100** |

### Quality gate results

| Check | Command | Result |
|---|---|---|
| Unit + regression tests | `pnpm test` | ✅ 297 passed / 297, 22 files |
| Coverage | `pnpm vitest run --coverage src/shared` | ✅ 100% stmt + branch + func + line |
| Typecheck (shared + api + web) | `pnpm typecheck` | ✅ clean |
| Lint | `pnpm lint` | ✅ clean, no warnings |
| Format | `pnpm format:check` | ✅ all files match Prettier style |

## Issues Found

| Issue | Severity | Status |
|---|---|---|
| The Stage 2 design parameterised the approaching threshold ambiguously; corrected to FR-21's `target × (1 − percent)` during Stage 3 | Medium | Fixed — ADR-2 |
| The design implied one uniform rounding rule, which was wrong for the approaching threshold (would have moved FR-21's boundary by 1 mg) | Medium | Fixed — ADR-2 |
| `INVALID_SCALE_RESOLUTION` was implemented against the tolerance rather than the measured difference, contrary to the design's wording | Low | Fixed — now rejects a reading smaller than the scale's own resolution step |
| Three test expectations were arithmetically wrong on the first run | Low | Fixed — expectations corrected, implementation unchanged |
| The traceability suite initially passed at run time but failed `pnpm typecheck`, because raw milligram literals were passed where a branded `Quantity` was required | Low | Fixed — the literals now go through `quantityFromMilligrams`, which is ADR-1's brand working as intended |
| The pre-existing stale Prisma client on `main` (missing `Operator` and `Session` models) broke `pnpm typecheck` before this bolt | Medium | Fixed — `pnpm exec prisma generate` in `src/api`; `generated/` is gitignored |

No high or critical severity issues remain open.

## Recommendations

1. **Unit 003 (station configuration) should validate the tolerance against the target.** ADR-2 notes
   that a tolerance exceeding its target clamps the lower bound at zero, which makes the band
   asymmetric. The clamping is correct, but a configuration that produces it should be reported rather
   than silently accepted.
2. **Unit 009 (weighing session) should persist the resolved tolerance.** The weighing record needs
   the tolerance that was in force at confirmation time, not the one currently configured — otherwise
   a later configuration change would make historical records unexplainable. `resolveTolerance` and
   `target.toleranceMg` make this straightforward.
3. **The approaching percentage should be read from configuration, not defaulted in code.** The
   default of 10% is FR-21's, but `classify` takes it as a parameter for exactly this reason. Unit 003
   owns the value.

## Ready for Operations

- [x] All acceptance criteria met (16/16)
- [x] Code coverage > 80% — 100% statements and branches on `src/shared`, as NFR-04 requires
- [x] No critical/high severity issues open
- [x] Performance targets met — O(1) pure functions, no measurement needed
- [x] Security tests passing — not applicable at this layer; validation covered by unit tests
