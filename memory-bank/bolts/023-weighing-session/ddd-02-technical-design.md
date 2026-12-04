---
stage: design
bolt: 023-weighing-session
created: 2026-12-04T11:35:00Z
---

## Technical Design: weighing-session (bolt 023: the weighing record and the quit)

This design turns the static model into a concrete extension of bolt 022's module. It stays at the
level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api` — the same pattern bolt 020
established and bolt 022 extended, extended again rather than replaced.**

The change is *additive*, which is the project's own rule:

- The **domain** file `weighing-session.ts` gains the record's value objects and the aggregate
  operations that write and clear them. The existing types, states and operations keep their names
  and their meanings.
- A **new** domain file `weighing-record.ts` holds the record itself: its type, its draft and the
  rules that turn a draft into a record. The record is a separate aggregate with its own
  repository, so its immutability can live in the shape of the port.
- The **application** file `weighing-session-service.ts` gains the two use cases: `confirmWeighing`
  grows a record, and `quitComponent` is new.
- The **presentation** file `weighing-session-routes.ts` gains one route: the quit. The confirm
  route keeps its path and its body, and its answer gains the record.
- The **infrastructure** files gain a Prisma and an in-memory record repository. The Prisma model
  `WeighingRecord` is **new**, and it joins the protected set.

Rationale:

- The record is **not** part of the session aggregate. The session is working state that changes
  every minute; the record is a fact about the past that does not. Putting a record inside the
  session document would mean one JSON column holding an immutable thing, and the session's own
  `save` — a plain upsert — would rewrite it on every change.
- Immutability is therefore enforced in **two layers**, exactly as the data-stack standard says it
  is for the audit trail: the repository port has no update and no delete, and the Prisma model is
  in `PROTECTED_MODELS`, so the client extension refuses `update`, `upsert` and `delete` on it.
- The **persist-before-report** order is the service's, and it is the order the story demands. The
  record is written first; the session is updated to `WEIGHED` second; the answer is sent third.

### Layer Structure

```text
┌────────────────────────────────────────────────────────┐
│ Presentation: weighing-session-routes.ts                │  HTTP in, HTTP out
├────────────────────────────────────────────────────────┤
│ Application: weighing-session-service.ts                │  the use cases
│               weighing-session-gate.ts                  │  the gate rules (bolt 022)
├────────────────────────────────────────────────────────┤
│ Domain: weighing-session.ts                             │  the aggregate, extended
│         weighing-record.ts                              │  the immutable record, NEW
│         session-repository.ts                           │  the persistence contract
│         weighing-record-repository.ts                   │  the record's contract, NEW
├────────────────────────────────────────────────────────┤
│ Infrastructure: prisma-weighing-session-repository.ts  │  MongoDB through Prisma
│                 prisma-weighing-record-repository.ts   │  MongoDB through Prisma, NEW
│                 testing/in-memory-…                    │  the in-memory stand-ins
└────────────────────────────────────────────────────────┘
```

New and changed files, inside `src/api/src/weighing-session/`:

- `weighing-record.ts` — **new**. The `WeighingRecord` type, the `WeighingResult` set, the
  `ToleranceBand`, the `WeighingRecordDraft`, the factory that builds a record from a draft and the
  typed refusal for an invalid draft.
- `weighing-record-repository.ts` — **new**. The `WeighingRecordRepository` port: `append`,
  `findById`, `findBySessionId`, `findBySessionAndChemicalId`. **No update and no delete.**
- `weighing-session.ts` — **extended**. The component gains `recordId`; the aggregate gains
  `recordWeighing` (the component becomes `WEIGHED` and carries the record's id) and
  `quitComponent` (the component returns to `PENDING`, the preconditions and the measurement are
  cleared). It gains the typed refusals for a component that is already weighed and for a quit with
  no active component.
- `weighing-session-service.ts` — **extended**. `confirmWeighing` grows the record; `quitComponent`
  is new; the dependencies gain `records` and `audit`.
- `weighing-session-routes.ts` — **extended**. One new route, the quit. The confirm route's answer
  gains the record.
- `prisma-weighing-record-repository.ts` — **new**. The Prisma implementation of the record port.
  It appends and reads, and it never updates or deletes.
- `testing/in-memory-weighing-record-repository.ts` — **new**. The in-memory stand-in.
- `src/api/prisma/schema.prisma` — **extended** with the `WeighingRecord` model.
- `src/api/src/persistence/prisma-client.ts` — **extended**: `WeighingRecord` joins
  `PROTECTED_MODELS`.
- `src/api/src/app.ts`, `src/api/src/main.ts` — **extended** to wire the new dependencies.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession`, like every other route of bolt 020.

