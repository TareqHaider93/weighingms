---
stage: model
bolt: 027-weighing-session
created: 2026-12-04T13:00:00Z
---

## Static Model: weighing-session (bolt 027: resume interrupted session)

Story covered by this bolt: **013-resume-interrupted-session**.

This bolt **extends** the aggregate bolt 020 built and bolts 022, 023 and 024 extended. It does not
build a second one. The `WeighingSession` aggregate root, its `SessionComponent` members, the
confirmation gate in `weighing-session-gate.ts` and the `SessionRepository` stay where they are;
this bolt adds the **resume** — the operation that takes a session back after the browser was
closed — and the **handover** it implies when another operator takes the batch over.

The model below is deliberately narrow. The overshoot handling, the completion and the summary
belong to bolts 025 and 026, and they will extend this same model. This bolt answers one question:
*what is the state of an interrupted weighing when the operator comes back to it?*

### Entities

- **WeighingSession** (aggregate root, extended by this bolt): *Properties*: `sessionId`, `batchId`,
  `operatorId`, `operatorName`, `startedAt`, `status`, `components`, `activeChemicalId`,
  `measurement` — all unchanged — plus, **new in this bolt**, nothing on the session as a whole.
  The session gains no field.
  *Business Rules*:
  - Every rule bolt 020, 022, 023 and 024 stated still holds. This bolt **adds** rules; it never
    relaxes one.
  - **New**: a session may be **taken over** by another operator. The handover is a fact about the
    session, and the session's `operatorId` and `operatorName` say who is working on it **now**.
  - **New**: the handover is **recorded**, never silent. The session's own fields say who holds it
    now; the audit trail says that it changed hands.
- **SessionComponent** (entity inside the session): *Properties*: the bolt-024 properties —
  `chemicalId`, `name`, `kind`, `sequence`, `targetMg`, `toleranceMg`, `proposedLot`, `state`,
  `preconditions`, `recordId`, `override` — all unchanged. **This bolt adds no field to the
  component.**
  *Business Rules*:
  - The `state` rules of bolts 020, 022 and 024 still hold unchanged.
  - **New**: a component that was interrupted keeps its **identity** — which chemical it is — and
    loses its **evidence** — the measurement and the preconditions of the attempt that was
    interrupted. The two are different things and are treated differently.

### Value Objects

- **Resume**: the operation that brings an interrupted session back to life. It is **not** a stored
  value object: it is an operation on the aggregate, and the aggregate's state after it is the
  whole of what it produces. *What it does*:
  - It ends the interrupted attempt on the active component, exactly as `quitComponent` ends an
    attempt (ADR-3).
  - It leaves the component **active**, so the operator is put back on the chemical they were
    working on.
  - It clears the live measurement, because an interrupted weighing's weight is not a fact.
  - It clears the component's preconditions, because they were evidence about the interrupted
    attempt.
  - It writes **no** weighing record, because a resume is not a weighing.
  *Constraints*: it may only be applied to a session that has an active component to resume. A
  session with nothing in progress has nothing to resume.
- **Handover**: the fact that the session passed from one operator to another. *Properties*: the
  operator who held the session before, the operator who holds it now, and the moment of the change
  as an ISO timestamp. The handover is carried by the resume's answer and by the audit event; it is
  **not** stored on the session, which has one owner.
  *Constraints*:
  - The previous holder's id and name are **not** blank. A handover from nobody is not a handover.
  - The new holder's id and name are **not** blank. A session always has an owner.
  - It is **immutable**: the handover is a fact about a moment and is never edited.
  - It is **recorded**, not merely applied. A silent takeover would leave the trail saying that the
    first operator did the work the second operator did.

### Aggregates

- **WeighingSession**: *Members*: the session itself and its `SessionComponent`s.
  *Invariants*:
  1. At most one component is `ACTIVE`. *(bolt 020)*
  2. The component list is exactly the batch's recipe, in recipe order, and never changes while the
     session is open. *(bolt 020)*
  3. A session is bound to one batch and one operator. *(bolt 020)* — **widened** by this bolt: the
     operator may change, by a recorded handover, and never by anything else.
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
  11. A component that carries an override is in the state `OVERRIDDEN`, and a component that does
      not is not. *(bolt 024)*
  12. An override is written **only** on a component whose override succeeded. *(bolt 024)*
  13. The override's reading, supervisor and reason are the ones that were authorised. *(bolt 024)*
  14. **New**: a resume leaves the resumed component `ACTIVE`, with no `recordId`, no live
      measurement and no preconditions. The component is the same component; the attempt is a new
      one.
  15. **New**: a resume never changes the state of any other component. The components already
      `WEIGHED` or `OVERRIDDEN` stay exactly as they are, with their records behind them.
  16. **New**: a session whose operator is changed carries the handover. The owner of the session
      is the operator who holds it now.

