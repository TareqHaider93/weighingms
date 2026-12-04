---
stage: model
bolt: 025-weighing-session
created: 2026-12-04T11:10:00Z
---

## Static Model: weighing-session (bolt 025: overshoot blocked, surplus reported)

Stories covered by this bolt: **010-block-overshoot-and-report-surplus**.

This bolt **extends** the aggregate and the gate that bolts 020 and 022 built. It does not build a
second aggregate and it does not build a second gate. The `WeighingSession` aggregate root, its
`SessionComponent` members, the `SessionRepository` and the confirmation gate all stay where they
are; this bolt adds the **overshoot evaluation** to the gate module and the **surplus report** that
the browser reads.

The model below is deliberately narrow. The weighing record, the supervisor override, the quit, the
completion and the resume belong to bolts 023, 024, 026 and 027, and they will extend this same
model.

### Entities

- **WeighingSession** (aggregate root, extended by this bolt): *Properties*: the bolt-020 and bolt-022
  properties — `sessionId`, `batchId`, `operatorId`, `operatorName`, `startedAt`, `status`,
  `components`, `activeChemicalId`, `measurement`, `preconditions` and `gate` — **unchanged by this
  bolt**. *Business Rules*:
  - Every rule bolts 020 and 022 stated still holds. This bolt **adds** a rule; it never relaxes one.
  - **New**: an overshoot is a **fact about a reading**, not a state of the session. The station does
    not record that a component was over-dosed, because the operator can remove material and bring the
    reading back into range. A recorded overshoot would be a fact that can stop being true.
  - **New**: an overshoot is a fact about **one** component. It never touches another component's
    target, its tolerance or its state. The reason is structural rather than a promise: the overshoot
    is computed from the **active** component's target and the live reading, and nothing about it is
    written anywhere.

### Value Objects

- **OvershootState**: *Properties*: `isOvershooting`, `classification`, `surplus`, `targetMg`,
  `netMg`, `message`. *Constraints*:
  - `isOvershooting` is true exactly when `classification` is `OVER`. It is not a second opinion:
    it is the same fact named for the operator's question ("is this an overshoot?").
  - `surplus` is present exactly when the reading is `OVER`, and it is the **shared kernel's own
    `Surplus`** — never a number this module computes. The kernel owns the arithmetic (bolt 002), so
    the API and the browser can never disagree about how much was poured past the target.
  - `surplus` is **absent** for `UNDER` and for `ACCEPTABLE`, rather than zero. "No surplus" and "a
    surplus of nothing" are different statements, and only the first is true.
  - `targetMg` is the target the surplus is a percentage of. It is reported so the browser can show
    the target the surplus belongs to, and so the operator can see that the surplus is relative to
    **this** component.
  - `netMg` is the reading the state was computed from, in whole milligrams. It is reported so the
    operator can tell a stale surplus from a current one.
- **SurplusReport**: *Properties*: `state` (`OvershootState`), `targetMg`, `toleranceMg`,
  `minMg`, `maxMg`, `scaleId`, `scaleName`. *Constraints*:
  - The band (`minMg`, `maxMg`) is the **inclusive** acceptable range of the active component, derived
    by the shared kernel's `acceptableRange`. The browser draws the band, so the server states it
    rather than letting the browser re-derive it.
  - `toleranceMg` is the component's own tolerance from the recipe, in whole milligrams. It is
    reported so the operator can see how wide the window was, not only how far past it the weight is.
  - The report is **about the active component only**. It carries no other component's target,
    because an overshoot changes no other component's target.

### Aggregates

- **WeighingSession**: *Members*: the session itself and its `SessionComponent`s. *Invariants*:
  1. At most one component is `ACTIVE`. *(bolt 020)*
  2. The component list is exactly the batch's recipe, in recipe order, and never changes while the
     session is open. *(bolt 020)*
  3. A session is bound to one batch and one operator. *(bolt 020)*
  4. A component that is `WEIGHED` or `OVERRIDDEN` is never selected again. *(bolt 020)*
  5. The live measurement belongs to the active component, and is reset when the active component
     changes. *(bolt 020)*
  6. The suggestion is always the first pending component in recipe order. *(bolt 020)*
  7. The preconditions of a component are reset when the operator switches away from it and back.
     *(bolt 022, ADR-3)*
  8. A component may only be verified against the component that is **active**. *(bolt 022)*
  9. The confirmed container of a component carries the tare that applies to that component's
     readings. *(bolt 022)*
  10. A confirmation is accepted only when the gate reports no reason. *(bolt 022)*
  11. **New**: an overshoot is judged against the **active** component's target and tolerance, and
      against no other. An overshoot of Yellow RGB says nothing about Soda Ash, and it changes
      nothing about it.
  12. **New**: the surplus is **derived**, never stored. It is recomputed from the live reading every
      time it is asked for, so it can never disagree with the reading it was derived from. A surplus
      stored on the component would survive the removal that brought the weight back into range, and
      the operator would be told they had overshot when they had not.
  13. **New**: an overshoot **blocks** the normal confirmation and offers nothing else. It does not
      recalculate, compensate, adjust or cancel anything. The recovery policy beyond blocking is
      decided at workbook Step 24 (D-13) and is **not** part of this bolt (see the assumption below).

