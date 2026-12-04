---
stage: model
bolt: 023-weighing-session
created: 2026-12-04T11:05:00Z
---

## Static Model: weighing-session (bolt 023: the weighing record and the quit)

Stories covered by this bolt: **007-record-confirmed-weighing** (Must), **009-quit-component**
(Must).

This bolt **extends** the aggregate bolt 020 built and bolt 022 extended. It does not build a second
session. The `WeighingSession` aggregate root, its `SessionComponent` members and the
`SessionRepository` stay where they are; this bolt adds the **weighing record** — a new, separate
and immutable thing — and the **quit** operation.

The model below is deliberately narrow. The supervisor override, the overshoot handling, the
completion and the resume belong to bolts 024 to 027, and they will extend this same model.

### Entities

- **WeighingSession** (aggregate root, extended by this bolt): *Properties*: `sessionId`,
  `batchId`, `operatorId`, `operatorName`, `startedAt`, `status`, `components`,
  `activeChemicalId`, `measurement` — every one of them unchanged from bolt 022 — and, **new in
  this bolt**, `records`: the ids of the weighing records written for this session's components.
  *Business Rules*:
  - Every rule bolt 020 and bolt 022 stated still holds. This bolt **adds** rules; it never relaxes
    one.
  - **New**: a session holds the ids of its records, not the records themselves. The record is
    immutable and lives in its own store; the session only remembers which components have one, so
    that a second confirmation of the same component can find the first and refuse to write a
    second.
- **SessionComponent** (entity inside the session, extended by this bolt): *Properties*: the
  bolt-022 properties — `chemicalId`, `name`, `kind`, `sequence`, `targetMg`, `toleranceMg`,
  `proposedLot`, `state`, `preconditions` — plus, **new in this bolt**, `recordId`: the id of the
  weighing record written for this component, or null while it has none.
  *Business Rules*:
  - The `state` rules of bolt 020 and bolt 022 still hold unchanged.
  - **New**: a component's record id is set **only** when its record has been persisted. The id is
    never set before the write, so a component can never claim to have a record it does not have.
  - **New**: a component that carries a record id is `WEIGHED`. The record and the state are two
    facts about the same event and they are written together.
- **WeighingRecord** (entity, **new in this bolt**): the immutable record of one confirmed
  weighing. It is **not** part of the session aggregate; it has its own repository, because it has
  a different life: it outlives the session and it can never be changed.
  *Properties*:
  - `recordId` — the record's own id.
  - `sessionId`, `batchId` — which weighing session and which batch it belongs to.
  - `recipe` — the recipe snapshot the component was weighed against.
  - `chemicalId`, `chemicalName` — the chemical and its name.
  - `targetMg` — the target the recipe gave, in whole milligrams.
  - `actualMg` — the confirmed reading, in whole milligrams.
  - `toleranceMinMg`, `toleranceMaxMg` — the acceptable band as **two absolute quantities**, in
    whole milligrams.
  - `scaleId`, `scaleName` — the scale the rule selected and the reading was taken on.
  - `result` — the classification of the confirmed reading.
  - `lot`, `containerId`, `containerTag`, `tareMg` — the lot the operator confirmed, the container
    that was confirmed and its tare.
  - `operatorId`, `operatorName` — who weighed it.
  - `confirmedAt` — when it was confirmed, as an ISO timestamp.
  - `correctsRecordId` — the record this one corrects, or null when it corrects nothing.
  *Business Rules*:
  - **New**: a record is **immutable**. There is no operation that changes one and no operation
    that removes one. A correction is a **new** record that names the original in
    `correctsRecordId`; the original stays exactly as it was.
  - **New**: a record is a **snapshot**. It carries the target, the band, the scale, the lot and
    the container as they were at the moment of the confirmation. A recipe edited afterwards, a
    container taken out of service afterwards and a scale recalibrated afterwards do not change it.
  - **New**: a record's fields are never null except `correctsRecordId`. A record that says
    "unknown" about its own scale would be a record that cannot be trusted.
  - **New**: a component has **at most one** record per confirmation. A second confirmation of the
    same component does not write a second record; it is refused and the first record is returned.
  - **New**: the record's `result` is the classification of the **submitted** reading — the one the
    operator confirmed, not the one the scale happened to broadcast last.
- **RecipeSnapshot** (value object inside the record): *Properties*: `recipeId`, `recipeName`.
  *Constraints*: the recipe is identified by what the session was opened against. The session's
  components already carry the recipe's own values (the target, the tolerance, the lot), so the
  snapshot needs to name the recipe and not repeat it.

### Value Objects

- **WeighingResult**: the classification of a confirmed reading: `ACCEPTABLE`, `UNDER` or `OVER`.
  *Constraints*: it is one of the three. The shared kernel's `WeightClassification` is the same
  closed set, and the record carries the classification the gate judged.
