---
bolt: 002-weighing-rules
created: 2026-12-03T16:22:00Z
status: accepted
superseded_by:
---

# ADR-2: Derived tolerances and thresholds are rounded by an explicit, asymmetric rule

## Context

The default-tolerance rule is a *recipe*, not a tolerance: it carries a percentage of the target and an
absolute minimum in milligrams. Turning it into an actual tolerance requires rounding, because
`targetMg * percentage / 100` is usually not a whole number of milligrams and a fractional milligram
is neither representable in the integer-milligram model (ADR-1) nor meaningful as a physical tolerance.

Three derived values need a rounding decision, and the three do not obviously want the same rule:

1. **The default tolerance** from the rule's percentage — used to derive the acceptable band.
2. **The approaching threshold** — the reading at or above which the "Approaching" hint appears.
3. **The surplus percentage** — how much was poured past the target, as a percentage of the target.

These three values are not interchangeable:

- The tolerance **opens** the acceptable band. Rounding it the wrong way can make a reading that should
  pass fail, or the reverse.
- The approaching threshold **gates a hint**. FR-21 defines it as "at or above target multiplied by
  (1 minus a configurable percentage, default 10%)". The natural reading of "at or above" is
  inclusive, so the threshold must never be **rounded above** the true value — otherwise a reading
  that is genuinely at the threshold would fail the `>=` comparison and lose the hint.
- The surplus percentage is a **display value** only. It never feeds back into a decision, so its
  rounding can never change a classification, and the natural "round half-up" is appropriate.

Meanwhile D-3 defines the rule's absolute minimum as a *floor*: "percentage with an absolute minimum".
The minimum case (percentage result below the minimum → use the minimum) is stated in story 003, but the
mirror case — the percentage result **above** the minimum — is not stated anywhere. Taking the minimum
would make it a cap rather than a floor, which contradicts the word "minimum".

## Decision

**Rounding is decided per value, by the role the value plays — not by a single house rounding rule.**

1. **Default tolerance from the rule percentage — round half-up**, computed as
   `(targetMg * percentage + 50) / 100` in integer arithmetic.
   The tolerance opens a band symmetrically about the target, so the error is split between the two
   edges rather than biased toward one. Half-up is unbiased in the statistical sense; floor would
   systematically narrow every band by up to 1 mg.

2. **The minimum is a floor — the tolerance is the greater of the two.**
   `toleranceMg = max(roundHalfUp(targetMg * percentage / 100), rule.minimumMg)`.
   This satisfies story 003's stated case identically (a percentage result below the minimum yields the
   minimum) and resolves the unstated mirror case in the only direction consistent with the word
   "minimum" and with "absolute minimum".

3. **The approaching threshold — round down**, computed as
   `floor((targetMg * (100 - approachingPercent)) / 100)`.
   The threshold must never exceed the true value, because FR-21's condition is "at or above the
   threshold" and the threshold is defined as the exact product. Flooring is the only direction that
   keeps the boundary inclusive at every target.

4. **The surplus percentage — round half-up to 2 decimal places**, computed as
   `Math.round((amountMg * 10000) / targetMg) / 100`.
   The ratio is scaled by 10 000 first so the rounding happens once, on an integer division, rather
   than accumulating floating-point error. This value is a display string and is computed *after* the
   classification is known, so it can never affect a decision.

5. **The acceptable band is inclusive at both ends** and the lower bound is **clamped at zero**:
   `minMg = max(0, targetMg - toleranceMg)`, `maxMg = targetMg + toleranceMg`.
   The clamp is applied when the tolerance exceeds the target, where the "symmetric" band would
   otherwise have a negative lower edge — a negative quantity of material is meaningless.

## Rationale

The design's earlier draft implied one uniform rounding rule ("round half-up to whole milligrams")
applied to all derived values. The verification run against the story-005 scenarios showed that
uniformity is wrong in one place:

```
approaching threshold, target 94001 mg, 10%
  true value            = 84600.9 mg
  round half-up         = 84601 mg   -> exceeds the true threshold: a reading at 84601 mg is
                                        genuinely "at or above" 84600.9, but 84601 > 84601 is
                                        false only by accident of the comparison; worse, the
                                        threshold itself now sits above the defined boundary
  round down (chosen)   = 84600 mg   -> never above the true value; boundary stays inclusive
```

Rounding the threshold up is not merely off by a milligram: it moves the *definition* of the boundary.
FR-21 says the hint shows at or above the exact product, so the stored threshold must be at most that
product. Flooring is the only safe direction, and it is conservative in the right way — the only
consequence is that a reading within one milligram below the exact boundary does not show the hint,
which is imperceptible on a scale whose resolution is typically 0.1 g or coarser.