- **POST /weighing-session/sessions/:sessionId/confirm** — **changed in body, unchanged in path**.
  *Request*: `{ "netMg": 94000, "scaleId": "precision" }`. *Response* 200:
  `{ "accepted": true, "verdict": {...}, "record": {...} }`. *Behaviour*: the confirmation attempt.
  The submitted reading is the one evaluated. The record is written **before** the answer is sent,
  and the component becomes `WEIGHED` only once the record is in the store. *Refusals*: unchanged
  from bolt 022 (400, 404, 409, 422), plus 409 `WEIGHING_RECORD_EXISTS` when the component already
  has a record, and 503 `WEIGHING_RECORD_WRITE_FAILED` when the store cannot take the record.
- **POST /weighing-session/sessions/:sessionId/components/:chemicalId/quit** — **new**. *Request*:
  no body. *Response* 200: the session body — `session`, `active`, `suggested`, `selectedScale` —
  with the component back at `PENDING` and the measurement gone. *Behaviour*: abandons the current
  attempt on the active component. The component returns to `PENDING`, its preconditions are
  cleared, the live measurement is cleared, **no** weighing record is written and an `ABANDON`
  audit event **is** written. The session stays open and the batch is not left. *Refusals*: 400 (a
  path id that names no session or component), 404 (no such session or component; another
  operator's session), 409 (the component is not the active one — there is no attempt to abandon;
  the component has already been weighed — it is finished, not abandoned).

The confirm route's **path and its refusal behaviour are unchanged**. Bolt 022's tests keep
passing; only the answer grows a `record` field.

### The wire shape of the record

```text
{
  "recordId": "rec-3f2a…",
  "sessionId": "session-1",
  "batchId": "B-24187",
  "recipeId": "B-24187",
  "recipeName": "Teal 4C",
  "chemicalId": "DYE-4471",
  "chemicalName": "Remazol Yellow RGB",
  "targetMg": 94000,
  "actualMg": 94000,
  "toleranceMinMg": 93500,
  "toleranceMaxMg": 94500,
  "scaleId": "precision",
  "scaleName": "Precision Scale",
  "result": "ACCEPTABLE",
  "lot": "2026-0387",
  "containerId": "C-12",
  "containerTag": "CT-C-12",
  "tareMg": 214000,
  "operatorId": "op-1",
  "operatorName": "R. Karim",
  "confirmedAt": "2026-12-04T09:12:33.000Z",
  "correctsRecordId": null
}
```

Every quantity is a whole number of milligrams (ADR-1). The band is two **absolute** edges, so a
reader never has to compute anything to know what was acceptable.

## Key Design Decisions

1. **The record is its own aggregate with its own port.**
   - `WeighingRecordRepository` has `append`, `findById`, `findBySessionId` and
     `findBySessionAndChemicalId`. It has **no** `update` and **no** `delete`. A caller cannot
     express a change to a record, because the port does not offer a way to express it.
   - The Prisma model `WeighingRecord` joins `PROTECTED_MODELS`, so the client extension refuses
     `update`, `updateMany`, `upsert`, `delete` and `deleteMany` on it with
     `RECORD_IMMUTABLE` (409). Two layers, exactly as the audit trail has.
   - *Widen, don't repurpose* is a project rule: the new port is added beside the old one and
     nothing is renamed.

2. **The record is written before the session is updated.**
   - The order is: build the draft → append the record → mark the component `WEIGHED` with the
     record's id → save the session → send the answer.
   - A write that fails throws before the session is touched. The component stays `ACTIVE`, the
     answer never reaches the browser, and nothing anywhere says the component was weighed.
   - The order is also what makes the story's criterion literally true: **"the record is not yet
     persisted → the UI is not shown as WEIGHED"**. The session's `WEIGHED` state is only ever
     written after the record is in the store, so a browser that reads the session can never see a
     `WEIGHED` component without a record behind it.

