---
stage: model
bolt: 020-weighing-session
created: 2026-12-04T09:00:00Z
---

## Static Model: weighing-session (bolt 020: start a session and select a chemical)

Stories covered by this bolt: **001-start-weighing-session** and **002-select-chemical**. The
remaining stories of unit 009 (identity, lot, container, gating, the record, override, quit,
overshoot, completion and resume) belong to bolts 022 to 027 and will extend this model.

This is the **first bolt of the core domain**. The station's own words — session, component,
active, suggested — become the words of the code. The model below is deliberately small: it
holds the session, the component states and the two operations of this bolt, and it leaves the
gates, the record and the completion to the bolts that own them.

### Entities

- **WeighingSession** (aggregate root): *Properties*: `sessionId`, `batchId`, `operatorId`,
  `startedAt`, `status`, and the components of the batch. *Business Rules*:
  - A session belongs to exactly one batch and exactly one operator, for its whole life.
  - A batch has **at most one open session** at a time. A second start for the same batch never
    creates a second session; it returns the one that is already open.
  - A batch whose open session belongs to **another** operator cannot be started. The refusal
    names the owner, so the operator can go and find them.
  - The session starts with the batch's recipe: every component of the recipe is in the session
    from the beginning, in recipe order.
  - A session moves from `ACTIVE` to `COMPLETED` only when every component is `WEIGHED` or
    `OVERRIDDEN` (FR-30). This bolt does not implement that move; it owns the state that the
    move will read.
- **SessionComponent** (entity inside the session): *Properties*: `chemicalId`, `name`, `kind`,
  `sequence`, `targetMg`, `toleranceMg`, `proposedLot`, `state`. *Business Rules*:
  - The state is one of `PENDING`, `ACTIVE`, `WEIGHED`, `OVERRIDDEN` (FR-06). The session owns
    these four states; only `PENDING` and `ACTIVE` are reachable by this bolt.
  - **Exactly one** component of a session is `ACTIVE` at a time. Selecting a component makes it
    the active one and moves the previous active one back to `PENDING`.
  - A `WEIGHED` component cannot be selected. Selecting one changes nothing at all.
  - The component keeps the recipe's own target and tolerance, in whole milligrams (ADR-1).

### Value Objects

- **ComponentState**: the four states above. *Constraints*: it is one of the four, and the
  session is what decides which transition is allowed.
- **SessionStatus**: `ACTIVE` or `COMPLETED`. *Constraints*: a session that has not completed is
  active; the completed state belongs to the completion bolt.
- **SuggestedComponent**: *Properties*: the `chemicalId` of the component to suggest, or none.
  *Constraints*: the suggestion is **the first `PENDING` component in recipe order** (D-5, FR-07).
  It is a derived value, never a stored flag, so it cannot go stale: it is recomputed from the
  component states every time it is asked for.
- **LiveMeasurement**: *Properties*: the measurement state that belongs to the active component.
  *Constraints*: it belongs to exactly one component at a time. **Switching components resets
  it** — the new component starts with no measurement, because the previous component's reading
  was taken for a different chemical and means nothing for the new one (FR-07).

### Aggregates

- **WeighingSession**: *Members*: the session itself and its `SessionComponent`s.
  *Invariants*:
  1. At most one component is `ACTIVE`.
  2. The component list is exactly the batch's recipe, in recipe order, and never changes while
     the session is open.
  3. A session is bound to one batch and one operator.
  4. A component that is `WEIGHED` or `OVERRIDDEN` is never selected again, so a weighed
     component can never become `ACTIVE`.
  5. The live measurement belongs to the active component, and is reset when the active component
     changes.
  6. The suggestion is always the first pending component in recipe order.

### Domain Events

- **SessionStarted**: *Trigger*: a session is opened for a batch. *Payload*: `sessionId`,
  `batchId`, `operatorId`, `startedAt`.
- **SessionReused**: *Trigger*: a start is attempted for a batch that already has an open session.
  *Payload*: `sessionId`, `batchId`, `operatorId`. Nothing is created; the existing session is
  returned.
- **ComponentSelected**: *Trigger*: a pending component becomes the active one. *Payload*:
  `sessionId`, `chemicalId`, `sequence`. When the switch abandons a running reading, the event
  carries the component that was abandoned.
- **MeasurementReset**: *Trigger*: the active component changes. *Payload*: `sessionId`,
  `chemicalId`, the component that was abandoned. The abandoned attempt leaves **no record** — it
  was never confirmed, so there is nothing to record.

The events describe what happened. The audit service (unit 002) records the exceptional ones; this
bolt does not write audit events, because nothing here is privileged or exceptional yet.

### Domain Services

