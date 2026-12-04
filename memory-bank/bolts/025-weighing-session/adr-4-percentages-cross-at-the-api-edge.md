---
bolt: 025-weighing-session
created: 2026-12-04T12:05:00Z
status: accepted
superseded_by:
---

# ADR-4: A percentage crosses from the configuration into the kernel at the API's edge, downwards, and never by rounding

## Context

The project has **two** representations of a percentage, and they do not agree:

- The **shared kernel** (unit 001, bolt 002) works in **whole percent**. `createToleranceRule`
  validates `Number.isSafeInteger(input.percentage)`, and `classify(weightMg, target, scale,
  approachingPercent)` refuses anything that is not a whole number from 0 to 100 with
  `INVALID_APPROACHING_PERCENT`. `ToleranceRule.percentage` is documented as "Whole percent of the
  target, zero or more. 2 means 2%."
- The **station configuration** (unit 003, bolt 005) works in **basis points**.
  `DefaultTolerance.percentageBasisPoints` is documented as "Basis points: 50 is 0.5%", and
  `RuleConfiguration.approachingPercentageBasisPoints` as "Basis points: 1000 is 10%". The values
  are validated as whole basis points from 1 to 10 000.

The gap is not academic. The seeded configuration carries `approachingPercentageBasisPoints: 1000`
— 10 %, which happens to be a whole percent — and a default tolerance of
`percentageBasisPoints: 50` — **0.5 %**, which is **not** a whole percent at all.

Bolt 002's own ADR-2 documents the rounding rules for derived percentages, and ADR-2's second,
*proposed* ADR ("Percentages are whole basis points") argues that a percentage should be basis
points throughout, with two decimal places, because "0.5%, 10%, 2.55%" all have to be expressible.
That ADR was never accepted, and the kernel shipped with whole percents. So the two representations
coexist, and somebody has to convert between them.

Bolt 025 is the first bolt to *need* the conversion: it reports the surplus and the hints for a
live reading, and the classifier's hint set is computed from the configured approaching percentage.

The conversion has three questions that the code has to answer:

1. **Which direction?** Basis points → whole percent, or whole percent → basis points?
2. **What happens to a percentage that is not a whole percent?** The kernel cannot hold 12.5 %, so
   the configuration can describe a rule the kernel cannot execute.
3. **Where does the conversion live?** In the shared kernel, in the configuration service, in the
   API's application layer, or in the browser?

There is a fourth, sharper question hiding underneath: **which side is wrong?** A single
representation would remove the whole problem, and the project has already written an ADR arguing
for basis points. Changing the kernel now would touch every caller of `createToleranceRule`,
`classify` and `resolveTolerance`, and would break the accepted ADR-2's rounding rules, which are
written in terms of whole percent (`Math.floor((targetMg * rule.percentage + 50) / 100)`).

## Decision

**A configured percentage is converted once, at the API's edge, in one direction — from basis
points down to the kernel's whole percent — and it is never rounded.**

1. **The direction is downwards: basis points → whole percent.**
   `approachingPercent = approachingPercentageBasisPoints / 100`.
   Basis points are the **finer** unit, so dividing down can only discard precision the kernel
   cannot represent anyway. Converting the other way — multiplying a whole percent up to basis
   points — is lossless but lands on a whole number of basis points that is still a whole percent,
   so it buys nothing and hides the mismatch.

2. **The conversion happens in the API's application layer, at the point where the configuration is
   read.** The shared kernel keeps its whole-percent rule; the configuration service keeps its
   basis-points rule; the API is where the two meet.
   The conversion is a **named, exported function** — `approachingPercentFromBasisPoints` — so the
   rule is stated once, tested once and greppable, rather than being an inline `/ 100` in a
   service method.