### Domain Events

- **SessionResumed**: *Trigger*: an operator resumes an interrupted session. *Payload*: `sessionId`,
  `batchId`, `operatorId`, `operatorName`, `chemicalId` (the component that was in progress, or null
  when there was none), and `resumedAt`. The component in progress is reset and stays active.
- **SessionHandedOver**: *Trigger*: a different operator takes an open session over. *Payload*:
  `sessionId`, `batchId`, `previousOperatorId`, `previousOperatorName`, `operatorId`,
  `operatorName`, `handedOverAt`. The session's owner becomes the new operator.
- **ResumeAuditRecorded**: *Trigger*: the resume's audit event is written. *Payload*: `eventId`,
  `actorId` (the operator who resumed), `sessionId`, `detail` (the batch, the component, the
  previous owner when there was one). This is the `RESUME` audit event of this bolt's addition to
  bolt 004's vocabulary.

### Domain Services

- **ResumeService** (the use case in the application layer): *Operations*: resume an interrupted
  session; take over an open session. *Dependencies*: the session repository, the audit service, the
  clock.
  *Rules*:
  - The resume **reads** the session, applies the aggregate's `resume` operation, **saves** the
    session and then **writes** the audit event before the answer is sent. A resume that happened
    but was not recorded is a resume nobody can account for.
  - The resume is **idempotent in its effect**: resuming twice leaves the session in the same
    state, because the second resume finds nothing in progress to reset. The second resume still
    writes its audit event, because the operator did do something.
  - A session that **belongs to somebody else** may be resumed by another operator. The handover
    and the audit event record who held it before.
  - A session that belongs to the operator who is asking is **not** a handover: the operator simply
    continues their own work.