3. **The record's fields are a snapshot, and the band is two absolute edges.**
   - `targetMg` and the band come from the **session's** recipe snapshot, not from the recipe as it
     is in the outside system now. A recipe edited after the weighing does not change the record.
   - `toleranceMinMg = targetMg - toleranceMg` and `toleranceMaxMg = targetMg + toleranceMg`, both
     clamped at zero for the lower edge. FR-25 asks for "tolerance minimum and maximum
     (snapshot)", so the record stores the two edges and nothing has to be derived at read time.

4. **A second confirmation is refused, not merged.**
   - The service asks `records.findBySessionAndChemicalId(sessionId, chemicalId)` before it writes.
     A record that is already there makes the attempt fail with `WEIGHING_RECORD_EXISTS` (409), and
     the refusal names the record that stands.
   - The alternative — returning the first record as the answer — was rejected: the operator
     pressed Confirm twice because something looked wrong, and answering "yes" would tell them the
     second reading was accepted when it was not.

5. **The confirmation's answer carries the record, and the record is what the UI shows.**
   - The confirm route answers `{ accepted, verdict, record }`. The browser shows the component as
     `WEIGHED` with its actual **because the record is in the answer**, not because the state says
     so. The state and the record are the same fact, and the answer carries both.

6. **The quit is one route, one audit event and no record.**
   - `POST /weighing-session/sessions/:sessionId/components/:chemicalId/quit`.
   - The `ABANDON` audit event is written with `type: "ABANDON"`, the operator as the actor, the
     session id, and a detail carrying the batch id, the chemical id and the component's name. The
     event is **awaited**: the audit service fails with 503 when it cannot write, and an abandon
     must not happen without its record — the same rule the scale unit's calibration block follows.
   - **No new audit event type is added.** The vocabulary of bolt 004 already carries `ABANDON`;
     this bolt writes the event the vocabulary already anticipated.

7. **The quit clears the preconditions as well as the measurement.**
   - ADR-3 says the preconditions belong to the **attempt**. The quit ends the attempt, so the
     evidence of the abandoned attempt goes with it. The story's edge case — "quit after identity
     was verified → verification resets" — says exactly this.
   - The implementation reuses the aggregate's own reset: the quit calls the same
     `unmetPreconditions()` that `selectComponent` uses, so there is one rule and not two.

8. **The quit does not leave the batch.**
   - The session's status stays `ACTIVE`, the batch is never moved, and the other components keep
     their states. Nothing in this bolt calls the outside system's write side.

9. **The component's `recordId` is stored in the session's component document.**
   - The `WeighingSession` model needs **no new column**: the components are already stored as a
     JSON list and the component document already grew fields twice (the preconditions in bolt
     022). The record id goes in the component document, beside the state it belongs to.
   - The session holds the id and not the record, so the session stays small and the record stays
     in its own store.

10. **The record id is generated by the service, not by the database.**
    - The record's id is a uuid from the same `newSessionId`-style injection the service already
      uses, so a test can name it. The Prisma model keeps its own string id (MongoDB has no
      autoincrement), as the other models do.

11. **The record's `result` is the classification the gate judged.**
    - The gate already classifies the submitted reading (`ACCEPTABLE`, `UNDER` or `OVER`) and puts
      it in the verdict. The record carries that classification. The record does **not** re-run the
      classifier: one judgement, one answer, no chance of two disagreeing.
    - An `ACCEPTABLE` result is the only one a normal confirmation can produce, because the gate
      refuses `UNDER` and `OVER`. The supervisor override (bolt 024) is what will produce the
      others, and it is a different record with a different result.

12. **The audit service is an optional dependency of the session service.**
    - It is optional for the same reason `containers`, `configuration` and `scales` are: a session
      wired before the audit service existed still works. The API always hands one in.
    - When the audit service is absent, the quit still clears the component and writes no record —
    but there is then no `ABANDON` event, which is a gap the API wiring closes. The **API** always
      has it, so the story's criterion holds in the running station.

## Data Persistence