- **SessionStarter**: *Operations*: open a session for a batch and operator; return the open
  session for a batch when one is already open. *Dependencies*: the session repository, the
  eligibility check (unit 008), and the OrgaTEX write port for the batch status.
  *Rules*:
  - The batch must be eligible. The check is unit 008's `assertStartable`, so the queue and the
    session always give the same answer.
  - The recipe is read from the outside system and becomes the session's components.
  - An open session for the same batch is **returned**, not recreated. A second start never
    creates a second session and never resets the components already weighed.
  - An open session owned by **another** operator is refused, with the owner named.
  - The batch's status is requested as `WEIGHING` in the outside system. The request is made
    **after** the session exists, so the station never claims a batch it could not open.
- **ComponentSelector**: *Operations*: select a component of the open session; report the
  session's state; report the suggested component. *Dependencies*: the session repository.
  *Rules*:
  - Selecting a pending component makes it the only `ACTIVE` component. The previous active one
    goes back to `PENDING`.
  - Selecting the component that is already active changes nothing.
  - Selecting a `WEIGHED` or `OVERRIDDEN` component changes nothing — the session is exactly as it
    was, down to the live measurement.
  - Selecting while a reading is running **abandons** the previous attempt without a record: the
    live measurement is reset for the new component and nothing is written.
  - The suggested component is the first `PENDING` component in recipe order, or none when
    everything is done.

### Repository Interfaces

- **SessionRepository**: *Entity*: `WeighingSession`. *Methods*:
  - `findOpenByBatchId(batchId)` — the open session of a batch, or null.
  - `save(session)` — writes the session and its components.
  The repository is the **only** way in and out. The domain never sees Prisma, and the domain
  never sees HTTP.

### Ubiquitous Language

- **Session**: one batch's weighing, owned by one operator, from the first component to the last.
- **Open session**: a session that has not been completed. A batch has at most one.
- **Component**: one chemical of the batch's recipe, with its own state.
- **Active**: the component the operator is working on right now. At most one per session.
- **Pending**: a component that has not been started, or whose attempt was abandoned.
- **Weighed**: a component whose weighing was confirmed and recorded.
- **Overridden**: a component whose weighing was confirmed by a supervisor exception.
- **Suggested**: the first pending component in recipe order. A hint for the operator, never a
  restriction (D-5).
- **Live measurement**: the reading state of the active component. It belongs to one component
  and is reset when the operator switches.

### Coverage of the Stories

- **001-start-weighing-session**
  - "a session exists for me and the batch status is requested as WEIGHING": `SessionStarter`
    opens the session and the write port is asked for `WEIGHING`.
  - "a session is already open for the batch → the existing session is returned, not a second
    one": `SessionStarter` finds the open session and returns it.
  - "I am not signed in → refused": the route is behind the session guard; the domain refuses a
    start with no operator.
  - Edge case "a batch with a session by another operator → refused with the owner shown":
    `SessionStarter` refuses with the owner in the details.
- **002-select-chemical**
  - "pending components → exactly one is ACTIVE": `ComponentSelector` and invariant 1.
  - "a WEIGHED component → nothing changes": `ComponentSelector` refuses to move a finished
    component.
  - "switching components resets the live measurement for the new one": the `LiveMeasurement`
    value object and invariant 5.
  - "components remain → the next one in recipe order is marked as suggested": the
    `SuggestedComponent` value object.
  - Edge case "selecting while a reading is running → the previous attempt is abandoned without a
    record": `ComponentSelector` resets the measurement and writes nothing.

### Points for Your Review

1. **The status request comes after the session is saved.** The story says the session exists
   *and* the status is requested as WEIGHING. The order chosen is save-then-request, because the
   outside system is the less important of the two: a batch that is `WEIGHING` with no session
   would strand the batch, while a session whose status request failed can be retried and is
   visible to the operator. If the outside system refuses the transition, the session still
   exists and the failure is reported — the operator's work is not thrown away.
2. **The recipe is snapshotted into the session.** The recipe is read once, at the start, and the
   session keeps its own copy of the target and tolerance. The outside system owns the recipe
   (BRD C-01), but a weighing in progress must not change under the operator's feet when the
   production system edits a recipe. Bolt 023 records the target and tolerance onto the weighing
   record for the same reason.
3. **"Reset the live measurement" is a domain fact, not a call into the scale.** The session owns
   the live measurement state; switching components clears it. The scale's own stream is the
   device's business and is not touched here — the next reading simply belongs to the new
   component. Bolt 022 owns the reading and the scale.
4. **A refused selection is not an error.** Selecting a `WEIGHED` component is a normal thing for
   an operator to tap, so it returns the unchanged session rather than an error. The refusal
   *with* a status change — another operator's session — is an error, because the operator cannot
   continue.
5. **The `COMPLETED` status is modelled but not reachable.** FR-30 belongs to bolt 026. The state
   is in the model so the aggregate's shape is complete, and the invariant that a session may only
   complete with every component weighed is stated here and will be enforced there.