- **AuditTrail** (bolt 004's, reused and **widened**): *Operations*: store one event; query.
  *Rules*:
  - The vocabulary gains **one** type in this bolt: `RESUME`. There is no type for "a confirmation
    was refused" and none is added here either — the same answer bolt 024 gave for the override. A
    refusal changes nothing, so there is nothing to record, and an event that describes something
    that did not happen would be a lie.
  - The event's detail never carries a PIN or a token. The audit service refuses a detail whose
    keys look like credentials; this bolt simply never puts one there.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods* — **unchanged** from bolt 020:
  `findOpenByBatchId(batchId)`, `findById(sessionId)`, `save(session)`.
  - **New**: the repository stores the resumed session's state exactly as it stores any other state.
    The resume changes no field's shape, so **no schema change and no migration** is needed.
- **WeighingRecordRepository** (bolt 023's, reused): *Entity*: `WeighingRecord`. *Methods* —
  **unchanged**: `append`, `findById`, `findBySessionId`, `findBySessionAndChemicalId`.
  - **New**: the repository is **not** written to by a resume. The resume writes no record, and the
    duplicate check the record store already offers is what proves that no duplicate record exists
    after a resume.
- **AuditRepository** (bolt 004's, reused): *Entity*: `AuditEvent`. *Methods* — **unchanged**:
  `append`, `query`. The `RESUME` type is **new** and is added to the shared vocabulary by this
  bolt.

### Ubiquitous Language

- **Resume**: to bring an interrupted weighing session back to a workable state. The operator's work
  that was already finished is kept; the attempt that was in the middle is **discarded**, not
  continued.
- **Interrupted**: the state of a component whose attempt was cut short. The component is still the
  one in progress; its evidence is gone.
- **Attempt**: one go at one component of one session. The preconditions, the live measurement and
  the override belong to the attempt (ADR-3), and the attempt ends when the operator switches away,
  quits, or the browser is closed.
- **In progress**: the component the operator is working on. It is the component a resume finds, and
  it is the component a resume puts the operator back on.
- **Handover**: the change of the operator who holds a session. It is allowed, it is recorded, and
  it is the only way the session's owner ever changes.
- **Taken over**: a session that another operator has resumed. The work already confirmed is still
  there; the new operator finishes the batch.

### Coverage of the Stories

- **013-resume-interrupted-session**
  - "confirmed components are still WEIGHED": invariant 15 — a resume touches no component but the
    one in progress; the confirmed components keep their state and their `recordId`.
  - "the in-progress component restarts cleanly without a record": invariant 14 — the resumed
    component is `ACTIVE` again, with no `recordId`, no live measurement and no preconditions.
  - "no duplicate record exists after a resume": the resume writes no record at all, and the
    confirmed component's `recordId` still points at the one record that stands. Bolt 023's
    duplicate check — `findBySessionAndChemicalId` — is what the next confirmation consults, so a
    second confirmation of a confirmed component is refused rather than duplicated.
  - *Edge* "different operator resumes: allowed after sign-in; recorded": the handover changes the
    session's owner, the `RESUME` audit event names the new operator and the previous one, and the
    refusal `SESSION_OWNED_BY_ANOTHER_OPERATOR` no longer stands in the way of a resume.

### Points for Your Review

1. **The in-progress component keeps its identity and loses its evidence.** The component the
   operator was on is still the component they are on — they reopen the batch and the station puts
   them back on the chemical they were working on. But the measurement is cleared, because an
   interrupted weighing's weight is not a fact about anything: the bag may have been moved, the
   scale may have been re-zeroed, and nobody can say what the reading was. And the preconditions are
   cleared, because ADR-3 says they belong to the attempt, and the interrupted browser **ended the
   attempt** exactly as a quit ends it. The alternative — keeping the preconditions so the operator
   does not re-scan — was rejected for the reason ADR-3 gives: a verification is evidence about the
   material in front of the operator, and after a handover that material may be somebody else's.
   The cost is that the operator re-establishes the three preconditions after a resume, which is
   visible and understandable, rather than a stale weighing being confirmed on old evidence.
2. **The resume is modelled as a quit followed by a re-selection, with the component left active.**
   The domain already knows how to end an attempt (`quitComponent`) and how to make a component
   active (`selectComponent`). The resume is the two of them in one step, so there is no second
   place that knows what an attempt's evidence is. The difference from the two operations is
   deliberate: a resume leaves the component **active**, so the operator lands on it rather than on
   the queue's suggestion.
3. **The handover is recorded, and the recording is the point.** The audit vocabulary has no type
   that says "somebody else continued this batch". The alternative — leaving the handover in the
   audit trail under the existing `ABANDON` type — was rejected: an abandon says an attempt was
   given up, and a resume is not a give-up. The alternative of recording nothing — leaving only the
   session's new owner — was rejected too: a trail that says the first operator weighed a component
   and the second operator finished the batch, with nothing to explain the change, is exactly the
   trail this station is meant not to produce. So the vocabulary grows by one type, `RESUME`, and
   the vocabulary change is recorded here, in the domain model, as bolts 022–024 did.
4. **A resume writes no weighing record.** A record is a fact about a completed weighing, and an
   interrupted attempt is not one. The duplicate criterion is therefore met by the strongest possible
   means: there is nothing to duplicate.
5. **A refused resume leaves no audit event.** The same answer bolt 024 gave for a refused override.
   The vocabulary has no type for a refusal, and an event that describes a resume that did not
   happen would be a lie.
6. **The route is a new one, and the batch's start is widened.** Bolt 021 widened `App.tsx`'s
   routing additively; this bolt does the same to the API. `POST /weighing-session/sessions`
   already opens a session for a batch and already returns the open session for the batch it finds.
   What it does **not** do is let a *different* operator take over an open session: today it refuses
   with `SESSION_OWNED_BY_ANOTHER_OPERATOR`. The story's edge case says a different operator may
   resume, so the refusal is narrowed rather than widened — it stands for the case where the other
   operator is **still working** (a session whose owner is signed in and mid-weighing is not
   available for handover), and the resume route is the explicit, deliberate way to take a batch
   over. **See the technical design for how this is decided**, because the rule of who may take a
   batch over needs the outside system's `WEIGHING` status to be meaningful.
7. **No ADR is proposed.** The decisions here — the resume being a quit plus a re-selection, the
   handover being recorded in the audit trail, the vocabulary growing by one type — follow the
   patterns bolts 004, 020, 022, 023 and 024 already established, and ADR-1 (the quantity brand),
   ADR-3 (the preconditions belong to the attempt) and ADR-4 (the record is written before the
   session says WEIGHED) constrain the model and are honoured.
