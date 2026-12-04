---
bolt: 022-weighing-session
created: 2026-12-04T10:20:00Z
status: accepted
superseded_by:
---

# ADR-3: The preconditions belong to the attempt, not to the component

## Context

Bolt 022 adds the three preconditions of a weighing to the `WeighingSession` aggregate: the
dyestuff identity (FR-08), the lot (FR-09) and the container (FR-10). The weighing session already
had a rule for what happens to a component's working state when the operator switches away from it:
the live measurement is **reset**, because "a reading is only ever about the chemical it was taken
for" (bolt 020's invariant 5).

The preconditions raise the same question again, and the story answers it directly. Story 003's
edge case reads:

| Scenario | Expected Behavior |
|----------|-------------------|
| Verified identity then switch component | Verification resets |

That one line forces a choice that several later bolts will live with:

- **Per attempt** — the preconditions are reset by `selectComponent`, exactly as the live
  measurement is. Coming back to a component means re-verifying it.
- **Per component** — the preconditions live on the component and survive a switch away from it.
  Coming back to a component finds its verification still in place.

The choice matters because the preconditions are what the confirmation gate asks about, and the
gate is what decides whether a weighing may be recorded. Bolt 023 writes the weighing record from
the session's state, bolt 024 adds the supervisor override on top of it, bolt 025 adds the overshoot
handling, and the UI bolt 029 shows the header. All of them read this state.

There is also a question of **where** the preconditions live. They could sit inside the component
document in the session, or in a separate precondition store keyed by chemical id.

## Decision

The preconditions are **per attempt**. They live **inside the component** of the session, and
`selectComponent` **resets** them for the component the operator moves away from, beside the reset
of the live measurement.

- A verification is evidence about a specific attempt at a specific physical bag of material. It is
  established for that attempt and it does not outlive it.
- The reset is part of `selectComponent` itself, so there is no path that changes the active
  component without resetting the preconditions.
- The preconditions are stored **inside the component document** in the session's `components` JSON.
  There is no separate precondition store and no second Prisma model.

## Rationale

The story says "verification resets", without qualification. A per-component reading would have had
to say "the identity of the component you are no longer on resets", which is a much more specific
claim than the story makes.

The physical argument points the same way. A verification is the operator's evidence that *the
material in front of them* is the chemical the recipe asked for. Between two visits to a component
the operator may have set the bag down, moved to another component, and come back to a bag that
somebody else has moved. The evidence was about that moment. A per-component rule would let the
operator confirm a weighing on the strength of a scan made minutes ago, for material they may no
longer be looking at.

Keeping the preconditions inside the component document is what makes the reset **atomic** with the
active component. The session is one MongoDB document; the component's preconditions and the
session's active id are written together, so they can never disagree. A separate precondition store
would need its own consistency rules and its own window in which the preconditions belong to a
different component than the active one — a window in which a confirmation could be judged against
facts belonging to another chemical.

The alternative — keeping the preconditions across a switch — was rejected because it makes the
station remember evidence about material the operator has stopped looking at, which is exactly the
mistake the whole confirm gate exists to prevent.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Per-component preconditions that survive a switch away | The operator does not re-scan when they come back to a component | A verification outlives the attempt it was made for, and can be applied to material that has been moved | The story says the verification resets; the physical argument agrees |
| Per-attempt preconditions stored in a separate precondition store, keyed by chemical id | The session document stays as it was | Two stores to keep in step; a window in which the preconditions belong to a different component than the active one; a second Prisma model for facts that have no life outside their component | The preconditions have no life outside their component, so they belong in the component document |
| Preconditions stored on the session as a whole, not per component | The simplest shape | A component's identity would then say something about every other component; switching components would have to clear every component's state | A component's identity is about that component and no other |

## Consequences

### Positive

- The confirmation gate judges facts that are about the attempt being confirmed, and nothing else.
- The reset cannot be forgotten: it is inside `selectComponent`, the only way to change the active
  component.
- The session remains one document. The Prisma model does not change, and there is no second write
  that could fail on its own.
- A later bolt that adds a rule about the preconditions — the record (023), the override (024) —
  reads one place.

### Negative

- The operator has to re-scan the dyestuff and re-confirm the lot and container after every switch
  away from a component. That is more work than the per-component rule would ask of them.
- The UI must show the preconditions as *not yet established* after a switch, or the operator will
  be told to scan something they have already scanned and will not understand why the Confirm key
  is disabled.

### Risks

- **The operator finds the re-scan annoying and works around it.** Mitigation: the UI shows the
  precondition state and the reason it is missing, so the re-scan is a visible step rather than a
  mystery. The choice is a deliberate trade: a station that is slightly slower is better than one
  that confirms a weighing on stale evidence.
- **A bolt that adds a per-component fact later might be tempted to store it outside the
  component document.** Mitigation: the aggregate is the boundary; a fact that belongs to a
  component belongs in the component document, and the review of the later bolt's model should say
  so.

## Related

- **Stories**: 003-verify-dyestuff-identity (the edge case that forces the decision),
  004-confirm-lot-and-container, 005-enforce-automatic-scale, 006-gate-confirmation
- **Standards**: coding standards (the session aggregate owns the rules that must hold together);
  data-stack standard (one document per session; quantities are whole milligrams). This ADR is the
  detailed record of how the preconditions are stored; it does not change them.
- **Previous ADRs**: ADR-1 (the quantity brand) — the preconditions' tare is a whole number of
  milligrams, like every other quantity.
