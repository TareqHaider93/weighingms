---
last_updated: 2026-12-04T12:05:00Z
total_decisions: 4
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

### ADR-4: A percentage crosses from the configuration into the kernel at the API's edge, downwards, and never by rounding
- **Status**: accepted
- **Date**: 2026-12-04
- **Bolt**: 025-weighing-session (weighing-session)
- **Path**: `bolts/025-weighing-session/adr-4-percentages-cross-at-the-api-edge.md`
- **Summary**: The shared kernel works in whole percent and the station configuration works in basis points, so a configured percentage is converted once at the API's edge, downwards (basis points divided by 100), and never by rounding. A configured percentage that is not a whole number of percent is refused rather than reinterpreted, because the kernel cannot execute that rule and a silent rounding would run a different one.
- **Read when**: Working with a configured percentage, the approaching threshold or hint, the default tolerance, or the surplus; implementing units 003 (station configuration), 006 (device integration), 009 (weighing session) or 011 (UI) that read a percentage from the configuration; adding a new configured percentage that has to reach the shared kernel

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