- **ToleranceBand**: *Properties*: `minMg`, `maxMg`, the two absolute edges of the acceptable band.
  *Constraints*: both are whole numbers of milligrams (ADR-1); `minMg` is not greater than `maxMg`.
  The band is **derived** from the target and the tolerance, and it is snapshotted into the record
  so that the record says what was acceptable **at the time**, not what the recipe says now.
- **WeighingRecordDraft**: the facts a record is built from, before it is a record. *Properties*:
  everything the record carries except its own id and its `correctsRecordId`. *Constraints*: a
  draft without an operator, without a chemical, without a scale or without a timestamp is refused.
  The draft is the seam between "the facts of the weighing" and "the immutable thing that is
  stored".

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
  11. **New**: a component's state becomes `WEIGHED` only together with its record id. There is no
      window in which the station says "weighed" without a record, and no window in which a record
      exists for a component the station still calls `ACTIVE`.
  12. **New**: the record is **persisted before** the session is told that the component is
      `WEIGHED`. The order is not an implementation detail: it is the rule that makes "the record
      exists before the UI shows the component as WEIGHED" (FR-25) true even when the answer is
      lost on the way back to the browser.
  13. **New**: a component that already has a record is never confirmed again. The second attempt
      is refused and the first record stands.
  14. **New**: a quit leaves the component `PENDING`, clears its preconditions and its measurement,
      and leaves **no** record behind. A quit never leaves the batch: the session, the batch and
      every other component are untouched.

### Domain Events

- **WeighingRecorded**: *Trigger*: a confirmation was accepted and its record was persisted.
  *Payload*: `recordId`, `sessionId`, `batchId`, `chemicalId`, `actualMg`, `scaleId`,
  `operatorId`, `confirmedAt`. The component becomes `WEIGHED` with this record.
- **WeighingRecordDuplicated**: *Trigger*: a confirmation arrived for a component that already has
  a record. *Payload*: `sessionId`, `chemicalId`, `recordId`. **Nothing changes**: the first record
  stands and no second record is written.
- **WeighingRecordCorrected**: *Trigger*: a correction is written for an existing record.
  *Payload*: `recordId`, `correctsRecordId`. The original is untouched. *This bolt writes no
  correction of its own* — the story says a correction **is** a new record, and the UI that asks
  for one is out of scope; the record can carry the reference, and the correction itself is a later
  bolt's business.
- **ComponentQuit**: *Trigger*: the operator abandons the current attempt on the active component.
  *Payload*: `sessionId`, `chemicalId`, `operatorId`, `abandonedAt`. The component returns to
  `PENDING`, the measurement is cleared, the preconditions are cleared and **no** record is
  written. An `ABANDON` audit event is written alongside it.

### Domain Services

- **WeighingRecorder**: *Operations*: turn an accepted confirmation into an immutable record;
  report the record of a component. *Dependencies*: the session repository, the weighing record
  repository.
  *Rules*:
  - The record is written **first**. The session is updated to `WEIGHED` **after** the write has
    succeeded. A write that fails leaves the session exactly as it was: the component is still
    `ACTIVE`, nothing is shown as `WEIGHED`, and the operator is told the weighing could not be
    recorded.
  - A component that already has a record is **not** recorded again. The attempt is refused and the
    existing record is reported.
  - The record's band is the target and the tolerance **as the session holds them** — the recipe
    snapshot, not the recipe as it is now.
  - The record's tare is the tare of the container that was **confirmed** for the component, never
    the tare of a proposal.
  - The record's lot is the lot the operator **confirmed**.
- **ComponentQuitter**: *Operations*: abandon the current attempt on the active component.
  *Dependencies*: the session repository, the audit service.
  *Rules*:
  - The component goes back to `PENDING`, its preconditions are cleared and the live measurement is
    cleared. The evidence of the abandoned attempt is gone, so the next attempt starts clean.
  - **No** weighing record is written. A quit is not a weighing.
  - **An** `ABANDON` audit event **is** written. The abandon is a privileged action on the batch and
    it leaves a record in the audit trail.
  - The quit does not leave the batch. The session stays open, the batch stays `WEIGHING` and the
    other components keep their states.
  - A quit with no active component is refused: there is no attempt to abandon.
  - A component that has already been weighed cannot be quit: it is finished, not abandoned.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods*: `findOpenByBatchId(batchId)`,
  `findById(sessionId)`, `save(session)` — **unchanged** in name from bolt 020.
  - **New**: the repository stores the component's `recordId` with the component, in the same
    document, and refuses a stored record id that is not text.
- **WeighingRecordRepository** (**new**): *Entity*: `WeighingRecord`. *Methods*:
  - `append(record)` — writes a record. It is the **only** write.
  - `findById(recordId)` — the record with this id, or null.
  - `findBySessionId(sessionId)` — the records of a session, in the order they were written.
  - `findBySessionAndChemicalId(sessionId, chemicalId)` — the record of one component of one
    session, or null. This is what makes "a second confirmation creates no second record" a
    question the store can answer.
  - *Constraints*: the interface has **no update and no delete**. Immutability is enforced in the
    **shape of the port**, not only in the implementation: a caller cannot express "change this
    record" because there is no method for it. The Prisma implementation adds the second layer —
    the model is in `PROTECTED_MODELS`, so the client extension refuses update, upsert and delete
    on it.

