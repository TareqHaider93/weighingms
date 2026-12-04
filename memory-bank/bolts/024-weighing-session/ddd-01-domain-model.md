---
stage: model
bolt: 024-weighing-session
created: 2026-12-04T11:00:00Z
---

## Static Model: weighing-session (bolt 024: supervisor override)

Story covered by this bolt: **008-supervisor-override**.

This bolt **extends** the aggregate bolt 020 built and bolt 022 extended. It does not build a second
one. The `WeighingSession` aggregate root, its `SessionComponent` members, the confirmation gate in
`weighing-session-gate.ts` and the `SessionRepository` stay where they are; this bolt adds the
**override** to the component and the **override gate** to the gate module.

The model below is deliberately narrow. The weighing record, the quit, the overshoot handling, the
completion, the summary and the resume belong to bolts 023, 025, 026 and 027, and they will extend
this same model. This bolt answers one question: *may this out-of-tolerance weighing be confirmed,
and who said so?*

### Entities

- **WeighingSession** (aggregate root, extended by this bolt): *Properties*: `sessionId`, `batchId`,
  `operatorId`, `operatorName`, `startedAt`, `status`, `components`, `activeChemicalId`,
  `measurement` — all unchanged — plus, **new in this bolt**, nothing. The session as a whole gains
  no field.
  *Business Rules*:
  - Every rule bolt 020 and bolt 022 stated still holds. This bolt **adds** rules; it never relaxes
    one.
  - **New**: a component that carries an override is `OVERRIDDEN`, and an `OVERRIDDEN` component is
    never selected again — exactly like a `WEIGHED` one. An override finishes the component.
  - **New**: an override belongs to **one component**. It never travels to another component and it
    never survives a switch away from that component, exactly as the preconditions do not (ADR-3).
- **SessionComponent** (entity inside the session, extended by this bolt): *Properties*: the
  bolt-022 properties — `chemicalId`, `name`, `kind`, `sequence`, `targetMg`, `toleranceMg`,
  `proposedLot`, `state`, `preconditions` — plus, **new in this bolt**, `override`: the authorisation
  of the exceptional weighing, or null when there is none.
  *Business Rules*:
  - The `state` rules of bolts 020 and 022 still hold unchanged.
  - **New**: the override carries the **supervisor**, the **reason** and the **time**. All three
    travel together: an override without a supervisor is not an override, and an override without a
    reason is not an override.
  - **New**: the override records the **submitted reading** that was authorised, in whole
    milligrams. An override is a decision about *this* weight, not a general permission for the
    component.

### Value Objects

- **OverrideAuthorisation**: *Properties*: `supervisorId`, `supervisorName`, `reason`,
  `authorizedAt` (an ISO timestamp), and `netMg` (the authorised reading, in whole milligrams).
  *Constraints*:
  - The supervisor id is not empty. The authorisation came from a person.
  - The reason is **not empty and not blank**: a reason of whitespace is no reason at all. The reason
    is the accountability; an empty one defeats the purpose of the whole flow.
  - The reading is a whole number of milligrams of zero or more (ADR-1), like every other quantity.
  - It is **immutable**: the authorisation of a weighing is a fact about a moment and is never
    edited.
- **OverrideRefusal**: the closed set of the reasons an override attempt can be refused:
  - `OVERRIDE_NOT_ALLOWED` — the weighing does not need an override: the reading is within the
    tolerance, so the ordinary confirmation is the right path and the override would only muddy the
    record.
  - `SUPERVISOR_NOT_AUTHORIZED` — the badge and PIN do not belong to an active supervisor. The
    supervisor authoriser's own refusal, passed on unchanged.
  - `OVERRIDE_REASON_MISSING` — the reason is empty or blank.
  - `OVERRIDE_NOT_PENDING` — the component is not in a state that may be overridden.
  *Constraints*: it is one of the four. Every refusal is reported **with the reason**, and a refusal
  leaves the session exactly as it was.
- **OverrideOutcome**: *Properties*: `accepted`, `result` (`"OVERRIDDEN"` when accepted, null
  otherwise), `override` (the authorisation, when accepted), `netMg` and `classification`.
  *Constraints*: `accepted` is true exactly when `override` is not null. An accepted override
  always reports the result `OVERRIDDEN` — never `ACCEPTABLE`.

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
  11. **New**: a component that carries an override is in the state `OVERRIDDEN`, and a component
      that does not is not.
  12. **New**: an override is written **only** on a component whose override succeeded. A refused
      attempt leaves the component's `override` null and the component's state untouched.
  13. **New**: the override's reading, supervisor and reason are the ones that were authorised. The
      aggregate never edits them afterwards.

### Domain Events

