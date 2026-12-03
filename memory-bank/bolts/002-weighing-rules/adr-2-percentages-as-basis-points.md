---
bolt: 002-weighing-rules
created: 2026-12-01T16:00:00Z
status: proposed
superseded_by:
---

# ADR-2: Percentages are whole basis points

## Context

The rules use percentages in three places: the default tolerance per scale (about 0.5% of the target), the "approaching" hint (within 10% below the target) and the surplus shown to the operator (2.55%). Unit 003 stores the first two as configuration, and the API sends all three as JSON.

- **No floating point in weighing decisions** (BRD NFR-03). A comparison such as "is the reading at least 90% of the target?" must not depend on how 0.9 is rounded.
- **Percentages are stored and sent.** The value must survive JSON and MongoDB without conversion code, as quantities do (ADR-1).
- **Surplus needs two decimals.** The mockup shows 2.55%, so whole percents are too coarse.

## Decision

A percentage is a **whole number of basis points (hundredths of a percent)**, held as a plain integer: 0.5% is 50, 10% is 1000, 100% is 10000.

- It is created only through a validating factory: a safe integer from 0 upward.
- Percentage arithmetic is done with integer multiplication and division. Products that could exceed the safe integer range are computed with BigInt and range-checked before converting back.
- Rounding is chosen per rule and written down in the design: the default tolerance rounds **up** to a whole resolution step, and the surplus percentage rounds to the nearest basis point with halves rounded up.
- Display text ("2.55%") is produced by the screen from the basis points.

## Rationale

Basis points give two decimal places of percentage with an integer, which is what every figure in the requirements needs (0.5%, 10%, 2.55%). An integer stored in the database and sent in JSON needs no conversion, and comparisons are exact.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Floating-point fraction (0.005, 0.1) | Familiar, no factory | 0.1 and 0.005 cannot be stored exactly; comparisons at the boundary can flip | Breaks the no-floating-point rule |
| Whole percent integers | Simple | No 0.5% and no 2.55% | Cannot express the default tolerance or the surplus figure |
| Decimal strings ("0.50") | Exact | Needs parsing at every use; invites float conversion | Pushes the exactness problem into every calculation |
| Parts per million or finer | More precision | Larger numbers, unfamiliar, precision nobody asked for | Basis points already match the requirement |

## Consequences

### Positive

- Exact, repeatable decisions at every boundary.
- One representation in code, JSON and MongoDB.
- The same factory validates stored configuration at the boundary, as ADR-1 does for quantities.

### Negative

- The stored value is not what people read: 50 means 0.5%. Display always needs the conversion, and configuration screens must explain it.
- Configuration written by hand must use basis points, so a wrong factor of 100 is possible; the factory range check and seed data limit the risk.

### Risks

- **Finer percentages needed later.** None exists in the requirements. If needed, it is a data migration contained behind the factory.
- **Rounding disputes.** The two rounding rules are fixed in the design and covered by tests at each boundary, so any change is visible.
