---
unit: 001-weighing-rules
bolt: 001-weighing-rules
stage: design
status: complete
updated: 2026-12-01T15:00:00Z
---

# Technical Design - weighing-rules (bolt 001: quantities and scale selection)

This design turns the approved static model into a concrete module. It stays at the level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Functional core in a shared package.** The unit is a set of pure functions and immutable plain values with no hidden state, no I/O and no clock. It sits in `src/shared` so the API and the web app import the very same rules.

Rationale:
- The unit has no persistence, no network and no framework, so the hexagonal layers used elsewhere (application, infrastructure, presentation) would be empty. Only the **domain layer** exists here.
- Pure functions are the simplest way to reach the 100% statement and branch coverage the coding standard asks for, and to make every result reproducible.
- Plain values travel unchanged between the browser, the API and MongoDB, which a class instance would not.

## Layer Structure

```text
┌──────────────────────────────────────────────┐
│ Public entry point (package index)           │  what other units may import
├──────────────────────────────────────────────┤
│ Domain: values + pure functions              │  all of this unit's logic
└──────────────────────────────────────────────┘
(no application, infrastructure or presentation layer)
```

Module layout (inside `src/shared/src/weighing-rules/`, exported only through the package index):

- `quantity` : the Quantity type, its validating factory and the decimal conversions
- `decimal-input` : exact parsing of decimal text or numbers into whole milligrams
- `scale-profile` : the ScaleProfile value and its validating factory
- `scale-selection` : the ScaleSelectionRule value, its factory and the ScaleSelector
- `kilogram-format` : the KilogramFormatter
- each file has a sibling test file

## Public API (module contract)

This is a TypeScript module, not an HTTP API. These are the only things other units may use.

| Name | Kind | Inputs | Output | Errors |
|------|------|--------|--------|--------|
| Quantity | type | n/a | a whole number of milligrams that has passed validation (a branded number, see Key Decisions) | n/a |
| quantityFromMilligrams | function | a number | Quantity | INVALID_QUANTITY |
| quantityFromDecimal | function | text or number, and the unit `g` or `kg` | Quantity | INVALID_QUANTITY |
| ScaleProfile | type | n/a | readonly values: id, name, capacity, resolution, display decimals | n/a |
| createScaleProfile | function | the profile fields | ScaleProfile | INVALID_SCALE_PROFILE |
| ScaleSelectionRule | type | n/a | readonly values: threshold, profile at or below, profile above | n/a |
| createScaleSelectionRule | function | threshold, the two profiles | ScaleSelectionRule | INVALID_SCALE_RULE |
| selectScale | function | target Quantity, ScaleSelectionRule | the chosen ScaleProfile | INVALID_TARGET, TARGET_EXCEEDS_CAPACITY |
| formatKilograms | function | Quantity, ScaleProfile | text such as "0.0940 kg" | none (inputs are already validated) |

Nothing else is exported: no arithmetic helpers yet. Subtraction and comparison are added by bolt 002 when tolerance needs them, so nothing unused is built now.

## Key Design Decisions

1. **Quantity is a branded integer number, not a class.**
   - It serialises to JSON and to MongoDB as a plain number, so it needs no conversion at the API, UI or database edge.
   - The brand makes the compiler refuse an unvalidated number where a Quantity is required, so a stray floating-point value cannot enter the rules by accident.
   - *Trade-off:* the type only exists at compile time, so code outside the factory could still cast a number. The coding standard forbids that cast, and lint will flag it.
2. **Exact decimal conversion without floating point.**
   - Text is split into whole digits and fraction digits and combined in integer arithmetic (using BigInt for the intermediate result), then checked against the safe-integer limit.
   - A number input is first turned into its shortest text form; any form with an exponent (such as 1e-7) is rejected, so no value is guessed.
   - Grams allow up to 3 decimals and kilograms up to 6, because that is exactly one milligram. More digits are accepted only if the extra digits are zeros.
