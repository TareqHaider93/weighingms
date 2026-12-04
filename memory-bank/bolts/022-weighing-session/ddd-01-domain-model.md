---
stage: model
bolt: 022-weighing-session
created: 2026-12-04T09:30:00Z
---

## Static Model: weighing-session (bolt 022: identity, lot, container, automatic scale, confirm gate)

Stories covered by this bolt: **003-verify-dyestuff-identity**, **004-confirm-lot-and-container**,
**005-enforce-automatic-scale** and **006-gate-confirmation**.

This bolt **extends** the aggregate bolt 020 built. It does not build a second one. The
`WeighingSession` aggregate root, its `SessionComponent` members and its `SessionRepository` stay
where they are; this bolt adds the precondition state to the component and the confirmation gate to
the session. The four stories of this bolt are the three preconditions and the gate that asks
whether all three hold.

The model below is deliberately narrow. The weighing record, the supervisor override, the quit, the
overshoot handling, the completion and the resume belong to bolts 023 to 027, and they will extend
this same model.

### Entities

- **WeighingSession** (aggregate root, extended by this bolt): *Properties*: `sessionId`,
  `batchId`, `operatorId`, `operatorName`, `startedAt`, `status`, `components`,
  `activeChemicalId`, `measurement`, and — **new in this bolt** — `preconditions`, the per-component
  precondition state, and `gate`, the session's current confirmation verdict.
  *Business Rules*:
  - Every rule bolt 020 stated still holds. This bolt **adds** rules; it never relaxes one.
  - **New**: a component's precondition state belongs to that component alone. It never travels to
    another component and it never survives a switch away from that component.
  - **New**: the confirmation gate is a **derived** value. It is recomputed from the facts every time
    it is asked for, so it can never disagree with the state it was derived from. It is not a stored
    flag.
- **SessionComponent** (entity inside the session, extended by this bolt): *Properties*: the
  bolt-020 properties — `chemicalId`, `name`, `kind`, `sequence`, `targetMg`, `toleranceMg`,
  `proposedLot`, `state` — plus, **new in this bolt**, `preconditions`: the identity, lot and
  container state of this component.
  *Business Rules*:
  - The `state` rules of bolt 020 still hold unchanged.
  - **New**: the preconditions of a component start **unmet** when the session opens and are met one
    by one. They are per component: the identity of Yellow RGB says nothing about the identity of
    Soda Ash.
  - **New**: the **proposed** container is not a confirmed container. The proposal comes from the
    container master (FR-10), and the tare that applies to a reading is the tare of the container
    that was **confirmed**, never the tare of the proposal that was never confirmed.

### Value Objects

- **IdentityState**: `UNVERIFIED` or `VERIFIED`. *Constraints*: it is one of the two. It becomes
  `VERIFIED` only when the **active component's own** chemical id is the code that was scanned.
- **LotState**: `UNCONFIRMED` or `CONFIRMED`, carrying the **confirmed lot** alongside the state.
  *Constraints*: the confirmed lot is a non-empty lot string. A confirmation with no lot is not a
  confirmation.
- **ContainerState**: `UNCONFIRMED` or `CONFIRMED`, carrying the confirmed container's id, its tag and
  its **tare in whole milligrams**. *Constraints*: the tare is a whole number of milligrams of zero
  or more (ADR-1); a confirmed container always carries a tare, because the tare is what makes the
  reading net material.
- **Preconditions**: *Properties*: `identity`, `lot`, `container`. *Constraints*: the three are
  independent. Meeting one never implies another, and the confirmation gate asks about all three
  separately so it can name the one that is missing.