### Domain Events

- **OvershootDetected**: *Trigger*: the live reading of the active component is above the upper edge
  of its acceptable band. *Payload*: `sessionId`, `chemicalId`, `netMg`, `targetMg`,
  `amountMg`, `percentOfTarget`. *Nothing is written*: the event is what the operator is told, not a
  record of a decision.
- **OvershootCleared**: *Trigger*: the live reading returns into the acceptable band after material
  has been removed. *Payload*: `sessionId`, `chemicalId`, `netMg`. *Nothing is written*, for the same
  reason: the station never recorded that the component was over-dosed, so there is nothing to clear.

  *Recorded as a review point:* the two events above are **named** here so the vocabulary exists when
  a later bolt wants to record them. This bolt emits neither as an audit event, because the audit
  vocabulary is `OVERRIDE`, `ABANDON`, `REPRINT` and `CALIBRATION_BLOCK`, and a reading that happens
  to be high is not an exceptional action — it is a thing the operator is about to fix. See the
  technical design's decision 6.

### Domain Services

- **OvershootEvaluator**: *Operations*: judge a live reading against the active component; report the
  surplus; report the band. *Dependencies*: the shared kernel's classifier, the target and the surplus
  functions. *Rules*:
  - The reading is judged against the **active** component's target and tolerance, on the scale the
    rule selects for that component, exactly as the confirmation gate judges it. The two must never
    disagree: the same reading must not be `OVER` to the gate and `ACCEPTABLE` to the surplus panel.
    Therefore the evaluation is **one function** shared by both, not two implementations of the same
    band.
  - The surplus is the **shared kernel's** `Surplus`, produced by the kernel's own `classify`. This
    service never computes an amount or a percentage itself.
  - A reading that is not `OVER` has **no surplus**. The report says so by leaving the surplus
    absent, not by reporting zero.
  - A reading that returns into the band after removal is `ACCEPTABLE` again, with no surplus. The
    edge case of the story is met by the derivation: there is nothing stored to go stale.
  - The service **writes nothing**. The report is a value, and the browser may ask for it as often as
    the scale streams a reading.
  - The service **never** proposes a recovery. It reports what is, and it stops.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods* — **unchanged** from bolts 020 and
  022: `findOpenByBatchId(batchId)`, `findById(sessionId)`, `save(session)`.
  - **Unchanged**: this bolt adds **no** stored field. The overshoot is derived, so the repository
    neither grows a column nor has to validate a new stored state. The `components` JSON column and
    the Prisma model are exactly as bolt 022 left them.

### Ubiquitous Language

- **Overshoot**: the reading is above the upper edge of the acceptable band. It is a description of
  a reading, not a state of the session.
- **Surplus**: how much was poured past the target — the amount in whole milligrams and the amount as
  a percentage of the target. It is the **shared kernel's** `Surplus`, and it exists only while the
  reading is above the band.
- **Block**: the normal confirmation is unavailable while the reading is over the band. Blocking is
  the whole of this bolt's response.
- **Recovery**: what happens after the operator has been told about the overshoot — compensation,
  recalculation, or anything else. **Not decided** (D-13, workbook Step 24) and **not built** here.
- **Recalculation**: changing another component's target because one component was over-dosed. The
  mockup's surplus panel shows it; this bolt **does not** do it (UQ-1, out of scope).
- **Live weight**: the reading the scale is showing now. The surplus is computed from it, so the
  surplus changes as the weight changes and is never fixed text.

### Coverage of the Stories

