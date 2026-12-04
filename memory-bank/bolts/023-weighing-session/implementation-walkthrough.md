---
stage: implement
bolt: 023-weighing-session
created: 2026-12-04T12:30:00Z
---

# Implementation Walkthrough: weighing-session (bolt 023)

This walkthrough records what was built, where it lives and why each piece is the way it is. It is
the stage-4 companion to `ddd-01-domain-model.md` and `ddd-02-technical-design.md`.

## The shape of the change

Bolt 023 **extends** bolt 022's module. Nothing was renamed, nothing was repurposed, and no second
session was built. The changes fall into three groups:

1. **A new thing** — the weighing record, with its own port, its own Prisma model and its own
   stores.
2. **Two new operations on the existing aggregate** — `recordWeighing` and `quitComponent` — plus
   one new field on the component, `recordId`.
3. **One new route** — the quit — and one changed answer — the confirm route's body grows a
   `record`.

## What was built

### The record: a separate aggregate with a separate port

`src/api/src/weighing-session/weighing-record.ts` (new) holds the record itself:

- `WeighingResult` — the closed set `ACCEPTABLE`, `UNDER`, `OVER`, checked with
  `isWeighingResult`.
- `ToleranceBand` and `toleranceBand(targetMg, toleranceMg)` — the acceptable band as **two
  absolute edges**, with the lower edge clamped at zero.
- `WeighingRecordDraft` — the facts of a weighing before they become a record.
- `WeighingRecord` — the draft plus a `recordId` and a `correctsRecordId`.
- `createWeighingRecord(recordId, draft, correctsRecordId?)` — the **only** place a record is
  made. It refuses a draft with no id, session, batch, chemical, scale, operator or timestamp; a
  result the station does not know; a quantity that is not a whole number of milligrams; and an
  inverted band.

`src/api/src/weighing-session/weighing-record-repository.ts` (new) is the port:

```text
append(record)
findById(recordId)
findBySessionId(sessionId)
findBySessionAndChemicalId(sessionId, chemicalId)
```

There is **no update and no delete**. The immutability is in the shape of the port, not only in the
implementation: a caller cannot express "change this record", because there is no method for it.

### The two layers of immutability

1. **The port.** No update, no delete.
2. **The protected model.** `WeighingRecord` joins `PROTECTED_MODELS` in
   `src/api/src/persistence/prisma-client.ts`, so the client extension refuses `update`,
   `updateMany`, `updateManyAndReturn`, `upsert`, `delete` and `deleteMany` on it with
   `RECORD_IMMUTABLE` (409).

This is the same two-layer arrangement the audit trail already has, which is what the data-stack
standard asks for.

### The aggregate: two new operations

`src/api/src/weighing-session/weighing-session.ts` gained:

- `SessionComponent.recordId` — the id of the record written for the component, or null. It is
  set **only** after the record is persisted.
- `recordWeighing(session, chemicalId, recordId)` — marks the component `WEIGHED`, gives it the
  record's id and clears the live measurement (the reading is in the record now). It refuses a
  component that already has a record (`WEIGHING_RECORD_EXISTS`) and one that is not active.
- `quitComponent(session, chemicalId)` — puts the component back to `PENDING`, clears its
  preconditions and clears the live measurement. It writes **no** record and leaves the batch and
  the other components alone. It refuses a component that is not active
  (`NO_ATTEMPT_TO_QUIT`) and one that has already been weighed
  (`COMPONENT_ALREADY_WEIGHED`).
- The typed refusals `weighingRecordExists`, `componentAlreadyWeighed` and `noAttemptToQuit`.

The quit's reset of the preconditions reuses the aggregate's own `unmetPreconditions()`, which is
what `selectComponent` already uses — one rule for "the evidence of an attempt is gone", not two.

### The service: the order that matters

`src/api/src/weighing-session/weighing-session-service.ts` gained:

- The `records` and `audit` dependencies, both optional so a session wired before they existed
  still works; the API always hands them in.
- `newRecordId` — how the record ids are made, a uuid by default and a test's own.
- `writeRecord(...)` — the duplicate check, the band, the snapshot and the write.
- `readRecipe(batchId)` — the recipe's own identity for the record.
- `recordAbandon(...)` — the `ABANDON` audit event of a quit.
- `quitComponent(sessionId, chemicalId, actor)` on the service interface.
- `ConfirmationOutcome.record` — the record that was written.

The order inside `confirmWeighing` is the whole of the acceptance criterion (ADR-4):

