---
bolt: 023-weighing-session
created: 2026-12-04T11:50:00Z
status: accepted
superseded_by:
---

# ADR-4: The record is written before the session says WEIGHED

## Context

Bolt 023 turns an accepted confirmation into an immutable weighing record (FR-25, story
007-record-confirmed-weighing). Two facts have to be written: the **record**, which lives in its own
store, and the **session's** component state, which becomes `WEIGHED` and carries the record's id.

The story is explicit about the order:

> **Given** the record is not yet persisted, **When** the UI asks, **Then** it is not shown as
> WEIGHED

and its edge case is explicit about the failure:

> | Database unavailable | Confirmation is refused; nothing looks successful |

So the question is not *whether* the two writes happen — they must — but **in which order**, and
**what the station does when one of them fails**.

There are three ways to arrange it:

- **Record first, session second.** The record is appended; then the component is marked `WEIGHED`
  with the record's id; then the session is saved; then the answer is sent.
- **Session first, record second.** The component is marked `WEIGHED`; then the record is appended;
  then the session is saved; then the answer is sent.
- **Both in one transaction.** The record and the session are written together, so they can never
  disagree.

MongoDB does offer multi-document transactions, and the data-stack standard mentions them
explicitly: "The single-node replica set makes multi-document transactions available, for example
saving a confirmed weighing together with its sync entry." The write-back of a weighing to OrgaTEX
is the "sync entry" the standard has in mind. The record and the session are a different pair: one
is an immutable fact and the other is working state.

## Decision

The record is written **first**. The session is updated to `WEIGHED` **second**. The answer is sent
**third**.

- The record is appended to the record store.
- Only then is the component marked `WEIGHED` and given the record's id.
- Only then is the session saved and the answer sent.

A failure at any point leaves the station in a state that is **true**: a record that was not
written leaves no `WEIGHED` component, and a `WEIGHED` component always has a record behind it.

**The two writes are not in a transaction.** They are two writes in an order, and the order is
chosen so that every partial failure is on the safe side.

### Why not a transaction

- The record is in the **protected** set (`PROTECTED_MODELS`). A protected model refuses `upsert`,
  which is what Prisma's transaction helper uses to write a row that may already exist. Writing an
  immutable record through an upsert would mean either weakening the guard for the model or using
  the raw command path the data-stack standard explicitly rules out ("Raw database commands are not
  covered by this guard, so repositories must never expose them").
- The session's save is an **upsert** by design — bolt 020 wrote it that way so a session can be
  updated in place. It is working state, and an upsert is right for it.
- A transaction that rolls back would leave the operator with nothing: no record and no `WEIGHED`
  state. That is *also* correct, but it costs a transaction on the hottest path in the station
  (every confirmation) and it couples the lifetime of the immutable record to the lifetime of the
  mutable session. The two have different reasons to exist and different reasons to fail.
- The one failure that the order cannot protect against — the record is written and the session
  save then fails — is repaired by the next read: the session still says `ACTIVE`, the operator
  presses Confirm again, and the service finds the record that is already there and refuses with
  `WEIGHING_RECORD_EXISTS` rather than writing a second one. **The duplicate check is the repair
  mechanism**, and it is what makes the non-transactional order safe.

### Why not session first

Writing the session first would create a window in which the browser could read `WEIGHED` for a
component whose record was never written. If the process died in that window — and a database
that has just refused a write is a good candidate to die — the session would say `WEIGHED` for
ever, with no record behind it, and the batch could be completed (bolt 026) on the strength of a
weighing that never happened. That is exactly the failure the story's edge case forbids.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Record first, session second (chosen) | A `WEIGHED` component always has a record; a failed write leaves nothing that looks successful | Two writes, not one; a failure between them leaves a record with no `WEIGHED` component | The failure between them is repaired by the duplicate check, and the other failure mode is the one the story forbids |
| Session first, record second | The component looks weighed as early as possible | A window in which `WEIGHED` has no record; a crash there is permanent | The story's criterion is about exactly this window |
| Both in one MongoDB transaction | The two can never disagree | The record is a protected model and cannot be upserted; a transaction couples the immutable record to the mutable session; the hottest path pays for it | The immutable record and the working session have different reasons to fail, and the order already keeps every partial failure on the safe side |
| The record's id is derived, and the session is the source of truth | One write | The session document would hold an immutable thing inside a mutable upsert | The session's own `save` would rewrite the record's fields on every change |

## Consequences

### Positive

- The story's criterion is true **by construction**, not by care: the session's `WEIGHED` state is
  only ever written after the record is in the store.
- The database being unavailable refuses the confirmation with a 503 and leaves the component
  `ACTIVE`. Nothing anywhere says the weighing succeeded.
- A crash between the two writes leaves a record that the next confirmation finds and refuses to
  duplicate. The operator is told that this component already has a record.
- The hot path is two ordinary writes with no transaction overhead.

### Negative

- A crash between the two writes leaves an **orphan record**: a record whose component is still
  `ACTIVE`. The record is true — it says what was weighed — but the session does not yet say so.
  The duplicate check turns the next confirmation into a clear refusal instead of a second record.
- The repair is **not automatic**. Nothing reconciles the orphan record with the session; the next
  confirmation surfaces it. A reconciliation job is not this bolt's business, and bolt 026's
  completion rule will find the component still `PENDING` and refuse to complete the batch.

### Risks

- **An orphan record is invisible to the operator.** Mitigation: the refusal on the second
  confirmation names the record that already exists, so the operator is told what happened rather
  than being asked to press Confirm again. A later bolt that adds a "show the record of this
  component" query will make the orphan visible without a repair.
- **A future bolt adds a second write to the confirmation path and puts it in the wrong place.**
  Mitigation: the order is written into the aggregate as an invariant and asserted by the service's
  tests, which check the **order of the calls** and not only the end state.

## Related

- **Stories**: 007-record-confirmed-weighing (the criterion and the edge case that force the
  order), 009-quit-component (the write that must **not** happen)
- **Standards**: data-stack standard (the record is a "self-contained, immutable snapshot"; the
  protected-model guard); coding standards (typed errors, the repository pattern)
- **Previous ADRs**: ADR-1 (the quantity brand — every quantity on the record is whole
  milligrams); ADR-3 (the preconditions belong to the attempt — the quit clears them because it
  ends the attempt)
- **Next bolts**: 024 (the supervisor override writes a record and must follow the same order), 026
  (the completion reads the components' states, and therefore depends on a `WEIGHED` component
  always having a record)

  **Amended by ADR-2 of bolt 026**
  (`memory-bank/bolts/026-weighing-session/adr-2-the-result-vocabulary-of-an-overridden-record.md`).
  The sentence above originally read that bolt 024 "writes a record with a result of `OVERRIDDEN`".
  The **order** this ADR pins is unchanged and still governs every path that writes a weighing
  record. The **result vocabulary** is corrected: an overridden weighing's record keeps a `result`
  that is the *measurement* — `UNDER` or `OVER` — and carries the *decision* in a separate
  `override` field holding the supervisor, the reason and the time. The shared kernel's
  `WeightClassification` is not extended and `WEIGHING_RESULTS` still has three values. See ADR-1
  of bolt 026 for the shape.