3. **A percentage that is not a whole percent is **refused**, never rounded.**
   A configuration of 1 250 basis points is 12.5 %. The kernel cannot execute that rule at all:
   `classify` would throw `INVALID_APPROACHING_PERCENT`. Rounding it to 12 % or 13 % would mean the
   station quietly runs a **different rule** than the supervisor configured, and the rounding would
   be invisible to everybody. Refusing is the honest answer: the configured value is not a rule this
   station can run.
   The refusal happens **where the value is validated** — at the configuration boundary — and the
   application layer reports it rather than substituting a number of its own.

4. **The kernel is not changed.**
   Whole percent stays the kernel's representation. The accepted ADR-2's rounding rules, the
   `ToleranceRule` factory and every existing caller keep their behaviour. Changing the kernel to
   basis points is a **separate decision** with its own migration, its own re-derivation of ADR-2's
   rounding rules, and its own blast radius across units 001, 003, 006, 009 and 011. Bolt 025 does
   not take that decision, and this ADR does not forbid it.

5. **The tolerance and the approaching percentage are different things, and only the latter
   crosses.**
   A component's tolerance is a **recipe** value and the recipe always carries one, so the
   configured default tolerance (`percentageBasisPoints`) is never needed to judge a reading. The
   approaching percentage is a **configuration** value and is the one that has to cross. This is
   worth stating because the two look alike and are easy to confuse: a bolt that resolves the
   tolerance from the configuration is doing something this ADR does not cover.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Convert upwards (whole percent → basis points) and change the kernel to basis points | One representation everywhere; 0.5 % and 2.55 % are both expressible; the "proposed" ADR-2's argument is realised | Touches every caller of `createToleranceRule`, `classify` and `resolveTolerance`; ADR-2's rounding rules are written in whole percent and would have to be re-derived; a breaking change across five units in a bolt whose scope is one story | Correct in the abstract, far too large for this bolt. The kernel change is a separate decision with its own ADR, its own migration and its own tests. This ADR fixes the *interim* boundary, not the destination. |
| Round the percentage to the nearest whole percent | Never fails; simple | Silently runs a rule the supervisor did not configure; 12.5 % becomes 13 % and nobody can see that it happened | A rounding that is invisible is a defect, not a convenience. The kernel already refuses a non-integer for exactly this reason. |
| Truncate (floor) the percentage | Never rounds up, so the hint appears no earlier than configured | Still runs a different rule than configured; 12.5 % becomes 12 % silently | The same objection as rounding. A refusal is more honest than a silent change. |
| Keep two code paths: one for a whole percent, one for a fraction | Handles every value | The kernel cannot hold a fraction, so the fractional path would have to re-implement the hint threshold — a second implementation of the rule the kernel owns | That is the duplication the shared kernel exists to prevent (FR-12: "a single source of truth is what stops the API and the UI from classifying the same reading differently"). |
| Convert in the shared kernel (give it a basis-points overload) | One place | Makes the kernel accept a unit it does not use; the kernel's own rule is whole percent, and ADR-2's rounding is written in that unit; every existing caller would have to be reviewed | The kernel should hold one representation and one rounding rule. The mismatch is between two *layers*, and the layer that adapts is the one that depends on the other — the API. |
| Convert in the configuration service | It already validates the basis points | The configuration service would have to know the kernel's internal unit, and it would have to return a second, differently-united percentage beside the one it stores | The configuration's job is to store and validate what the supervisor configured. The API is what asks the kernel a question. |

## Rationale

- **The direction is chosen so that the lossy step is the one that cannot lose anything.** Basis
  points are finer than whole percent, so dividing down discards only precision the kernel could
  never have used. If the conversion went the other way, it would be lossless but would still not
  make 0.5 % expressible — it would just produce `50`, which the kernel still cannot hold.

- **Refusing is the honest answer to "what if the supervisor configures 12.5 %?"** The kernel cannot
  execute that rule. Reporting 12 % or 13 % would mean the station's behaviour differs from the
  configuration in a way no operator could see. Reporting "this configuration cannot be run" is
  actionable; a silent substitution is not.