- **Model** `WeighingRecord` (MongoDB through Prisma): **new**.
  - `id` — the record's own id, a uuid string, `@map("_id")`.
  - `sessionId`, `batchId` — the session and the batch.
  - `recipeId`, `recipeName` — the recipe the component was weighed against.
  - `chemicalId`, `chemicalName`.
  - `targetMg`, `actualMg`, `toleranceMinMg`, `toleranceMaxMg` — whole milligrams.
  - `scaleId`, `scaleName`.
  - `result` — the classification as a string.
  - `lot`, `containerId`, `containerTag`, `tareMg`.
  - `operatorId`, `operatorName`.
  - `confirmedAt` — a date.
  - `correctsRecordId` — the record this one corrects, or null.
  - *Indexes*: `@@index([sessionId])` and `@@index([batchId])`, so a session's records and a
    batch's records are both cheap to read.
  - *Relationships*: none. A record has no life outside itself and references nothing by
    relationship; `correctsRecordId` is a plain id.
- **Protected model**: `WeighingRecord` is added to `PROTECTED_MODELS`, so the client extension
  refuses `update`, `updateMany`, `updateManyAndReturn`, `upsert`, `delete` and `deleteMany` on it
  with `RECORD_IMMUTABLE` (409).
- **Validation on read**: the Prisma repository refuses a stored record the domain cannot use — an
  unknown result, a quantity that is not a whole number of milligrams, a missing operator — exactly
  as the session repository refuses an unknown component state. A malformed record is refused
  rather than trusted.
- **Migration**: `prisma db push` is needed for the new model. It is an **additive** change: no
  existing model changes shape, and no existing data is touched.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, as in bolt 020. A request without a valid token is refused with 401 before any rule runs. |
| Authorization | The session belongs to the operator who opened it. Another operator's session is refused with 404, so its existence is not disclosed to a stranger. The record inherits the session's ownership: a record can only be reached through a session the caller owns. |
| Data at rest | The record is a fact about a weighing: which chemical, how much, which lot, which container, which operator. Nothing secret is stored, and the audit service's own check refuses a detail that looks like a PIN or a token. |
| Input safety | Every id is read and checked at the route boundary. The reading is a whole number of milligrams of zero or more, refused with 400 otherwise. The quit route takes **no** body, so there is nothing to validate in it. |
| Tampering with the record | The record cannot be changed through the port (no update, no delete) or through the client (protected model). A correction is a new record that names the original. |
| Audit trail | The quit writes an `ABANDON` event and it is awaited, so an abandon never happens without its record. The confirm writes no audit event: a successful weighing is recorded in the weighing record itself, which is the stronger record. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | Every quantity on the record is a whole number of milligrams, and the Prisma reader refuses one that is not (ADR-1). The band is two whole-milligram edges. |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the aggregate and at the record factory, and an API test at the route. The persist-before-report order and the duplicate refusal are both tested at the service and at the route. |
| NFR-05 Immutability | Two layers: the port has no update and no delete, and the Prisma model is protected. The API test asserts that a write to a record through the client extension is refused with `RECORD_IMMUTABLE`. |
| NFR-06 Durability | The record is written before the answer is sent, and the session's `WEIGHED` state is written after the record. A reload finds the record and the weighed component. |
| NFR-11 Configurability | Nothing about the scale, the tolerance or the record's shape is hard-coded: the band comes from the recipe's tolerance and the scale from the configuration. |
| NFR-12 Integration | The record is written through the MongoDB store through Prisma; the OrgaTEX adapter is not touched by this bolt. The audit trail is reached through the audit service. |
| Performance | The confirm writes one record and updates one session. The quit writes one audit event and updates one session. The duplicate check is one indexed read. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| The request names no session or component | `INVALID_SESSION_REQUEST` | 400 | A blank id at the route boundary. |
| The reading is not a whole number of milligrams of zero or more | `INVALID_WEIGHT` | 400 | A malformed answer is refused rather than trusted. |
| No such session, or one belonging to another operator | `SESSION_NOT_FOUND` | 404 | Bolt 020's rule, unchanged. |
| No such component in the session | `COMPONENT_NOT_FOUND` | 404 | A chemical id the recipe does not carry. |
| The component is not the active one | `COMPONENT_NOT_ACTIVE` | 409 | There is no attempt to abandon. |
| The component has already been weighed | `COMPONENT_ALREADY_WEIGHED` | 409 | It is finished, not abandoned. |
| The component already has a record | `WEIGHING_RECORD_EXISTS` | 409 | A second confirmation of the same component creates no second record. The refusal names the record that stands. |
| The record could not be written | `WEIGHING_RECORD_WRITE_FAILED` | 503 | The store refused the record. Nothing looks successful and the component stays `ACTIVE`. |
| The confirmation is refused by the gate | `CONFIRMATION_REFUSED` / `WEIGHT_OUT_OF_TOLERANCE` | 422 | Bolt 022's rules, unchanged. |
| The abandon could not be logged | `AUDIT_WRITE_FAILED` | 503 | The audit service's own refusal, passed on unchanged. |