The half-up rule for the tolerance is the opposite case: there, rounding *down* would systematically
narrow every acceptable band by up to 1 mg, biasing every weighing toward "needs more material".
Half-up splits the error across the two band edges and is unbiased across many weighings.

The `max` for the minimum is a genuine gap-filling decision rather than a mechanical rule, because
neither story 003 nor D-3 states the mirror case. `max` is chosen because:
- it makes "absolute minimum" a true floor, which is what the term means;
- it cannot break story 003's stated acceptance criterion — under `min`, the stated case
  (percentage below minimum) would yield the minimum too, so both readings pass the written criteria;
- `min` would make a rule of "2% with an absolute minimum of 5000 mg" cap the tolerance at 5000 mg even
  for a 1 kg target, where 2% is 20 000 mg — a rule whose own percentage is silently ignored, which is
  the kind of surprise an "absolute minimum" is supposed to prevent.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Floor for every derived value | One uniform rule; never overstates a value | Systematically narrows every acceptable band (bias toward "underweight"); the tolerance's error is one-sided | Rounding the tolerance down biases every weighing toward needing more material. Half-up is unbiased and the resulting difference is sub-milligram in practice. |
| Round half-up for every derived value | One uniform rule; matches the surplus rule | Moves the approaching threshold *above* FR-21's defined boundary, changing the meaning of "at or above the threshold" | Directly contradicts FR-21's inclusive boundary. Verified numerically above. |
| Keep fractional-milligram tolerances (floating point) | No rounding needed at all | Violates ADR-1 and NFR-03: a weighing decision would depend on floating-point representation | Rejected by the accepted quantity representation. Not a live option. |
| `min(percentage, minimum)` — the minimum caps the rule | Mirrors the mirror-image reading of "minimum" | A rule's own percentage is silently ignored whenever it exceeds the minimum; "absolute minimum" stops being a floor | Contradicts the term "minimum" and silently discards configuration. |
| Symmetric band with a negative lower bound when tolerance > target | Perfectly symmetric around the target | Produces a negative minimum — a negative quantity of material is meaningless | The lower bound is clamped at zero. Symmetry is preserved whenever the target exceeds the tolerance, which is the realistic case. |

## Consequences

### Positive

- The rounding rule for each value can be justified by the role that value plays, rather than defended
  as a house convention.
- The approaching threshold provably never sits above FR-21's defined boundary, so "at or above the
  threshold" is inclusive at every target, including awkward ones like 94 001 mg.
- The acceptable band is not biased toward "underweight", so the same rule behaves consistently across
  thousands of weighings rather than drifting.
- The absolute minimum behaves as a floor in every case, so a rule's percentage is never silently
  discarded.
- All three decisions are verifiable with a handful of integer examples, and all of them are covered
  by the bolt's test matrix.

### Negative

- There is no single global rounding rule to state once; each derived value carries its own. Future
  contributors must read the design (or this ADR) rather than infer a convention.
- Rounding down the approaching threshold means a reading in a sub-milligram band just below the exact
  boundary does not show the hint. On any realistic scale resolution this is unobservable.
- The `max` for the minimum is a decision the requirements do not state, so it is a place where the
  implemented behaviour is a judgement call rather than a derived fact.

### Risks

- **Risk:** a later bolt introduces a fourth derived value (for example, a "near zone" width or a
  progress percentage) and its author assumes the tolerance's half-up rule applies.
  **Mitigation:** this ADR is indexed in `memory-bank/standards/decision-index.md` with a "read when"
  that names the weighing-rules domain, and the rule is stated per-value rather than per-project so
  each new value must state its own.
- **Risk:** the clamped lower bound makes the band asymmetric when the tolerance exceeds the target
  (target 1000 mg, tolerance 2000 mg → band 0–3000 mg, i.e. 1000 mg below and 2000 mg above).
  **Mitigation:** the clamp is a deliberate, documented consequence of "a negative quantity of
  material is meaningless", and the domain model states the symmetry invariant with its precondition
  (the target exceeds the tolerance). Unit 003's configuration should be validated so that a
  tolerance exceeding its target is reported rather than silently clamped.

## Related

- **Stories**: 003-tolerance-and-acceptable-range, 004-classify-weight, 005-hints-and-surplus
- **Standards**: coding-standards (integer milligrams, unit suffixes), NFR-03
- **Previous ADRs**: ADR-1 (quantity is a branded integer number of milligrams) — this ADR operates
  entirely within that representation and introduces no new numeric type
- **Requirements**: FR-19, FR-20, FR-21; D-3, D-4