### Ubiquitous Language

- **Weighing record**: the immutable account of one confirmed weighing. It is what the lab reads
  later to know exactly what was weighed for a batch.
- **Confirmed**: a weighing whose reading was accepted by the gate and whose record was written.
- **Weighed**: the state of a component whose record exists. The state and the record are the same
  fact seen from two sides.
- **Correction**: a **new** record that names the record it corrects. The original is never
  changed.
- **Snapshot**: the values as they were at the moment of the confirmation. A record is a snapshot
  and not a live view of the recipe.
- **Tolerance band**: the two absolute edges of what was acceptable — the minimum and the maximum.
- **Quit**: the operator's way of abandoning the current attempt. It is not a failure and not a
  weighing: nothing is recorded, but the abandon is logged.
- **Abandon**: the attempt that was given up. It leaves an `ABANDON` event and nothing else.
- **Persist before report**: the order the station works in. The record is written before the
  component is reported as weighed, so the report can never be ahead of the record.

### Coverage of the Stories

- **007-record-confirmed-weighing**
  - "a valid confirmation stores batch, recipe, chemical, target, actual, tolerance min and max,
    scale, result, lot, container, tare, operator and time": the `WeighingRecord`'s fields, built
    by `WeighingRecorder`.
  - "an update or delete is impossible; a correction is a new record referencing the original": the
    `WeighingRecordRepository` has no update and no delete, and the Prisma model is protected.
  - "a second confirmation of the same component creates no second record": the `WeighingRecorded`
    duplicate check and `findBySessionAndChemicalId`.
  - "the record is not yet persisted → the UI is not shown as WEIGHED": invariant 12 and the order
    in `WeighingRecorder`.
  - *Edge* "the database is unavailable → the confirmation is refused and nothing looks
    successful": the write comes first, so a failed write leaves the component `ACTIVE`.
- **009-quit-component**
  - "the component returns to PENDING and the measurement resets": `ComponentQuitter` and
    invariant 14.
  - "no weighing record exists and an ABANDON audit event does": `ComponentQuitter` writes the
    event and writes no record.
  - *Edge* "quit after identity was verified → the verification resets": the preconditions are
    cleared with the attempt, exactly as ADR-3 says they are cleared when an attempt ends.
  - "does not leave the batch": the session stays open and the batch stays `WEIGHING`.

### Points for Your Review

1. **The record is a separate aggregate, not a field of the session.** The session is working state
   and it changes; the record is a fact about the past and it does not. Giving the record its own
   repository is what lets the immutability be enforced in the **shape of the port** — there is no
   update method to call — instead of relying on a convention that every future caller respects.
   The session keeps only the record's id, so it can still answer "has this component been
   weighed?" without holding the record itself.
2. **The band is stored as two absolute edges, not as a target and a tolerance.** FR-25 asks for
   "tolerance minimum and maximum (snapshot)". A target and a tolerance can only be turned into
   edges by doing arithmetic at read time, and the arithmetic would be done against a target that
   may have changed. Storing the two edges says what was acceptable at the moment, in one field
   each, with nothing left to compute.
3. **The record is written before the session is updated.** The rule is written into the aggregate
   as invariant 12, not left to the service's implementation, because the order is the whole of the
   acceptance criterion: "the record exists before the UI shows the component as WEIGHED". Writing
   the session first would create a window in which the browser could read `WEIGHED` for a
   component whose record was never written — and a window that a crash in between would leave
   open forever.
4. **A second confirmation is refused, not merged.** The alternative — returning the first record
   as if it were the answer — was rejected: the operator pressed Confirm again because something
   looked wrong, and answering "yes, here is your record" would tell them the second reading was
   accepted when it was not. The refusal names the record that already exists.
5. **A quit clears the preconditions.** ADR-3 said the preconditions belong to the attempt; the quit
   ends the attempt, so the evidence of the abandoned attempt goes with it. The alternative —
   keeping the identity so the operator does not have to re-scan — was rejected because the same
   physical argument applies: the bag on the scale may have been changed while the operator was
   away.
6. **The `ABANDON` event type already exists.** The audit vocabulary of bolt 004 already carries
   `ABANDON`, so this bolt **adds no new event type**. It writes the event that the vocabulary
   already anticipated, and the detail carries the component and the batch so the trail can be read
   without joining it to the session.
7. **No `OVERRIDE` type is added and no override is written.** The supervisor override is bolt
   024's business, and `OVERRIDE` is already in the vocabulary too. This bolt does not touch it.
8. **No ADR is proposed at this stage.** The decisions here — the record as its own aggregate, the
   band as two edges, the write-before-report order — follow the patterns bolts 004, 005, 020 and
   022 established, and the immutability rule is the data-stack standard's own (BRD DR-02), which
   this model follows rather than changes.