- **OverrideAccepted**: *Trigger*: a valid supervisor PIN and a non-empty reason are given for a
  weighing that needs an override. *Payload*: `sessionId`, `chemicalId`, `supervisorId`,
  `supervisorName`, `reason`, `netMg`, `authorizedAt`. The component becomes `OVERRIDDEN` and the
  result is `OVERRIDDEN`.
- **OverrideRefused**: *Trigger*: the override attempt fails one of the rules. *Payload*:
  `sessionId`, `chemicalId`, `reason` (one of the four refusal reasons). **Nothing changes**: the
  component keeps its state and its `override` stays null.
- **OverrideAuditRecorded**: *Trigger*: the accepted override's audit event is written.
  *Payload*: `eventId`, `actorId` (the supervisor), `sessionId`, `detail` (the chemical id, the
  reading, the reason and the time). This is the `OVERRIDE` audit event of bolt 004's vocabulary.

### Domain Services

- **OverrideGatekeeper**: *Operations*: judge an override attempt; judge it without attempting
  anything. *Dependencies*: the session repository, the supervisor authoriser (bolt 004), the shared
  kernel's classifier, the configuration service, the scale unit.
  *Rules*:
  - The override gate **reuses** the confirmation gate of bolt 022 rather than re-deriving it. The
    session-side conditions — the identity, the lot, the container — are the gate's own reasons and
    they are asked about exactly as they are for an ordinary confirmation. An override does not buy
    a missing scan.
  - The gate is asked about **the submitted reading**, as it is for an ordinary confirmation. The
    reading that is authorised is the reading that was submitted.
  - The **scale-side** conditions are the scale unit's own and are **not** overridden: a scale that
    is not answering, not stable or out of calibration blocks an override too. A supervisor judges
    the weight, not the instrument.
  - The one reason the override gate removes is `WEIGHT_OUT_OF_TOLERANCE`. That is the reason the
    override exists for. Every other reason stands.
  - A reading that is **within** the tolerance does not need an override: the ordinary confirmation
    is the right path. The override gate refuses with `OVERRIDE_NOT_ALLOWED`, so an override can
    never be used to re-record a weighing that was already fine — which would put a second,
    contradictory authorisation on the record.
  - The gate writes nothing. The audit event belongs to the attempt that succeeded.