3. **Display formatting works on integers.** The number of display steps is rounded half-up in whole milligrams, then split into the kilogram part and the decimal part. No floating-point division is involved.
4. **Invalid values fail at creation.** Factories validate once and return frozen (immutable) values; the selection and formatting functions can then trust their inputs and have no error paths of their own except the two target errors.
5. **No time, randomness or global state.** Every function returns the same output for the same input.

## Data Persistence

None. This unit stores nothing. Unit 003 will store the scale profiles and the threshold in MongoDB and hand them to this module through the factories above, so a bad stored value is rejected at the boundary.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Not applicable (no network or user interaction) |
| Authorization | Not applicable |
| Data encryption | Not applicable (no secrets handled) |
| Input safety | Every public function validates its inputs; error details carry only numbers and short codes, never free text from callers |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams, no floating point | All stored and compared values are integers; decimal text is converted with integer arithmetic; formatting avoids floating-point division |
| NFR-04 Boundary correctness, 100% coverage | Table-driven tests for both sides of every boundary; the shared package enforces 100% statements, branches, functions and lines |
| Performance | Constant-time work on small numbers; no allocation beyond the returned values |
| Reliability | Pure and deterministic; no environment dependence |
| Maintainability | One concern per file; public surface limited to the table above |

## Error Handling

All errors are the shared `AppError`. Status 400 is used because every failure is an invalid input, not a server fault. Details hold only the offending numbers.

| Error Type | Code | Response |
|------------|------|----------|
| Negative, fractional, non-numeric, over-range quantity, or decimal input not exactly representable | INVALID_QUANTITY | 400; details: the unit and a short reason |
| Profile that breaks its constraints (capacity or resolution not positive, resolution above capacity, display decimals outside 0 to 6, display step coarser than resolution, resolution not a multiple of the display step) | INVALID_SCALE_PROFILE | 400; details: the field and a short reason |
| Rule that breaks its constraints (threshold not positive or above the first profile's capacity, second profile's capacity not larger) | INVALID_SCALE_RULE | 400; details: a short reason |
| Target of zero | INVALID_TARGET | 400; details: the target in milligrams |
| Target above the larger profile's capacity | TARGET_EXCEEDS_CAPACITY | 400; details: the target and the capacity in milligrams |

## Test Design (drives Stage 4 and Stage 5)

Test-first, with these groups:
- **Quantity creation**: 0, 1 and the safe-integer maximum accepted; negative, 0.5, NaN, Infinity and maximum plus one rejected.
- **Decimal conversion**: 94.0 g gives 94000 mg; 0.0940 kg gives 94000 mg; 1.005 g gives 1005 mg (a classic floating-point trap); trailing zeros accepted; 0.0004 g, "1e-7" and negative text rejected; very large values rejected.
- **Scale profile and rule**: each constraint accepted at its limit and rejected just beyond it, including the Precision (3 kg, 100 mg resolution, 4 decimals) and Heavy-Duty (32 kg, 1000 mg resolution, 3 decimals) examples.
- **Scale selection**: 1.500 kg Precision; 5.000 kg Heavy-Duty; exactly 3.000 kg Precision; 3.001 kg Heavy-Duty; threshold 4 kg with a raised-capacity Precision profile gives Precision for 3.500 kg; target 0 rejected; target 32.001 kg rejected.
- **Formatting**: 94000 mg gives "0.0940 kg" on Precision; 24000000 mg gives "24.000 kg" on Heavy-Duty; a value between display steps rounds half-up; zero formats as "0.0000 kg"; a profile with 0 decimals formats without a decimal point; every multiple of the resolution round-trips through conversion and formatting.
- **Immutability**: created values cannot be changed.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `AppError` (this package) | Typed errors | direct import within `src/shared` |
| None | No runtime packages, no I/O | n/a |

## Open Points for Review

1. **ADR candidate.** The decision to represent Quantity as a branded integer number affects every unit and the database. I recommend recording it in Stage 3 (ADR Analysis) as **ADR-1: Quantity representation**. The stage is optional; say if you want to skip it.
2. **No arithmetic yet.** Add and subtract are deliberately left to bolt 002. If you would rather have them now, say so.
3. **Status 400 for all domain errors.** Reasonable for invalid input; callers that translate stored bad data (unit 003) may wrap them as a server error.
