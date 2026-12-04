---
last_updated: 2026-12-04T18:10:00Z
total_decisions: 8
---

# Decision Index

This index tracks all Architecture Decision Records (ADRs) created during Construction bolts.
Use this to find relevant prior decisions when working on related features.

## How to Use

**For Agents**: Scan the "Read when" fields below to identify decisions relevant to your current task. Before implementing new features, check if existing ADRs constrain or guide your approach. Load the full ADR for matching entries.

**For Humans**: Browse decisions chronologically or search for keywords. Each entry links to the full ADR with complete context, alternatives considered, and consequences.

---

## Decisions

<!-- Entries are appended below in reverse chronological order (newest first) -->
<!-- Format for each entry:

-->

-->

### ADR-5: The interrupted attempt ends with the browser
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 027-weighing-session (weighing-session)
- **Path**: `bolts/027-weighing-session/adr-5-the-interrupted-attempt-ends-with-the-browser.md`
- **Summary**: A resume is a quit of the interrupted attempt followed by a re-selection of the same component, so the live measurement and the three preconditions are cleared and the component stays active. The attempt ends with the browser because ADR-3's evidence argument applies more strongly after an interruption than after a component switch, and because a handover would otherwise let one operator confirm on another operator's evidence.
- **Read when**: Working on the resume of an interrupted session, the handover of a batch to another operator, the reset of a component's preconditions or live measurement, or any bolt that decides what survives an interruption (025 overshoot, 026 completion, 029 UI header); adding a field to the session's component document

### ADR-2 (bolt 026): The result vocabulary of an overridden record is the measurement, not the decision
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 026-weighing-session (weighing-session)
- **Path**: `bolts/026-weighing-session/adr-2-the-result-vocabulary-of-an-overridden-record.md`
- **Summary**: ADR-4 of bolt 023 said in its "Next bolts" section that the override writes a record "with a result of `OVERRIDDEN`", which cannot be true of the shared kernel's three-valued `WeightClassification`. ADR-4's **order** — record first, session second, answer third — stands untouched; only the **vocabulary** is amended: an overridden weighing's record keeps a `result` that is the measurement (`UNDER` or `OVER`) and carries the decision in a separate `override` field.
- **Read when**: Working on ADR-4 of bolt 023, the weighing record's result, the `WEIGHING_RESULTS` vocabulary, the `WeightClassification` enum, the `override` field, or any bolt that writes a record for an overridden weighing (027 resume, 030 completion screen, 032 supervision reports); read ADR-2 alongside ADR-4 — ADR-4 owns the order and ADR-2 owns the vocabulary

### ADR-1 (bolt 026): The record carries the override as its own field
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 026-weighing-session (weighing-session)
- **Path**: `bolts/026-weighing-session/adr-1-the-record-carries-the-override-as-its-own-field.md`
- **Summary**: A supervisor-overridden weighing needs a record, because the completion summary is a read model over the stored records and ADR-4's invariant extends from `WEIGHED` to `OVERRIDDEN`. The record carries the override as its own `override` field and keeps its three-valued `WeightClassification` result, because `UNDER`/`ACCEPTABLE`/`OVER` are measurements of where the weight fell and `OVERRIDDEN` is a decision about how it was accepted.
- **Read when**: Working on the weighing record's shape, the override's result, the `WEIGHING_RESULTS` vocabulary, the `WeightClassification` enum, the completion summary's per-component status, the "all within tolerance" rule, or any bolt that reads or writes an overridden weighing (027 resume, 030 completion screen, 032 supervision reports); the choice between a separate field and a fourth result value was put to the product and **accepted** on 2026-12-04 in favour of the separate field

