---
unit: 001-weighing-rules
bolt: 001-weighing-rules
stage: test
status: complete
updated: 2026-12-01T15:20:00Z
---

# Test Report - weighing-rules (bolt 001: quantities and scale selection)

## Test Summary

| Category | Passed | Failed | Skipped | Coverage |
|----------|--------|--------|---------|----------|
| Unit (this unit, `shared` package) | 104 | 0 | 0 | 100% |
| Unit (rest of the workspace, regression) | 49 | 0 | 0 | 100% |
| Integration | 0 | 0 | 0 | not applicable |
| Security | 0 | 0 | 0 | - |
| Performance | 0 | 0 | 0 | - |
| **Total** | **153** | **0** | **0** | **100%** |

94 of the 153 tests are new in this bolt; 59 existed from the foundation bolt and still pass. The workspace coverage is 100% of 148 statements, 110 branches, 33 functions and 147 lines.

## Acceptance Criteria Validation

| Story | Criteria | Status |
|-------|----------|--------|
| 001-quantities-in-milligrams | A value of 94.0 g is stored as 94000 mg | ✅ |
| 001-quantities-in-milligrams | 94000 mg on the Precision Scale formats as "0.0940 kg" | ✅ |
| 001-quantities-in-milligrams | 24000000 mg on the Heavy-Duty Scale formats as "24.000 kg" | ✅ |
| 001-quantities-in-milligrams | A negative or non-integer milligram value is rejected | ✅ |
| 001-quantities-in-milligrams | Edge case: a value beyond the safe integer range is rejected | ✅ |
| 002-select-scale-by-target | 1.500 kg selects the Precision Scale | ✅ |
| 002-select-scale-by-target | 5.000 kg selects the Heavy-Duty Scale | ✅ |
| 002-select-scale-by-target | Exactly 3.000 kg selects the Precision Scale | ✅ |
| 002-select-scale-by-target | 3.001 kg selects the Heavy-Duty Scale | ✅ |
| 002-select-scale-by-target | With the threshold configured as 4 kg, 3.500 kg selects the Precision Scale | ✅ (with a Precision profile whose capacity was raised, see Notes) |
| 002-select-scale-by-target | Edge case: a target of zero is rejected | ✅ |

## Unit Tests

Per file (tests passed):

- `app-error.test.ts`: 10 (existing; the error type every rejection uses)
- `quantity.test.ts`: 41. Creation from milligrams (accepted: 0, 1, 94000, 24000000, the largest safe integer; rejected: negative, fraction, NaN, both infinities, beyond the safe range, text, nothing). Exact decimal conversion: 14 cases that must convert, including `1.005 g` as text and as a number (the classic floating-point trap), trailing zeros, and the largest exactly representable input; 13 cases that must be rejected, including more than a milligram of detail, exponent notation, sign, spaces, a missing whole or fraction part, and one milligram beyond the safe range; an unknown unit.
- `scale-profile.test.ts`: 19. Both real profiles; frozen result; six accepted limit cases; eleven rejections (zero capacity or resolution, resolution above capacity, decimals outside 0 to 6, a display step coarser than the resolution, a resolution that is not a multiple of the step, blank id or name, fractional capacity).
- `scale-selection.test.ts`: 16. Rule creation, its limits and its rejections; six selection cases (both sides of the 3 kg boundary, the smallest possible target, exactly the Heavy-Duty capacity); the changed 4 kg threshold; a zero target; a target one gram above all capacity.
- `kilogram-format.test.ts`: 17. Nine exact formats on four different profiles; six half-up rounding cases; the largest quantity without losing precision; a round trip of every Precision Scale step from 0 to 100 g (1,001 values) through text and back.
- `index.test.ts`: 1. The package exports exactly the expected names.

## Integration Tests

Not applicable. This unit is pure logic with no database, network or other I/O, so there is nothing to integrate. The Docker-backed tests belong to the units that store data.

## Security Tests

Not applicable to behaviour (no authentication, no secrets). Input safety is covered by the rejection tests: malformed text, exponent forms, signs, spaces and out-of-range values never produce a quantity, and error details contain only numbers and short reasons.

## Performance Tests

Not measured; every operation is constant-time work on small numbers. The whole `shared` suite, including the 1,001-step round trip, finishes in a second or two.

## Coverage Report

- Workspace: 100% statements (148/148), 100% branches (110/110), 100% functions (33/33), 100% lines (147/147).
- Every file of this unit is fully covered: `quantity`, `decimal-input`, `scale-profile`, `scale-selection`, `kilogram-format` and `errors`.
- The `shared` package enforces a 100% threshold, so a future uncovered line fails the run.

Other checks on the same code: type check of the `shared` package has no errors; ESLint no findings; Prettier clean.

## Issues Found

| Issue | Severity | Status |
|-------|----------|--------|
| Prettier reformatted four new files (long lines) | Low | Fixed |
| The `api` package type check fails in this worktree because no Prisma client has been generated here; unrelated to this bolt, which only changes `shared` | Low | Not applicable to this bolt |
| No behavioural defects were found by the tests | - | - |

## Ready for Operations

- [x] All acceptance criteria met
- [x] Code coverage above 80% (100%)
- [x] No critical or high severity issues open
- [x] Performance targets: none defined for a pure kernel
- [x] Security tests: not applicable

## Notes

- **The 4 kg example.** The story's fifth criterion cannot hold for a 3 kg Precision Scale, because that scale cannot weigh 3.5 kg. The unit blocks that configuration, so the test uses a Precision profile whose capacity was raised to 5 kg, which is what such a configuration change means in practice. Reviewed and accepted at the model checkpoint.
- **Rules added beyond the stories' literal text**, all tested: the threshold cannot exceed the first scale's capacity; a target above the larger scale's capacity is rejected; a profile's display step cannot be coarser than its resolution; sub-milligram decimal input is rejected, not rounded.
- **Bolt 002** (tolerance, classification, hints, surplus) builds on this module and will add the arithmetic helpers it needs.
