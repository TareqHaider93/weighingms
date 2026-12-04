---
stage: model
bolt: 026-weighing-session
created: 2026-12-04T14:00:00Z
---

## Static Model: weighing-session (bolt 026: batch completion and the completion summary)

Stories covered by this bolt: **011-complete-batch** and **012-completion-summary-and-review**.

This bolt **extends** the aggregate bolt 020 built and bolts 022, 023 and 024 extended. It does not
build a second one. The `WeighingSession` aggregate root, its `SessionComponent` members, the
confirmation gate, the weighing record and the session repository stay where they are. This bolt adds
three things: the **completion** of a session, the **summary** as a read model over the stored
records, and the **orchestration** of the write-back and the print that follow a completion.

The model below answers two questions: *when may a batch be completed, and what does the operator see
when they open it again?*

## The gap this bolt finds and how it is answered

Bolt 023 wrote the immutable weighing record for a **confirmed** weighing. Bolt 024 wrote the
supervisor override onto the **component** — and ADR-4 of bolt 023 said that bolt 024 "writes a
record with a result of `OVERRIDDEN`". It did not: the override wrote no record at all.

That gap lands directly on this bolt, and it is worth being precise about why:

- The record's `result` uses the shared kernel's `WeightClassification`, which has exactly three
  values: `UNDER`, `ACCEPTABLE`, `OVER`. Those are **measurements** — statements about where the
  weight fell relative to the band.
- `OVERRIDDEN` is a **decision** — a statement about how the weighing was accepted, not about where
  the weight fell. A weight can be overridden and be `UNDER` at the same time; bolt 024's own
  outcome reports the real classification (`UNDER`) *and* the result (`OVERRIDDEN`).
- So a fourth value in `WeightClassification` would be wrong: it would make the kernel say that a
  weight can be "overridden" in the sense of "it fell outside the band in an unnamed direction", and
  the classifier — which compares a reading against a target and a tolerance — has no such notion.

The shape this bolt proposes, and implements, is therefore:

- **The record keeps its measurement.** `result` stays one of the three `WeightClassification`
  values. Nothing in the shared kernel changes.
- **The record gains an `override` field** — the supervisor's authorisation: `supervisorId`,
  `supervisorName`, `reason` and `authorizedAt`. It is `null` for a weighing that was accepted on
  its weight.
- **A record with an `override` is an overridden record.** The summary reads the override's presence
  as the component's final status `OVERRIDDEN`, and the ticket's status line names the override —
  which is exactly what `TicketSummary.override` and `statusLineFor` already expect.

The authorisation carries **only what the record does not already say**: who authorised the
weighing, why and when. The authorised reading is on the record already, as `actualMg`, and the
reading's classification is its `result` — carrying either of them inside the authorisation as well
would put the same fact in two places, and two places that could disagree. (The **session's** own
copy of the authorisation does keep `netMg`, because on the session it is the only statement of what
was authorised; on the record it is not.)

