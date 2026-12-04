---
last_updated: 2026-12-04T15:00:00Z
total_decisions: 5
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

### ADR-{n}: {title}
- **Status**: {proposed|accepted|deprecated|superseded}
- **Date**: {YYYY-MM-DD}
- **Bolt**: {bolt-id} ({unit-name})
- **Path**: `bolts/{bolt-id}/adr-{n}-{slug}.md`
- **Summary**: {First sentence from Context}. {First sentence from Decision}.
- **Read when**: {Agent guidance - domain keywords and scenarios when this ADR is relevant}

-->

### ADR-1 (bolt 026): The record carries the override as its own field
- **Status**: proposed
- **Date**: 2026-12-04
- **Bolt**: 026-weighing-session (weighing-session)
- **Path**: `bolts/026-weighing-session/adr-1-the-record-carries-the-override-as-its-own-field.md`
- **Summary**: A supervisor-overridden weighing needs a record, because the completion summary is a read model over the stored records and ADR-4's invariant extends from `WEIGHED` to `OVERRIDDEN`. The record carries the override as its own `override` field and keeps its three-valued `WeightClassification` result, because `UNDER`/`ACCEPTABLE`/`OVER` are measurements of where the weight fell and `OVERRIDDEN` is a decision about how it was accepted.
- **Read when**: Working on the weighing record's shape, the override's result, the `WEIGHING_RESULTS` vocabulary, the `WeightClassification` enum, the completion summary's per-component status, the "all within tolerance" rule, or any bolt that reads or writes an overridden weighing (027 resume, 030 completion screen, 032 supervision reports); the ADR is **proposed** because the choice between a separate field and a fourth result value is the product's

### ADR-4: The record is written before the session says WEIGHED
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 023-weighing-session (weighing-session)
- **Path**: `bolts/023-weighing-session/adr-4-the-record-is-written-before-the-session-says-weighed.md`
- **Summary**: A confirmation writes the immutable weighing record first and the session's `WEIGHED` state second, in two writes rather than one transaction, so a `WEIGHED` component always has a record behind it and a failed write leaves nothing that looks successful. A crash between the two writes leaves an orphan record, which the duplicate check turns into a clear refusal on the next confirmation.
- **Read when**: Working on the weighing record, the confirmation path, the persist-before-report order, the component's `WEIGHED` state, the record's immutability or the protected-model guard; any bolt that writes a record and then updates the session (024 override, 026 completion) or that reads a component's weighed state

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