```text
1. judge the attempt with the gate        (nothing written)
2. append the record                      (the immutable thing)
3. mark the component WEIGHED             (the session's own state)
4. save the session
5. send the answer
```

Step 2 comes before step 3. A failure at step 2 throws before the session is touched, so the
component stays `ACTIVE` and nothing anywhere says the weighing succeeded.

The order inside `quitComponent` is:

```text
1. refuse a component that is not active
2. write the ABANDON audit event          (awaited)
3. save the session
4. send the answer
```

The audit event is awaited: the audit service fails with 503 when it cannot write, and an abandon
must not happen without its record.

### The routes

`src/api/src/weighing-session/weighing-session-routes.ts` gained one route:

```text
POST /weighing-session/sessions/:sessionId/components/:chemicalId/quit
```

It takes no body, answers the session body, and refuses with 400 (no id), 404 (no such session or
another operator's) and 409 (not the active one, or already weighed).

The confirm route's **path and refusals are unchanged**; only its answer grew a `record`.

### The stores

- `src/api/src/weighing-session/prisma-weighing-record-repository.ts` (new) — appends and reads,
  never updates or deletes. Every value that comes back from the database is validated: an unknown
  result, a quantity that is not a whole number of milligrams, a missing operator and a malformed
  correction are all refused rather than trusted.
- `src/api/src/weighing-session/testing/in-memory-weighing-record-repository.ts` (new) — the
  in-memory stand-in, append-only like the port.

### The Prisma schema

`src/api/prisma/schema.prisma` gained the `WeighingRecord` model: the record's own id, the session
and the batch, the recipe's id and name, the chemical, the target, the actual, the two band edges,
the scale, the result, the lot, the container and its tag, the tare, the operator, the moment it
was confirmed and the record it corrects. It is indexed by session, by batch and by session and
chemical. The change is **additive**: no existing model changed shape and no existing data is
touched.

The `WeighingSession` model needed **no new column**: the components are already stored as a JSON
list, and the component document grows a `recordId` field inside it, beside the state it belongs
to.

### The wiring

- `src/api/src/main.ts` — the session service is given the record repository and the audit service.
- `src/api/src/app.ts` — **unchanged**. The service is already a dependency of the app, and the
  quit route sits inside the module's own router.

## The two stories, and where each criterion lives

### Story 007 — record the confirmed weighing

| Criterion | Where it is satisfied |
|-----------|----------------------|
| The record stores batch, recipe, chemical, target, actual, tolerance min and max, scale, result, lot, container, tare, operator and time | `WeighingRecord` and `writeRecord` |
| An update or delete is impossible; a correction is a new record referencing the original | The port has no update and no delete; the model is protected; `correctsRecordId` names the original |
| A second confirmation of the same component creates no second record | `findBySessionAndChemicalId` before the write, and `recordWeighing`'s own check |
| The record is not yet persisted → the UI is not shown as WEIGHED | The order in `confirmWeighing` (ADR-4) |
| *Edge* the database is unavailable → the confirmation is refused and nothing looks successful | `WEIGHING_RECORD_WRITE_FAILED` (503) thrown before the session is touched |

### Story 009 — quit the component

| Criterion | Where it is satisfied |
|-----------|----------------------|
| The component returns to PENDING and the measurement resets | `quitComponent` in the aggregate |
| No weighing record exists and an ABANDON audit event does | `recordAbandon` writes the event; the quit writes no record |
| *Edge* quit after identity was verified → the verification resets | The quit clears the preconditions, exactly as ADR-3 says an attempt's evidence goes when the attempt ends |
| The quit does not leave the batch | The session stays `ACTIVE`; the outside system's write side is never called |

## What was deliberately left out

- **The supervisor override** (bolt 024). `OVERRIDE` is already in the audit vocabulary and this
  bolt does not write it.
- **The corrections workflow.** The record can carry `correctsRecordId`, and the record factory
  accepts one, but nothing in the running station writes a correction: the UI that asks for one is
  out of scope.
- **A transaction.** ADR-4 explains why the two writes are ordered rather than transactional, and
  why the duplicate check is the repair mechanism for a crash between them.
- **A reconciliation job** for an orphan record. A later bolt may add one; this bolt surfaces the
  orphan through the duplicate refusal instead.
- **The `WEIGHED` component's record in the session body.** The session carries the record's **id**,
  not the record itself. A later bolt that adds a "show this component's record" query will read it
  from the record store.