This was a **product decision**, and it was **put to the product and answered on 2026-12-04**: the
requirements (FR-26, D-7, the unit brief's `WeighingRecord` attribute list) say "an OVERRIDDEN
record" with "the supervisor, reason and time" and a `WeighingRecord` attribute called `override`, so
the *intent* is a record for an overridden weighing. The *shape* was not stated anywhere, and the
two shapes on the table were not the same thing:

- **(a) A separate `override` field on the record** — what this bolt implements and what the product
  chose. The measurement and the decision are two facts on one record. The `result` vocabulary is
  untouched, and the shared kernel is untouched.
- **(b) A fourth `WEIGHING_RESULTS` value `OVERRIDDEN`** — what ADR-4's wording suggested. It would
  mean the result field stops being a measurement, and the classification of an overridden weighing
  (`UNDER` or `OVER`) would have to be lost or moved to another field — because the ticket and the
  summary both need to say "the material was short", and `OVERRIDDEN` alone does not say it.

The bolt takes (a), and the product **confirmed** it on 2026-12-04. ADR-1 records the decision and ADR-2
of the same bolt amends ADR-4's wording about the result vocabulary, so the memory bank does not
contradict itself: ADR-4 still owns the **order** of the two writes, and ADR-2 owns the **vocabulary**.

### Entities

- **WeighingSession** (aggregate root, extended by this bolt): *Properties*: `sessionId`, `batchId`,
  `operatorId`, `operatorName`, `startedAt`, `status`, `components`, `activeChemicalId`,
  `measurement` — all unchanged — plus, **new in this bolt**, `completedAt`: the moment the batch was
  completed, or null while it has not been completed.
  *Business Rules*:
  - Every rule bolt 020, 022, 023 and 024 stated still holds. This bolt **adds** rules; it never
    relaxes one.
  - **New**: a session's status becomes `COMPLETED` only through the completion operation, and only
    when every component of the recipe is finished.
  - **New**: a completed session is never completed a second time. The completion is idempotent in
    the domain: the second attempt returns the same completed session and changes nothing.
  - **New**: `completedAt` is set **together with** the status, never before and never after.
- **SessionComponent** (entity inside the session): *Properties*: unchanged by this bolt. The
  component already carries `state`, `recordId` and `override`.
  *Business Rules*:
  - **New**: a component is **finished** when its state is `WEIGHED` or `OVERRIDDEN`. A component
    that is `PENDING` or `ACTIVE` is not finished, and the batch cannot be completed while one is
    not.
  - **New**: a finished component **always has a weighing record**. This is the invariant ADR-4
    stated for `WEIGHED` and this bolt extends it to `OVERRIDDEN`: a component that was finished on a
    supervisor's judgement has a record too, and that record carries the authorisation. Without
    this, an overridden component would be invisible to the summary, which reads the stored records.

- **WeighingRecord** (entity, bolt 023's, extended by this bolt): *Properties*: bolt 023's fields —
  `recordId`, `sessionId`, `batchId`, `recipeId`, `recipeName`, `chemicalId`, `chemicalName`,
  `targetMg`, `actualMg`, `toleranceMinMg`, `toleranceMaxMg`, `scaleId`, `scaleName`, `result`,
  `lot`, `containerId`, `containerTag`, `tareMg`, `operatorId`, `operatorName`, `confirmedAt`,
  `correctsRecordId` — plus, **new in this bolt**, `override`: the supervisor's authorisation, or
  null when the weighing was accepted on its weight.
  *Business Rules*:
  - The record is **immutable**. The override is part of the snapshot and is never edited: a
    correction is a **new** record that names the original, exactly as bolt 023's rule says.
  - The `result` is a **measurement** and stays one of the three `WeightClassification` values. This
    bolt does **not** add a fourth value and does **not** change the shared kernel.
  - The `override` is present exactly when the weighing was accepted on a supervisor's judgement. A
    record with an override is never `ACCEPTABLE`: an out-of-tolerance weighing was not acceptable,
    it was overridden.

### Value Objects

- **SessionCompletion**: *Properties*: `sessionId`, `batchId`, `completedAt`.
  *Constraints*: the moment is an ISO timestamp. It is written **once**: a completion that happens
  twice carries the same moment, so the summary's elapsed time does not change under the operator's
  feet.
- **CompletionRefusal**: the closed set of the reasons a completion can be refused:
  - `SESSION_NOT_COMPLETABLE` — the session still has a component that is `PENDING` or `ACTIVE`. The
    details carry **which** components are outstanding, so the operator can see what is left rather
    than being told "not yet".
  - `SESSION_ALREADY_COMPLETED` — the session is already `COMPLETED`. This is not a failure in the
    ordinary sense: the operator may press the button twice. The answer is the completed session.
  *Constraints*: it is one of the two. Every refusal leaves the session exactly as it was.
- **SummaryComponent**: *Properties*: `chemicalId`, `name`, `kind`, `sequence`, `targetMg`,
  `actualMg`, `status`, `override`.
  *Constraints*:
  - `targetMg` and `actualMg` are whole numbers of milligrams (ADR-1). The target comes from the
    record's snapshot, so it is the target of the moment, not the recipe's target of today.
  - `actualMg` is never null for a finished component: a finished component has a record, and a
    record has an actual.
  - `status` is `WEIGHED` or `OVERRIDDEN`. A component that is not finished is not in the summary:
    the summary is of a **finished** batch.
  - `override` is null for a component that was accepted on its weight, and carries the supervisor,
    the reason and the time otherwise.
- **CompletionSummary**: *Properties*: `batchId`, `sessionId`, `recipeId`, `recipeName`, `components`,
  `totalDispensedMg`, `startedAt`, `completedAt`, `elapsedMs`, `operatorId`, `operatorName`,
  `overrides`, `allWithinTolerance`, `writebackState`, `writebackConfirmedAt`, `writebackFailureReason`,
  `printState`.
  *Constraints*:
  - Every field is **derived from the stored records**. The summary holds no copy of the weighing; it
    is a read model over the records, so a restart of the application changes nothing about it.
  - `totalDispensedMg` is the sum of the components' actual quantities, in whole milligrams.
  - `elapsedMs` is the difference between `completedAt` and `startedAt`, in milliseconds, and is
    never negative.
  - `allWithinTolerance` is true exactly when **no** component carries an override. A batch with an
    override is not "all within tolerance" — the story's edge case, stated exactly.
  - `overrides` lists every overridden component, in recipe order, so the operator sees who authorised
    what.

### Aggregates

- **WeighingSession**: *Members*: the session itself and its `SessionComponent`s.
  *Invariants*:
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
  11. An override is written only on a component whose override succeeded. *(bolt 024)*
  12. **New**: a session may be completed only when **every** component is finished. A component that
      is `PENDING` or `ACTIVE` blocks the completion, and the refusal names the outstanding ones.
  13. **New**: a completed session's status is `COMPLETED` and its `completedAt` is set. The two are
      written together, so there is no state in which the station says "completed" without saying
      when.
  14. **New**: a finished component always has a weighing record, and a record with an override
      carries the authorisation that produced it.

### Domain Events

- **SessionCompleted**: *Trigger*: the last component is finished and the completion is accepted.
  *Payload*: `sessionId`, `batchId`, `completedAt`, `componentCount`, `totalDispensedMg`. The
  session's status becomes `COMPLETED`.
- **CompletionRefused**: *Trigger*: the completion was attempted while a component was outstanding.
  *Payload*: `sessionId`, `batchId`, `outstandingChemicalIds`. **Nothing changes**: the session stays
  `ACTIVE` and the batch is not left.
- **BatchWeighed**: *Trigger*: the outside system accepted the batch's status change to `WEIGHED`.
  *Payload*: `batchId`, `status`. This is the outside system's own state, not the station's.

### Domain Services

- **CompletionGatekeeper**: *Operations*: judge whether a session may be completed; complete it.
  *Dependencies*: the session repository, the weighing record repository, the clock.
  *Rules*:
  - The gate judges the **session's own components**, not a count the caller supplies. The rule
    "five of five" is the rule "every component of the recipe is finished", and the recipe is the
    session's own list. A caller cannot complete a session by claiming a number.
  - A component that is finished but has **no record** blocks the completion. This is the invariant
    ADR-4 stated, and it is what stops a batch from completing on the strength of a weighing that was
    never recorded.
  - The completion writes the session **before** the write-back and the print are attempted. The
    weighing is the station's own work; the write-back and the print are requests to other systems,
    and neither of them may undo a completed batch.
  - The completion is **idempotent in the domain**: a session that is already `COMPLETED` is
    returned as it is. The operator may press the button twice.
- **SummaryReader**: *Operations*: build the completion summary of a session; build it of a batch.
  *Dependencies*: the weighing record repository, the session repository, the write-back service, the
  print job service.
  *Rules*:
  - The summary is a **read model over the stored records**. It never keeps a copy and never writes
    one: every number it shows is read from a record that is already in the store.
  - A summary is built from the **records**, not from the session's components. The record is the
    snapshot of the weighing at the moment of the confirmation; the session's component may have been
    edited by a later recipe change, and the summary must show what was weighed, not what is
    proposed today.
  - A component whose state is `OVERRIDDEN` but whose record carries no override is a **broken
    record**, and it is refused rather than summarised: the station would be showing an exception
    with no exception to show.
  - The summary's **overrides** are the records' overrides, in recipe order.
  - "All within tolerance" is true exactly when no record carries an override.
  - The summary of a batch is found through the **records** of that batch, so a batch that was
    weighed in a session the reader has never seen still has a summary — that is what makes the
    review of a completed batch work after a restart.
- **CompletionOrchestrator**: *Operations*: complete a session and hand the result to the outside
  systems. *Dependencies*: the completion gatekeeper, the write-back service, the print job service,
  the OrgaTEX write port, the logger.
  *Rules*:
  - **The weighing work is never lost because a downstream system is down.** A failure of the
    write-back leaves the write-back `PENDING`; a failure of the printer leaves the print `FAILED`.
    Neither undoes the completion, and neither is raised as an error to the operator.
  - The order is: complete the session → post the consumption → advance the batch's status → print
    the ticket. The status advance is **after** the consumption posting, so the outside system never
    says `WEIGHED` for a batch it has no consumption for.
  - The consumption posting is **idempotent** (bolt 012's key), so a completion that is retried
    creates no second consumption record.
  - The ticket is built from the **summary**, so the ticket and the screen say the same thing.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods* — **unchanged** from bolt 020:
  `findOpenByBatchId(batchId)`, `findById(sessionId)`, `save(session)`.
  - **New**: the repository stores `completedAt` with the session, in the same document. The moment
    the batch was completed has no life outside its session.
- **WeighingRecordRepository**: *Entity*: `WeighingRecord`. *Methods* — bolt 023's, plus one:
  `findByBatchId(batchId)`.
  - **New**: the records of a batch. This is what makes the review of a completed batch work: the
    summary is found through the records of the batch, not through a session the reader has to know
    the id of.
  - The port still offers **no update and no delete**. The override is written once, with the record,
    and is never edited.

### Ubiquitous Language

- **Completion**: the moment a batch's weighing is finished and the station takes responsibility for
  it. It is a fact about the station, not about the outside systems.
- **Finished component**: a component that has been weighed — either on its weight (`WEIGHED`) or on
  a supervisor's judgement (`OVERRIDDEN`). A finished component always has a record.
- **Outstanding component**: a component that is still `PENDING` or `ACTIVE`. An outstanding
  component blocks the completion and is named in the refusal.
- **Completion summary**: what the operator reads about a finished batch: what was required, what was
  weighed, what it came to, and what happened afterwards. It is a read model, not a record.
- **All within tolerance**: the statement that every component of the batch was accepted on its
  weight. It is **false** for a batch with an override, and the summary says so.
- **Override**: a supervisor's authorisation of a weighing that the tolerance would have refused. It
  is an exception, and it is always accountable.
- **Read-only review**: opening a `WEIGHED` batch's summary. Nothing can be weighed from it.

### Coverage of the Stories

- **011-complete-batch**
  - "five of five components are weighed, the last is confirmed, the session is COMPLETED, the batch
    becomes WEIGHED, write-back and printing are triggered": `CompletionGatekeeper` completes the
    session once every component is finished; `CompletionOrchestrator` posts the consumption, advances
    the batch's status to `WEIGHED` and prints the ticket.
  - "only four of five are weighed, completion is attempted, it is refused by the UI and the API":
    `CompletionGatekeeper` refuses with `SESSION_NOT_COMPLETABLE` and names the outstanding
    components; the API refuses with 409, and the UI's own rule is the same rule the API enforces.
  - "OrgaTEX or the printer is down, completion still succeeds with PENDING or print-failed states":
    `CompletionOrchestrator` catches the failures; the write-back becomes `PENDING` (bolt 012's
    retry store) and the print becomes `FAILED` (bolt 016's print job). The session stays
    `COMPLETED`.
  - *Edge* "the last component was overridden": it counts as weighed — it is finished — and the
    override is flagged: the summary shows the component as `OVERRIDDEN` and names the supervisor, and
    "all within tolerance" is **NO**.
- **012-completion-summary-and-review**
  - "the summary shows required, actual and status per component, total dispensed, elapsed time,
    operator, overrides and write-back status": `SummaryReader` builds it from the stored records.
  - "a WEIGHED batch is opened later, the stored summary is shown read-only": the summary is found
    through the records of the batch, and the review route offers no weighing action at all.
  - "the application is restarted, the records are still there": the summary is a read model over the
    stored records and holds nothing, so a restart changes nothing about it.
  - *Edge* "a batch with an override shows 'All within tolerance' as NO": `allWithinTolerance` is true
    exactly when no record carries an override.

### Points for Your Review

1. **The record gains an `override` field rather than a fourth result value.** The result of a
   weighing is a **measurement** (`UNDER`, `ACCEPTABLE`, `OVER`) and the override is a **decision**.
   Keeping them apart keeps the shared kernel's classifier honest and keeps the information that
   FR-26 and the unit brief ask for: the record says the material was short (`UNDER`) *and* that a
   supervisor accepted it. The alternative — a fourth `WEIGHING_RESULTS` value `OVERRIDDEN`, as
   ADR-4's wording suggests — would throw the classification away. **This is a product decision and
   it is open**: shape (a) is what this bolt implements, shape (b) is a one-line change to
   `WEIGHING_RESULTS` and to the repository's validation. The summary's rule holds under either.
2. **A finished component must have a record, and the completion enforces it.** ADR-4 promised this
   for `WEIGHED`; this bolt extends it to `OVERRIDDEN` and makes it a **completion rule**, so a
   component that was marked finished without a record blocks the batch instead of hiding from the
   summary. The refusal names it.
3. **The summary is a read model, and it is built from the records, not from the session.** A recipe
   edited after the weighing does not change the summary: the summary is about what was weighed. It
   also means a batch's summary is found through the batch, which is what the review of a completed
   batch needs.
4. **The completion is written before the write-back and the print.** The weighing is the station's
   own work and it is never lost because a downstream system is down. The write-back becomes
   `PENDING` and the print becomes `FAILED`, and both are reported in the summary.
5. **The status advance to `WEIGHED` comes after the consumption posting.** The outside system must
   never say `WEIGHED` for a batch it has no consumption for. A refused status advance leaves the
   local completion intact and is reported.
6. **Two ADRs, one amendment.** ADR-1 of this bolt records the shape of an overridden record — the
   record keeps the measurement as its `result` and carries the decision in a separate `override`
   field — and the product **confirmed** it on 2026-12-04. ADR-2 of this bolt amends ADR-4 of bolt
   023, whose "Next bolts" wording about a result of `OVERRIDDEN` is superseded: ADR-4 still owns
   the **order** of the two writes, and ADR-2 owns the **vocabulary**. The remaining decisions here
   follow the patterns bolts 020, 022, 023 and 024 established: the completion is an aggregate
   operation, the summary is a read model over the records, the write-back and the print are called
   as they are, and ADR-1 (the quantity brand), ADR-3 (the preconditions belong to the attempt) and
   ADR-4 (the record is written before the session says weighed) are all honoured.