- **ConfirmationBlockReason**: the closed set of the conditions that block a confirmation:
  - `IDENTITY_UNVERIFIED` — the dyestuff identity has not been verified (FR-08).
  - `LOT_UNCONFIRMED` — the lot has not been confirmed (FR-09).
  - `CONTAINER_UNCONFIRMED` — no container has been confirmed (FR-10).
  - `WEIGHT_OUT_OF_TOLERANCE` — the reading is `UNDER` or `OVER` (FR-24, FR-11's classification).
  - `READING_NOT_STABLE` — the reading has not settled (FR-16).
  - `SCALE_UNAVAILABLE` — the selected scale is not answering (FR-38).
  - `SCALE_OUT_OF_CALIBRATION` — the selected scale is past its calibration due date (FR-13).
  - `WRONG_SCALE` — the confirmation names a scale other than the one the rule selects (FR-14).
  *Constraints*: it is one of the eight. The gate reports **every** reason that applies, not only the
  first, so the operator sees the whole picture at once.
- **SelectedScale**: *Properties*: the scale's `id`, its `name` and the `targetMg` the selection was
  made for. *Constraints*: the scale is **derived** from the component's target through the shared
  kernel's `selectScale` and the configured threshold; the operator never names it. A threshold
  changed mid-session therefore applies on the **next** selection of the component (the edge case of
  story 005), because the scale is derived at that moment and not frozen at the start.
- **ConfirmationVerdict**: *Properties*: `canConfirm`, `reasons`, `message`, `scaleId`, `scaleName`.
  *Constraints*: `canConfirm` is true exactly when `reasons` is empty. It is a value, not an
  exception: the UI asks for it as often as it likes and nothing is written.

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
  7. **New**: the preconditions of a component are reset when the operator switches away from it and
     back. A verification belongs to the attempt it was made for: the barcode of Yellow RGB says
     nothing about the identity of the component the operator has just moved to. This is the edge
     case of story 003, and it makes the preconditions **per attempt**, not per component.
  8. **New**: a component may only be verified against the component that is **active**. A scan
     while no component is active is refused.
  9. **New**: the confirmed container of a component carries the tare that applies to that
     component's readings. The tare is never taken from a proposal that was not confirmed.
  10. **New**: a confirmation is accepted only when the gate reports no reason. The gate is computed
      from the **submitted** reading, not from the last reading the scale happened to broadcast
      (the edge case of story 006).

### Domain Events

- **IdentityVerified**: *Trigger*: the active component's own barcode is scanned. *Payload*:
  `sessionId`, `chemicalId`, `scannedCode`.
- **IdentityMismatch**: *Trigger*: a barcode of a different chemical is scanned while a component is
  active. *Payload*: `sessionId`, `chemicalId`, `scannedCode`, `expectedCode`. **Nothing changes**:
  the identity stays unverified and the confirmation stays blocked.
- **LotConfirmed**: *Trigger*: the operator confirms the proposed lot. *Payload*: `sessionId`,
  `chemicalId`, `lot`.
- **ContainerConfirmed**: *Trigger*: the operator confirms the proposed container or scans a
  container tag. *Payload*: `sessionId`, `chemicalId`, `containerId`, `tag`, `tareMg`.
- **ContainerRejected**: *Trigger*: a container tag names no known container, or one that is out of
  service. *Payload*: `sessionId`, `chemicalId`, `scannedCode`, `reason`. Nothing changes.
- **ConfirmationRefused**: *Trigger*: the gate reports a reason. *Payload*: `sessionId`,
  `chemicalId`, `reasons`, `scaleId`. The attempt is **not** recorded as a weighing; the record is
  bolt 023's business and only an accepted confirmation creates one.
- **ConfirmationAccepted**: *Trigger*: the gate reports no reason. *Payload*: `sessionId`,
  `chemicalId`, `netMg`, `scaleId`, `lot`, `containerId`, `tareMg`. This bolt **accepts** the
  confirmation; it does not yet write the record — that is bolt 023.

### Domain Services

- **IdentityVerifier**: *Operations*: verify the identity of the active component against a scanned
  code. *Dependencies*: the session repository.
  *Rules*:
  - The scan must name the **active component's own** chemical id. A scan of any other chemical is a
    **mismatch**: it is refused with its own error and the identity stays unverified.
  - A component that is not active cannot be verified. There is nothing to verify against.
  - Verifying the right chemical moves the identity to `VERIFIED` and nothing else changes.
  - The identity is **per attempt**: switching to another component and back leaves the identity
    unverified.
- **LotConfirmer**: *Operations*: show the proposed lot; confirm it; report the confirmed lot.
  *Dependencies*: the session repository.
  *Rules*:
  - The proposed lot is the one the recipe gave. It is **displayed**, not confirmed: the operator
    confirms it (D-10).
  - Confirming a component with **no** proposed lot is refused with a clear message. A component with
    no lot cannot be weighed, and the operator has to be told why rather than shown an empty field.
  - The confirmed lot is the one the operator confirmed, not necessarily the proposed one.
- **ContainerConfirmer**: *Operations*: show the proposed container; confirm it; accept a scanned
    container tag. *Dependencies*: the container service (bolt 006), the session repository.
  *Rules*:
  - The proposed container comes from the container master, with its known tare.
  - A scanned container tag **replaces** the proposal, and the **tare of the scanned container**
    applies from that moment. The proposal's tare never applies once a different container has been
    scanned.
  - A tag that names no known container, or one that is out of service, is **rejected**: the
    confirmation is refused and the previously confirmed container stays in force. A bad scan must
    not undo a good confirmation.
  - Confirming the proposed container makes it the confirmed container, with the proposal's tare.
- **ScaleSelector**: *Operations*: choose the scale for a component's target; report the chosen
  scale. *Dependencies*: the configuration service (the threshold and the scale profiles).
  *Rules*:
  - The scale is chosen by the **shared kernel's** `selectScale` against the configured threshold and
    the two scale profiles. The kernel owns the rule; this service only supplies the configuration.
  - The operator **never** names the scale. There is no route and no operation that takes a scale
    from the caller for the purpose of choosing one (FR-14).
  - The scale is derived at the moment it is needed, so a threshold changed mid-session applies on
    the **next** selection of the component.
- **ConfirmationGatekeeper**: *Operations*: judge a confirmation attempt; report the gate without
    attempting anything. *Dependencies*: the session repository, the scale service (the reading, the
    stability, the availability and the calibration), the shared kernel's classifier.
  *Rules*:
  - The gate is asked about **the submitted reading**. If the weight changed between the check and
    the save, **the submitted reading is the one evaluated** — the last reading the scale broadcast
    is never substituted for the one the operator confirmed.
  - The reading is classified with the shared kernel's `classify` against the component's target and
    tolerance and the selected scale's profile. A reading outside the band is `WEIGHT_OUT_OF_TOLERANCE`.
  - A confirmation that names a scale other than the one the rule selects is refused with
    `WRONG_SCALE`, whatever the reading says.
  - The preconditions are the session's own: the identity, the lot and the container of the active
    component.
  - **Every** missing condition is reported, and the refusal names it. A refusal that says only
    "not allowed" leaves the operator with nothing to act on.
  - The gate writes nothing. The attempt's own audit event belongs to the attempt.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods* — **unchanged** from bolt 020:
  `findOpenByBatchId(batchId)`, `findById(sessionId)`, `save(session)`.
  - **New**: the repository stores the component's precondition state with the component, in the
    same document. The preconditions have no life outside their component, so they are never read or
    written on their own.
  - The repository **validates** what it reads: a stored component with a precondition state the
    station does not know is refused rather than trusted, exactly as bolt 020 refuses an unknown
    component state.

### Ubiquitous Language

- **Identity**: the proof that the material on the scale is the material the recipe asked for. It is
  established by scanning the dyestuff's own barcode.
- **Verified**: the identity has been established for the current attempt.
- **Mismatch**: a scan of a chemical other than the active component's. The identity stays
  unverified and the confirmation stays blocked.
- **Proposed lot**: the lot the recipe offers. The operator confirms it; the system does not accept
  it on the operator's behalf (D-10).
- **Confirmed lot**: the lot the operator confirmed. It goes on the weighing record.
- **Proposed container**: the container the container master offers, with its known tare.
- **Confirmed container**: the container that is really in use. **Its** tare applies to the readings.
- **Tare**: the weight of the empty container, in whole milligrams. Subtracted from the gross weight,
  so the reading is the net material.
- **Automatic scale**: the scale the rule selects for the component's target. There is no manual
  choice (FR-14).
- **Gate**: the server's verdict on a confirmation attempt. It names every condition that is missing.
- **Acceptable**: the reading is within the tolerance band, inclusive of both edges.
- **Refused**: the confirmation was not accepted. Nothing was recorded.

### Coverage of the Stories

- **003-verify-dyestuff-identity**
  - "the active component's barcode is scanned → identity is VERIFIED": `IdentityVerifier`, and the
    identity state on the component.
  - "a different chemical is scanned → a mismatch error and the confirmation stays blocked":
    `IdentityVerifier` refuses with its own error and changes nothing; the gate still reports
    `IDENTITY_UNVERIFIED`.
  - "identity unverified → confirmation refused": the gate's `IDENTITY_UNVERIFIED` reason.
  - *Edge* "verified identity then switch component → verification resets": invariant 7, and the
    reset in `selectComponent`.
- **004-confirm-lot-and-container**
  - "the proposed lot is displayed for confirmation": `LotConfirmer`; the proposed lot is already on
    the component, and the view carries it.
  - "the lot is unconfirmed → confirmation refused": the gate's `LOT_UNCONFIRMED` reason.
  - "a container tag is scanned → it replaces the proposed container and its tare applies":
    `ContainerConfirmer` and the confirmed container's tare.
  - "an unknown container is scanned → rejected": `ContainerConfirmer` refuses with the container
    service's own refusal.
  - *Edge* "no lot available for the dyestuff → confirmation blocked with a clear message":
    `LotConfirmer` refuses a confirmation with no proposed lot, and the gate reports
    `LOT_UNCONFIRMED`.
- **005-enforce-automatic-scale**
  - "Yellow RGB requires the Precision Scale; a confirmation naming the Heavy-Duty Scale is refused":
    `ScaleSelector` chooses the Precision Scale for 94 000 mg, and the gate refuses a different scale
    with `WRONG_SCALE`.
  - "the weighing screen has no scale-change control": there is **no** route and **no** operation
    that changes the scale of a component. The absence is asserted by the API test that walks the
    route table.
  - *Edge* "a threshold changed mid-session → applies on the next selection of the component": the
    scale is derived when it is needed, not frozen at the start.
- **006-gate-confirmation**
  - "UNDER or OVER → refused with WEIGHT_OUT_OF_TOLERANCE": the gate's classification reason.
  - "a direct API confirmation of 94.6 g for Yellow RGB → refused": the same reason, reached through
    the route.
  - "identity, lot, container, stability, scale connection and calibration not all satisfied → refused
    naming the missing condition": the gate reports **every** reason.
  - "all satisfied → accepted": the gate's empty reason list.
  - *Edge* "the weight changes between the check and the save → the submitted reading is the one
    evaluated": the gate classifies the submitted reading, never the broadcast one.

### Points for Your Review

1. **The preconditions are per attempt, not per component.** Story 003's edge case — "verified
   identity then switch component → verification resets" — says the verification is lost when the
   operator moves away. The reading chosen is that the preconditions belong to the **attempt**: they
   are reset by `selectComponent`, exactly as the live measurement is, and they are re-established
   for the component the operator comes back to. The alternative reading — that only the *active*
   component's identity resets and a component you come back to keeps its verification — was
   rejected because the story says "verification resets" without qualification, and because a
   verification is evidence about a physical bag of material that may have been swapped while the
   operator was elsewhere.
2. **A refused scan changes nothing.** A mismatched barcode and an unknown container tag are both
   refusals that leave the session exactly as it was. The alternative — clearing the identity when a
   wrong barcode is scanned — was rejected: the operator may scan a label twice, and a wrong scan
   must not be able to destroy a verification the operator has already earned.
3. **The gate reports every reason, not the first.** FR-24's wording is a list of conditions that
   must all hold, and the story asks the refusal to name "the missing condition". The gate returns
   the whole list so that one round trip tells the operator everything that is wrong.
4. **The scale is derived, never stored on the component.** Storing it would freeze it at the start
   of the session, which contradicts story 005's edge case ("a threshold changed mid-session applies
   on the next selection of the component"). Deriving it costs a configuration read, which the
   configuration service already makes cheap.
5. **The gate writes nothing and throws nothing.** It returns a verdict. The attempt's own audit
   event is a decision for the bolt that owns the attempt's record, and the record itself is bolt
   023's. This bolt accepts the confirmation and stops there.
6. **The weight submitted is the weight judged.** The service does not read the scale to get "the
   current weight" for the confirmation; it judges the weight the caller submitted. The scale is read
   for the **scale-side** facts (stability, availability, calibration) and for nothing else. This is
   what makes the 94.6 g refusal work: the caller submits 94.6 g and 94.6 g is judged, whatever the
   scale is showing.
7. **No ADR is proposed.** The decisions here — the preconditions living on the component, the gate
   returning a verdict rather than throwing, the scale being derived — follow the patterns bolts
   020 and 014 already established, and ADR-1 (the quantity brand) and ADR-2 (the rounding rule)
   constrain the model and are honoured. The tolerance **unit mismatch** between bolt 002 (whole
   percent) and bolt 005 (basis points) is a known cross-unit issue; this bolt uses the tolerance
   that the **recipe** carries, so it never has to convert between them.