- **010-block-overshoot-and-report-surplus**
  - "Yellow RGB at 96.4 g → the surplus +2.4 g (+2.55%) is reported and confirmation is unavailable":
    `OvershootEvaluator` produces the kernel's `Surplus` for the 96.4 g reading (2 400 mg, 2.55 %),
    and the gate's existing `WEIGHT_OUT_OF_TOLERANCE` reason makes the confirmation unavailable.
  - "an overshoot → no other component's target changes": invariant 11, and the fact that the
    evaluator is given the active component alone. No operation anywhere in this bolt writes a
    component's target, and the report carries no other component's target.
  - "the surplus values are computed from the live weight, not fixed text": invariant 12 and the
    kernel's own arithmetic. The report is recomputed from the reading on every request.
  - *Edge* "the weight returns into range after removal → the result returns to ACCEPTABLE": the
    report is derived, so the next reading that is inside the band yields `ACCEPTABLE` with no
    surplus. Nothing had to be reset, because nothing was stored.

### The assumption this bolt records

**D-13 is a follow-up, not a part of this bolt.** The story's Technical Notes say the recovery
policy beyond blocking "is decided at workbook Step 24 and extends this story then (D-13)", and the
story's Out of Scope says "Proportional recalculation (open, UQ-1)". The `ui-analysis` agrees:
"**Overshoot | Static recalculation panel | D-13: policy open until Step 24 | Do not copy; show
surplus only until Step 24**".

The assumption this bolt makes explicit is therefore:

1. **This bolt blocks and reports. It does not recover.** The only three things an overshoot offers
   are the ones the story names — Re-tare, Quit and Supervisor override — and **all three of them
   belong to other bolts**: Re-tare is the scale unit's tare command (FR-18, bolt 015), Quit is
   bolt 023's `009-quit-component` and Supervisor override is bolt 024's `008-supervisor-override`.
   This bolt therefore adds **no** new action and **no** new route that changes the session.
2. **No other component's target is touched, now or later.** The prohibition is not "until Step 24"
   — the recalculation *policy* is open until Step 24, but the acceptance criterion "no remaining
   component's target changes automatically" holds in this bolt and is enforced structurally.
3. **The overshoot is not recorded.** An overshoot that the operator fixes by removing material
   leaves no trace. That is deliberate: a record of an over-dose would be a fact that can stop being
   true, and the weighing record (bolt 023) is the record of what was *weighed*.

### Points for Your Review

1. **The surplus is derived, not stored.** The alternative — a `surplus` field on the component,
   written when the reading goes over — was rejected for the reason the story's edge case names:
   "weight returns into range after removal → result returns to ACCEPTABLE". A stored surplus would
   have to be actively cleared, and a missed clear would leave the operator staring at "+2.4 g" for a
   reading that is now on the target. Deriving it makes the edge case true by construction, and it is
   the same pattern bolt 022 used for the gate.
2. **The report is a separate query from the gate.** The gate answers "may this weighing be
   confirmed?" and is asked without a reading most of the time; the overshoot report answers "how much
   too much is it right now?" and is asked with **every** streamed reading. They share the reading
   judgement, so they cannot disagree, but they answer different questions and the browser asks them
   at different rates.
3. **The overshoot adds no route that changes the session.** It is a query, like the gate. The
   actions an overshoot offers (Re-tare, Quit, Supervisor override) are other bolts' work, and this
   bolt does not pretend to offer them.
4. **The band is stated by the server.** The report carries `minMg` and `maxMg` so the browser draws
   the same band the server judged against, rather than re-deriving it from the target and tolerance.
5. **The percent and basis-point boundary.** The shared kernel's classifier takes the approaching
   percentage as a **whole percent** (bolt 002's `ToleranceRule` does the same), while the station
   configuration stores it in **basis points** (bolt 005: 1 000 is 10 %). The conversion is made
   **once**, at the API's boundary, and it is made **in the direction that loses nothing**: the
   configuration's basis points are divided down to the kernel's whole percent, and a percentage that
   is not a whole number of percent is refused by the configuration rather than rounded into a
   different rule. The details are in the technical design, decision 7.
6. **The default 0.5 % tolerance never crosses the boundary in this bolt.** The active component's
   tolerance is the **recipe's** tolerance — the recipe always carries one — so the configured default
   tolerance (`percentageBasisPoints`) is never needed to judge an overshoot. This is the same
   observation bolt 022 made, and it is why the only conversion this bolt performs is the approaching
   percentage's.
7. **No ADR is proposed.** The decisions here — the surplus being derived, the report being a query,
   the band being stated by the server — follow the patterns bolts 020 and 022 established, and
   ADR-1 (the quantity brand), ADR-2 (the rounding rule) and ADR-3 (the preconditions belong to the
   attempt) constrain the model and are honoured. The basis-point boundary is a **known cross-unit
   issue** with an existing precedent in the code (the scale unit's own approaching percent), and it
   is documented in the technical design rather than settled by an ADR, because the decision it
   needs — what the API does with a percentage that is not a whole percent — is a bolt-005 concern.