**The 503 for a failed write.** The database being unavailable is not a client error and not a
domain refusal: it is the station failing to do its job. The 503 says "try again", and the
component's state says "nothing happened" — which is the criterion the story asks for.

## Test Design (drives Stage 4 and Stage 5)

Test-first, in groups:

- **The record factory, unit**: a draft becomes a record with every field; the band is the target
  and the tolerance as two edges; the lower edge never goes below zero; a draft with no operator,
  no chemical, no scale or no timestamp is refused; a draft with a non-integer quantity is
  refused; the record's result is the classification it was given.
- **The aggregate, unit**: recording a weighing marks the component `WEIGHED` and gives it the
  record's id; a component that already has a record is refused; a quit puts the component back to
  `PENDING` and clears the preconditions and the measurement; a quit with no active component is
  refused; a quit of a weighed component is refused; a quit leaves the batch and the other
  components alone.
- **The service, unit**: the record is written **before** the session is saved — asserted by the
  order of the calls; a failed record write leaves the component `ACTIVE` and the session
  unchanged; a second confirmation is refused and writes no second record; the quit writes an
  `ABANDON` event and no record; the quit resets the verification.
- **The routes, API**: 401 without a token on the new route; 200 for a successful quit and for a
  successful confirmation; the confirm answer carries the record; 409 for a second confirmation;
  409 for a quit of a component that is not active; 404 for an unknown session and for another
  operator's session; and the assertion that the record cannot be changed through the protected
  client extension.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `AuditService` | The `ABANDON` event of the quit | Bolt 004's service, called as it is. The type is already in the vocabulary. |
| `WeighingRecordRepository` | The record store | **New in this bolt** — a port, a Prisma implementation and an in-memory one. |
| `SessionRepository` | The session and its components | Bolt 020's port, extended to carry the record id. |
| `ContainerService` | The container and its tare | Bolt 006's service, called through the session service as it already is. |
| `ScaleService` | The scale-side facts and the scale profile | Bolt 015's service, called as it already is. |
| `ConfigurationService` | The scale threshold and the scale profiles | Bolt 005's service, called as it already is. |
| `@weighingms/shared` | The classifier, the target, the scale selection | Unit 001's kernel, used as it is. |

## Open Points for Review

1. **The confirm route's answer grows a `record` field.** The path and the refusals are
   unchanged, so bolt 022's route tests keep passing. The browser of bolt 029 reads the record
   rather than the state, which is what makes "the record exists before the UI shows the
   component as WEIGHED" true at the screen as well as at the server.
2. **The record's `recipeId` and `recipeName` come from the outside system's recipe.** The session
   holds the components' values but not the recipe's own name, so the recipe's identity is read
   from the recipe the session was opened against. If the recipe has no name in the outside system,
   the recipe's id is used as its name.
3. **The lower edge of the band is clamped at zero.** A tolerance wider than the target would
   otherwise give a negative minimum, and a negative weight is not a weight. The clamp only ever
   happens on an impossible band, and it makes the record's numbers all non-negative.
4. **No ADR is proposed.** The decisions here — the record as its own aggregate, the band as two
   edges, the write-before-report order — follow the patterns bolts 004, 005, 020 and 022
   established, and the immutability rule is the data-stack standard's own (BRD DR-02), which this
   design follows rather than changes. The one decision that might have warranted an ADR — whether
   the record belongs inside the session aggregate — is settled by the standard's own statement
   that weighing records are "self-contained, immutable snapshots", which is the opposite of what
   the session's upsert does to its contents.
