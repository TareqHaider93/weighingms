---
bolt: 001-weighing-rules
created: 2026-12-01T15:05:00Z
status: proposed
superseded_by:
---

# ADR-1: Quantity is a branded integer number of milligrams

## Context

Every unit handles weights: the rules, the Dummy and real OrgaTEX adapters, the scale readings, the weighing records in MongoDB, the tickets, and the browser. Three constraints apply:

- **No floating point for quantities** (BRD NFR-03; coding and data-stack standards). A weighing decision such as "is 94.5 g still acceptable?" must never depend on rounding.
- **Quantities cross boundaries constantly**: JSON in the API, documents in MongoDB, props in React. Whatever representation we pick must survive all of them without conversion code in every unit.
- **Unit mix-ups are a real hazard.** The mockup and the external data mix grams and kilograms. Names carry a unit suffix (`targetMg`), but names alone cannot stop a gram value being passed where milligrams are expected.

## Decision

A quantity is a **whole number of milligrams held as a plain JavaScript number**, marked with a compile-time **brand** so that only values that passed validation can be used as a Quantity.

- It is created only through the validating factories (from milligrams, or from exact decimal text in grams or kilograms).
- It is valid only when it is a safe integer from 0 upward.
- It is stored, sent and compared as that number. The brand exists only in the type system.

## Rationale

The quantity is a number everywhere at run time, so JSON, MongoDB and React need no conversion code. The brand lets the compiler refuse a raw, possibly fractional or wrong-unit number, which removes the unit mix-up class of bug without any run-time cost.

JavaScript's numbers hold integers exactly up to about 9 x 10^15. In milligrams that is about 9 x 10^9 kilograms, vastly more than any scale or batch, so the safe-integer limit never constrains real data and is enforced as a validation rule.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| A `Quantity` class wrapping the number | A real run-time type with methods and `instanceof` | Does not serialise to JSON or MongoDB by itself; every boundary needs conversion; instances compare by reference unless extra code is written; React props and database fields lose the type | Adds conversion code in every unit for a benefit the brand already gives at compile time |
| Plain unbranded number named `...Mg` | Simplest | Nothing stops a gram or fractional value being passed; relies on discipline alone | Does not prevent the exact mix-ups the standard is meant to prevent |
| `BigInt` milligrams | Exact for any size | JSON cannot carry BigInt; MongoDB needs conversion; arithmetic needs `n` suffixes everywhere; mixing with numbers throws | Range is not needed, and the cost to every boundary is high |
| A decimal library holding kilograms | Familiar units, exact decimals | New dependency in every package; heavier values; still needs a canonical stored form | Adds a dependency and complexity to avoid a problem integers already solve |
| Decimal strings ("0.0940") | Exact, readable | Comparison and arithmetic need parsing every time; invites float conversion | Pushes the exactness problem into every calculation |

## Consequences

### Positive

- No floating-point arithmetic anywhere in the rules, which is what NFR-03 asks for.
- No conversion code at the API, UI or database edges: a quantity is just a number there.
- The compiler rejects an unvalidated number where a quantity is required.
- Comparisons and arithmetic are plain and fast.

### Negative

- The brand is compile-time only. Code that casts a plain number to Quantity bypasses validation. The coding standard forbids that cast and lint can flag it, but nothing at run time stops it.
- Data read from outside (MongoDB, JSON bodies, adapters) is just a number until it passes through a factory, so each boundary must remember to validate.
- Display always needs the formatter, because the stored value is milligrams, not kilograms.

### Risks

- **A future need for sub-milligram precision.** None exists (the finest scale step is 0.1 g). If it ever arises, it is a data migration. The representation lives behind the factory functions, so the change would be contained, but the stored data would need conversion.
- **Casts creeping in.** Mitigation: a lint rule against casting to the Quantity type outside the factory module, added in a later quality bolt, and review.

## Related

- **Stories**: 001-quantities-in-milligrams, 002-select-scale-by-target
- **Standards**: decision D-1 (always kg on screen, mg inside); coding standard "quantities carry a unit suffix"; data-stack standard "integer milligrams" (this ADR is the detailed record of how). It does not change them.
- **Previous ADRs**: none