### ADR-4: A percentage crosses from the configuration into the kernel at the API's edge, downwards, and never by rounding
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 025-weighing-session (weighing-session)
- **Path**: `bolts/025-weighing-session/adr-4-percentages-cross-at-the-api-edge.md`
- **Summary**: The shared kernel works in whole percent and the station configuration works in basis points, so a configured percentage is converted once at the API's edge, downwards (basis points divided by 100), and never by rounding. A configured percentage that is not a whole number of percent is refused rather than reinterpreted, because the kernel cannot execute that rule and a silent rounding would run a different one.
- **Read when**: Working with a configured percentage, the approaching threshold or hint, the default tolerance, or the surplus; implementing units 003 (station configuration), 006 (device integration), 009 (weighing session) or 011 (UI) that read a percentage from the configuration; adding a new configured percentage that has to reach the shared kernel

### ADR-4: The record is written before the session says WEIGHED
- **Status**: accepted (its result vocabulary is **amended by ADR-2 of bolt 026**; its order is not)
- **Date**: 2026-12-04
- **Bolt**: 023-weighing-session (weighing-session)
- **Path**: `bolts/023-weighing-session/adr-4-the-record-is-written-before-the-session-says-weighed.md`
- **Summary**: A confirmation writes the immutable weighing record first and the session's `WEIGHED` state second, in two writes rather than one transaction, so a `WEIGHED` component always has a record behind it and a failed write leaves nothing that looks successful. A crash between the two writes leaves an orphan record, which the duplicate check turns into a clear refusal on the next confirmation.
- **Read when**: Working on the weighing record, the confirmation path, the persist-before-report order, the component's `WEIGHED` state, the record's immutability or the protected-model guard; any bolt that writes a record and then updates the session (024 override, 026 completion) or that reads a component's weighed state — read **ADR-2 of bolt 026** with it, which amends the vocabulary of an overridden record's `result`

### ADR-3: The preconditions belong to the attempt, not to the component
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 022-weighing-session (weighing-session)
- **Path**: `bolts/022-weighing-session/adr-3-preconditions-belong-to-the-attempt.md`
- **Summary**: The identity, lot and container preconditions are evidence about one attempt at one bag of material, so they are reset when the operator switches components, exactly as the live measurement is. They are stored inside the component document of the session, so they can never belong to a different component than the active one.
- **Read when**: Working on the weighing session aggregate, the precondition state, the identity/lot/container confirmations, the confirm gate, or any bolt that reads or writes a component's confirmation state (023 record, 024 override, 025 overshoot, 029 UI header); adding a field to the session's component document

### ADR-2: Derived tolerances and thresholds are rounded by an explicit, asymmetric rule
- **Status**: accepted
- **Date**: 2026-12-03
- **Bolt**: 002-weighing-rules (weighing-rules)
- **Path**: `bolts/002-weighing-rules/adr-2-tolerance-derivation-and-rounding.md`
- **Summary**: The default-tolerance rule is a recipe, not a tolerance, so turning it into one requires rounding a usually non-integral percentage. Rounding is decided per value, by the role that value plays, rather than by one uniform house rule.
- **Read when**: Working on tolerance derivation, acceptable-range calculation, scale-specific evaluation, approaching/threshold logic, surplus percentages, or any new derived quantity in the weighing-rules kernel; implementing units 003 (station configuration), 009 (weighing session) or 011 (UI) that resolve tolerances or thresholds

### ADR-1: Quantity is a branded integer number of milligrams
- **Status**: accepted
- **Date**: 2026-12-01
- **Bolt**: 001-weighing-rules (weighing-rules)
- **Path**: `bolts/001-weighing-rules/adr-1-quantity-representation.md`
- **Summary**: Every unit handles weights, and three constraints apply: no floating point for quantities, quantities cross boundaries constantly, and unit mix-ups are a real hazard. A quantity is a whole number of milligrams held as a plain JavaScript number, marked with a compile-time brand so that only values that passed validation can be used as a Quantity.
- **Read when**: Working with any weight, tolerance, threshold or percentage-of-target value; adding a new numeric type or field that carries a unit; touching quantity conversion, formatting, validation or the shared-types package