- **SupervisorAuthorizer** (bolt 004's, reused): *Operations*: check a badge and a PIN.
  *Rules*:
  - The PIN is checked through the existing `pin-hasher`. **No PIN is ever hashed, compared or logged
    by this bolt.**
  - An operator's PIN is refused: the authoriser requires the role `SUPERVISOR` and an active
    account.
  - Every refusal is the **same** `403` with the same message. The authoriser's reason goes to the
    log, never to the caller.
- **OverrideRecorder**: *Operations*: write the accepted override onto the component; write the
  `OVERRIDE` audit event. *Dependencies*: the session repository, the audit service.
  *Rules*:
  - The audit event is written **before** the answer is sent (NFR-06): an override that happened but
    was not recorded is the worst outcome there is.
  - The audit event's actor is the **supervisor**, not the operator: the supervisor is the one who
    authorised the exception.
  - The audit event's detail never carries the PIN. The audit service refuses a detail with a key
    that looks like a credential; this bolt simply never puts one there.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods* — **unchanged** from bolt 020:
  `findOpenByBatchId(batchId)`, `findById(sessionId)`, `save(session)`.
  - **New**: the repository stores the component's override with the component, in the same
    document. The override has no life outside its component, so it is never read or written on its
    own.
  - The repository **validates** what it reads: a stored component with an override the station does
    not know is refused rather than trusted, exactly as it refuses an unknown component state.
- **AuditRepository**: *Entity*: `AuditEvent`. *Methods* — **unchanged** from bolt 004: `append`,
  `query`. The `OVERRIDE` type already exists in the audit vocabulary; this bolt uses it and adds
  no new type.

### Ubiquitous Language

- **Override**: a supervisor's authorisation of a weighing that the tolerance would have refused.
  It is an exception, and it is always accountable.
- **Supervisor authorisation**: the fact that a named supervisor, at a named moment, authorised a
  named weight for a stated reason. It is not a session: it keeps nothing and authorises nothing
  else.
- **Reason**: the words the supervisor gives for the exception. It is **mandatory** and it is never
  blank. The reason is what makes the exception accountable rather than merely permitted.
- **Overridden**: the result of a weighing that was confirmed on a supervisor's judgement rather
  than on its weight. The result is never `ACCEPTABLE`: a weighing that was out of tolerance was
  not acceptable, it was overridden.
- **Needs an override**: the reading is outside the tolerance band, so the ordinary confirmation is
  refused and only a supervisor can let it through.
- **Refused override**: an attempt that failed one of the rules. Nothing changed, and nothing was
  recorded as acceptable.

### Coverage of the Stories

- **008-supervisor-override**
  - "an operator PIN is refused": `SupervisorAuthorizer` refuses any badge whose role is not
    `SUPERVISOR`, with the same `403` it refuses every other bad badge with.
  - "an empty reason is refused": the override gate's `OVERRIDE_REASON_MISSING`, and the route's
    own boundary check for a body that names no reason.
  - "a valid supervisor PIN and a reason confirm the weighing with result OVERRIDDEN, the
    supervisor, reason and time": `OverrideGatekeeper` judges the attempt, `OverrideRecorder` writes
    the authorisation onto the component, the component becomes `OVERRIDDEN` and the outcome reports
    the result `OVERRIDDEN`.
  - "an OVERRIDE audit event is stored": `OverrideRecorder` writes the audit event through the
    audit service, with the supervisor as the actor.
  - "an unsuccessful attempt is never recorded as ACCEPTABLE": the refusal leaves the component's
    state and its override untouched, and no audit event of type `OVERRIDE` is written for a failed
    attempt.
  - *Edge* "override of an UNDER weight": allowed, shown as such. The override gate removes
    `WEIGHT_OUT_OF_TOLERANCE` and **no** other reason, so an `UNDER` reading is overridable exactly
    as an `OVER` reading is; the classification that is reported stays `UNDER`, so the record shows
    that the material was short.

### Points for Your Review

1. **The override gate reuses the confirmation gate; it does not fork it.** Bolt 022's gate already
   answers "what is missing?" for the session-side conditions and the scale-side conditions. The
   override asks the same question and then removes exactly one of the answers:
   `WEIGHT_OUT_OF_TOLERANCE`. The alternative — a second, parallel gate for overrides — would have
   two places that know the preconditions, and the two could disagree about when a weighing is
   ready.
2. **The scale-side conditions are not overridable.** A supervisor judges the **weight**, not the
   instrument. A scale that is not answering, a reading that has not settled, or a scale that is out
   of calibration block the override as firmly as they block the ordinary confirmation. The
   alternative — letting a supervisor override a broken scale — was rejected: the whole point of
   the confirm gate is that the station does not record a number it cannot trust, and the supervisor's
   authority is about the tolerance, not about the hardware.
3. **A reading that is within the tolerance cannot be overridden.** The gate refuses with
   `OVERRIDE_NOT_ALLOWED`. The reason is that an override on the record says "this weighing was out
   of tolerance and a supervisor said so". If the weighing was within tolerance, the override would
   say something false, and it would put a second, contradictory authorisation on a component that
   was already fine. The ordinary confirmation is the right path there.
4. **The override lives on the component, per attempt, like the preconditions.** ADR-3's reasoning
   applies unchanged: the authorisation is about one weight of one chemical, so it is stored inside
   the component document and it is reset by `selectComponent` beside the preconditions and the live
   measurement. The component's state becomes `OVERRIDDEN`, which already forbids a second selection
   of it (invariant 4).
5. **The audit event's actor is the supervisor.** The operator ran the flow; the supervisor made the
   exception. The audit trail is about accountability, so the event names the person who authorised
   it. The operator is still named in the session and on the weighing record.
6. **A refused override leaves no audit event.** This is the answer to the question bolt 022's
   report left open. Bolt 022 found that the audit vocabulary has no type for "a confirmation was
   refused" and asked a human whether one should exist. This bolt's answer is **no**, for the
   override: a refusal changes nothing, so there is nothing to record, and the `OVERRIDE` type
   would be a lie — an event of type `OVERRIDE` that describes an override that did not happen.
   The refusal is visible in the response, and the supervisor authoriser's own log records the
   refused attempt with its reason (without the PIN), which is where an investigation of a refused
   attempt belongs. Adding a type such as `OVERRIDE_REFUSED` to the shared vocabulary is a separate,
   product-level decision that this bolt does not take on its own.
7. **The weighing record is not written by this bolt.** Bolt 023 owns the immutable weighing
   record, and it is not merged yet. This bolt therefore records the override on the **session** —
   the component's state becomes `OVERRIDDEN` and the authorisation is stored on the component —
   and the outcome the route returns carries the result `OVERRIDDEN`. When bolt 023 lands, it reads
   the component's `OVERRIDDEN` state and its `override` and writes them into the record. The
   override is the only thing this bolt adds to the session; the record is bolt 023's business.
8. **No ADR is proposed.** The decisions here — the override living on the component, the gate
   reusing bolt 022's gate, the refusal leaving no audit event — follow the patterns bolts 020, 022
   and 004 already established, and ADR-1 (the quantity brand) and ADR-3 (the preconditions belong
   to the attempt) constrain the model and are honoured. The one decision with a genuine trade-off
   is the audit vocabulary question in point 6, and it is answered here rather than deferred.