- **The API is the right place because it is the layer that depends on both.** The kernel does not
  know the configuration exists. The configuration does not need to know the kernel's internal unit.
  The API, which asks the kernel a question using values it read from the configuration, is the
  only layer where both units are in scope — and it is the layer that already has to translate
  between the two worlds (milligrams from the recipe, whole milligrams to the kernel, a target and
  a tolerance to a `WeighingTarget`).

- **Not changing the kernel keeps the blast radius honest.** This bolt's scope is one story: block
  the overshoot and report the surplus. A kernel representation change would reach units 001, 003,
  006, 009 and 011 and would force ADR-2's rounding rules to be re-derived. That deserves its own
  decision, taken when the whole project is ready for it, not as a side effect of a surplus report.

- **The conversion is named and exported so it is testable and greppable.** An inline `/ 100` in a
  service method is invisible to a reader and untestable in isolation. A named function with a name
  that says what it converts (`approachingPercentFromBasisPoints`) is neither.

## Consequences

### Positive

- The API has **one** place where a configured percentage becomes a kernel percentage, and it is
  named, tested and documented.
- The API and the browser can never disagree about a reading's classification or surplus, because
  the kernel still owns the arithmetic and the conversion changes only the hint threshold's input.
- A configuration the station cannot run is **reported** rather than silently reinterpreted.
- The kernel is untouched, so no existing test, caller or rounding rule changes.

### Negative

- There are still two representations of a percentage in the project. This ADR fixes how they meet;
  it does not make them one.
- A supervisor who configures a fractional whole percent (12.5 %) gets a refusal rather than a
  working station. That is a **behaviour change for such a configuration**, and the configuration
  service's own validation currently allows such a value to be stored — see the risk below.
- The `approachingPercentFromBasisPoints` function is one more thing a future contributor has to
  find. The decision index's "read when" for this ADR is what makes it findable.

### Risks

- **Risk:** bolt 005's configuration validation accepts any whole basis point count from 1 to
  10 000, so a supervisor **can** store 1 250 today, and the station will refuse to run the
  approaching hint for it.
  **Mitigation:** the refusal is explicit and reported at the point of use, so the condition is
  visible rather than mysterious. Tightening the configuration's own validation to reject a
  percentage the kernel cannot hold is a **bolt-005** change; this ADR records the constraint so
  that bolt does it, rather than leaving the two units free to disagree in a second place.

- **Risk:** a later bolt adds a second configured percentage that has to cross the boundary, and
  the author converts it inline, in the other direction, or by rounding.
  **Mitigation:** this ADR is indexed in `memory-bank/standards/decision-index.md` with a "read
  when" that names the station-configuration and weighing-session domains, and the rule is stated
  once — downwards, at the API's edge, never by rounding — so the next author meets the decision
  rather than the symptom.

- **Risk:** the whole-percent representation of the *approaching* percentage and of the *tolerance*
  percentage are the same kind of value but travel differently, and a future author converts the
  wrong one.
  **Mitigation:** decision 5 states the distinction explicitly: the tolerance is a recipe value and
  does not cross; the approaching percentage is a configuration value and does.

## Related

- **Stories**: 009-weighing-session/010-block-overshoot-and-report-surplus (the bolt that needs the
  conversion), 001-weighing-rules/005-hints-and-surplus (the surplus and the hints this bolt
  reports)
- **Standards**: coding-standards (integer quantities, no floating point in decisions), NFR-03,
  NFR-11 (configurability without redeployment), FR-12 (one source of truth for a reading's
  classification)
- **Previous ADRs**: ADR-1 (quantity is a branded integer number of milligrams) — this ADR concerns
  percentages, not quantities, and introduces no new numeric type; ADR-2 (derived tolerances and
  thresholds are rounded by an explicit, asymmetric rule) — this ADR does not change any of ADR-2's
  rounding rules, and it is the reason a percentage that is not a whole percent is refused rather
  than rounded; ADR-3 (the preconditions belong to the attempt) — unrelated to this decision, and
  untouched by it
- **Requirements**: FR-21 (visual hints), FR-28 (overshoot handling), FR-47 (configurable
  thresholds)
