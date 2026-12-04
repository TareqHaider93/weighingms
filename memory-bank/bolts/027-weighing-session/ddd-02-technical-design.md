---
stage: design
bolt: 027-weighing-session
created: 2026-12-04T13:30:00Z
---

## Technical Design: weighing-session (bolt 027: resume interrupted session)

This design turns the static model into a concrete extension of bolt 020's and bolt 022's module. It
stays at the level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api` — the same pattern bolt 020
established and bolts 022, 023 and 024 extended, extended rather than replaced.**

The change is *additive*, which is the project's own rule:

- The **domain** file `weighing-session.ts` gains the `resume` operation, the `handOver` operation
  and their typed refusals. The existing types, states and operations keep their names and their
  meanings.
- The **application** file `weighing-session-service.ts` gains the `resumeSession` use case. The
  existing service interface keeps its methods.
- The **presentation** file `weighing-session-routes.ts` gains the resume route.
- The **audit** file `audit-event.ts` — bolt 004's shared vocabulary — gains **one** type,
  `RESUME`. This is the only change outside the weighing-session module, and it is the change the
  story's edge case forces.
- The **infrastructure** files change **not at all**. The resume changes no field's shape: the
  session is saved with the same document it always had, and the audit event is written through the
  audit service bolt 004 already provides. **No Prisma session change, no migration.** The Prisma
  `AuditEventType` enum does gain the one value `RESUME`, because the enum mirrors the audit
  vocabulary; the Prisma client was regenerated.

Rationale:

- The resume is a rule about the session, so it belongs in the aggregate and the service — not to a
  parallel "resume service" that would have to read the session and write it back.
- The handover is a rule about **who owns** the session, so it belongs in the aggregate beside the
  other session-wide rules, and it is applied in the same write as the resume. The owner and the
  component's state can never disagree.
- The audit vocabulary is shared. Bolt 004's vocabulary is the one place that says what kinds of
  exceptional act are recorded, so the new type goes there and not into a private list of the
  weighing-session module.

### Layer Structure

```text
┌────────────────────────────────────────────────────────┐
│ Presentation: weighing-session-routes.ts                │  HTTP in, HTTP out
├────────────────────────────────────────────────────────┤
│ Application: weighing-session-service.ts                │  the use cases
│               weighing-session-gate.ts                  │  the gate rules
├────────────────────────────────────────────────────────┤
│ Domain: weighing-session.ts                             │  the aggregate, extended
│         session-repository.ts                           │  the persistence contract
├────────────────────────────────────────────────────────┤
│ Infrastructure: prisma-weighing-session-repository.ts  │  MongoDB through Prisma
│                 testing/in-memory-…                    │  the in-memory stand-in
│ Cross-module: audit/audit-event.ts                     │  bolt 004, widened by one type
│                audit/audit-service.ts                   │  bolt 004, called as it is
└────────────────────────────────────────────────────────┘
```

New and changed files, inside `src/api/src/weighing-session/`:

- `weighing-session.ts` — **extended**. Adds the `resume` operation, the `handOver`
  operation, and the typed refusals `noAttemptToResume` and `handoverOwnerMissing`.
- `weighing-session-service.ts` — **extended**. Gains `resumeSession`, the `ResumeOutcome`, and the
  `audit` dependency is reused (it already exists for the `ABANDON` and `OVERRIDE` events).
- `weighing-session-routes.ts` — **extended**. Gains one route.
- `src/api/src/audit/audit-event.ts` — **extended**. Gains `RESUME` in `AUDIT_EVENT_TYPES`.

**No Prisma session change.** The session's `components` JSON column already holds the component
documents; the resume writes the same shape it always had, with the in-progress component's
preconditions reset and the session's `measurement` set to null. The `operatorId` and
`operatorName` columns already exist and already say who holds the session. The Prisma
`AuditEventType` enum gains the one value `RESUME` to mirror the audit vocabulary.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession`, like every other route of the module.

- **POST /weighing-session/sessions/:sessionId/resume** — *Request*: no body. *Response* 200:
  ```json
  {
    "session": { "...": "the session as it is after the resume" },
    "active": { "...": "the component the operator is put back on" },
    "suggested": { "...": "the component to suggest next" },
    "selectedScale": { "...": "the scale the rule selects" },
    "resumed": true,
    "handedOver": true,
    "previousOperatorId": "op-1",
    "previousOperatorName": "R. Karim"
  }
  ```
  *Behaviour*: the operator takes the session back and, when they are not the operator who holds
  it, takes the batch over as well. The in-progress component is reset and stays active; the
  confirmed components are untouched; **no** weighing record is written; a `RESUME` audit event is.
  *Refusals*:
  - 404 (`SESSION_NOT_FOUND`) — no such session, or one that is not `ACTIVE` (a completed session
    cannot be resumed).
  - 409 (`NO_ATTEMPT_TO_RESUME`) — the session has no component in progress. There is nothing to
    restart, so there is nothing to resume. **This is not an error the operator can act on**: the
    batch is simply open with no work in progress, and the answer says so.
  - 503 (`AUDIT_UNAVAILABLE`) — the station has no audit service. The resume is refused rather than
    performed unrecorded, because an unrecorded handover is exactly the trail this station must not
    produce.

### The wire shape of the resume answer

The resume route answers the **session body** — the same shape `GET /weighing-session/sessions/:sessionId`
answers — plus four resume-specific fields. It does not answer a different body: the browser wants
the whole session after a resume, because the whole session is what it has to draw.

- `resumed` — always true on a 200. It says "this was a resume", so the browser can tell a resume
  from an ordinary read.
- `handedOver` — whether the session changed hands. It is false when the operator who resumed is
  the operator who already held the session.
- `previousOperatorId` and `previousOperatorName` — who held the session before, **only** when the
  session was handed over. They are absent otherwise, so the field is not a source of a stale
  operator's name.

### The existing route, narrowed — never repurposed

`POST /weighing-session/sessions` keeps its name, its body and its meaning. What changes is **one
refusal inside it**:

- Today, a second start for a batch whose session belongs to another operator is refused with
  `SESSION_OWNED_BY_ANOTHER_OPERATOR` (409).
- After this bolt, that refusal **still stands**, because the session is still owned by somebody
  else and the caller did not ask to take it over.
- The new **resume route** is the way to take a batch over. It is a different act with a different
  name, and the operator has to choose it deliberately.

This is the project's own rule — widen, never repurpose — applied at the API instead of the UI. The
alternative — making `POST /sessions` silently hand the batch over — was rejected: the operator
touching a row in the queue is asking to *open* a batch, not to *take over* somebody's work, and a
silent takeover would make the queue's behaviour depend on who happened to touch the row first.

**The resume route needs the session id.** The operator reaches it from the batch they are
reopening, so the browser has to know which session the batch's open session is. The session's own
id is on the batch's queue row? No — it is not. The queue reads through the outside system and holds
nothing, so it does not know about sessions.

**This is the one widening the story needs from bolt 017's queue, and it is additive:**

- `GET /batches` — the queue listing — gains **one optional field per row**: `sessionId`, the id of
  the batch's open session, or absent when the batch has no open session. The field is **optional**
  and **additive**: the row's existing shape is untouched, and a row without an open session simply
  does not carry the field.
- The queue service gains **one method**: `findOpenSessionId(batchId): Promise<string | null>`, which
  asks the session repository for the open session of a batch. The queue's own dependency on the
  weighing-session module is **new**, and it points at the session repository's port rather than at
  the service, so the queue does not learn the session's rules.
- The queue's `BatchQueueEntry` interface gains the optional `sessionId`.

**Why the queue needs widening at all.** The alternative was for the browser to ask the API for the
open session of a batch — a new route `GET /weighing-session/sessions/by-batch/:batchId` — and to
then call the resume route with the id it got. That works too, and it is one route instead of one
field. It was **not** chosen, because the queue is already the operator's list of batches and
already knows which batches may be started; a WEIGHING batch in the queue *is* a batch with an
interrupted session, and the queue is where the operator looks. Carrying the session id on the row
means the browser needs **one** call to resume, and the row says what it is talking about.

**The screen is not this bolt's work.** Bolt 021 built the queue screen
(`src/web/src/features/batch-queue/`), and its own report recorded that "the batch opens at the
component in progress" is only partly met: the screen that shows the component in progress is a
later UI bolt's work. This bolt therefore delivers **the API contract** — the queue row's
`sessionId`, the session body's `active`, and the resume route — and does **not** touch
`src/web`. The web client type `BatchQueueEntry` in `src/web/src/api/batch-queue.ts` is **not**
changed by this bolt either, for the same reason: the field is optional, so a web client that does
not know about it still works, and the UI bolt that builds the "open at the component in progress"
screen widens the web type then. **See the report for the exact hand-off.**

## Key Design Decisions

1. **The resume is a quit of the interrupted attempt plus a re-selection, with the component left
   active.**
   - The aggregate gains `resume(session, chemicalId)`. It finds the component, refuses it when it
     is not the active one, and then does exactly what `quitComponent` does to the evidence —
     clears the preconditions, clears the override, clears the record id — and what
     `selectComponent` does to the measurement — clears it — while leaving the component `ACTIVE`
     rather than returning it to `PENDING`.
   - The live measurement is cleared at the **session** level, because it belongs to the session and
     to whichever component is active.
   - The resume **never** touches another component. The confirmed components keep their state, their
     `recordId` and their `override` exactly as they were.

2. **The interrupted attempt's evidence is discarded, and the identity is kept.**
   - The measurement is cleared: an interrupted weighing's weight is not a fact. The bag may have
     been moved and the scale may have been re-zeroed since.
   - The preconditions are cleared, because ADR-3 says the preconditions belong to the attempt, and
     the closed browser **ended the attempt** exactly as a quit ends it.
   - The **component** is kept: the operator is put back on the chemical they were working on. The
     operator's own sense of "where was I?" is not a measurement and it does not go stale.
   - The consequence is that the operator re-establishes the three preconditions after a resume.
     This is visible and explicable; the alternative — confirming on the strength of a scan made
     before a handover — is not.

3. **The handover is a separate aggregate operation, applied in the same write.**
   - `handOver(session, operator)` changes the session's `operatorId` and `operatorName`. The
     previous owner is **not** stored on the session: the session says who holds it **now**, and the
     audit trail says that it changed hands. Storing the previous owner on the session would give
     the session two owners' names and a question of which one is authoritative.
   - The handover and the resume are applied **together**, in one write, so the session can never be
     seen with the new operator's name and the old attempt's evidence still in place.

4. **The audit vocabulary grows by exactly one type: `RESUME`.**
   - `AUDIT_EVENT_TYPES` becomes `["OVERRIDE", "ABANDON", "RESUME", "REPRINT",
     "CALIBRATION_BLOCK"]`.
   - The event's actor is the operator who **resumed** — the person who took the batch over, not
     the person who is being replaced.
   - The event's detail carries the batch, the component that was in progress, and — when the
     session was handed over — the previous operator's id and name. It never carries a PIN or a
     token.
   - The `RESUME` event is written **before** the answer is sent, and a failed write **fails** the
     resume. A handover that happened but was not recorded is the worst outcome there is: it is
     exactly the "two operators, one trail, no explanation" state the story's edge case exists to
     prevent.
   - **No `RESUME_REFUSED` type** is added. Bolt 024's answer for the refused override stands: a
     refusal changes nothing, so there is nothing to record, and an event that describes a resume
     that did not happen would be a lie.

5. **The resume is initiated by a new route, and the start route's refusal is left standing.**
   - `POST /weighing-session/sessions/:sessionId/resume` is the deliberate act.
   - `POST /weighing-session/sessions` still refuses an open session owned by another operator. The
     refusal is not narrowed and not repurposed.

6. **The queue gains one optional field and one method.**
   - `BatchQueueEntry.sessionId?: string` — the id of the batch's open session.
   - `BatchQueueService.findOpenSessionId(batchId): Promise<string | null>`.
   - The queue service takes the **session repository** as a dependency — the port, not the
     service — so the queue learns nothing about the session's rules.
   - The queue listing reads the open session of **every** row. A batch with no open session has
     no field, and a batch whose session is not `ACTIVE` — a completed one — has no field either.
   - The queue is **read-only** and stays read-only: reading the session id changes nothing.

7. **The batch's status is not touched by the resume.**
   - The batch is already `WEIGHING` — that is the status the story's Technical Notes name, and it
     is the status `eligibilityFor` already treats as selectable for a resume. The resume changes
     nothing about the outside system, because the outside system already knows the batch is being
     weighed.
   - The resume therefore does **not** call `updateBatchStatus`. Calling it would be a write for no
     reason, and a write that can fail for no reason.

8. **A session that is not `ACTIVE` cannot be resumed.**
   - A completed session is a closed piece of work. There is no attempt to restart, so the resume
     is refused with 404 — the same answer a stranger's session gets, because the operator's
     business is not disclosed.
   - The service reads the session by id and refuses it when its status is not `ACTIVE`.

9. **The in-progress component is found by the session, not by the caller.**
   - The resume route takes **no** chemical id. The session knows which component was in progress
     (`activeChemicalId`), and that is the one to resume. A caller that named a component could
     name the wrong one; a caller that names none cannot.
   - When the session has no active component, the resume is refused with `NO_ATTEMPT_TO_RESUME`.

10. **No new field on the component, and no new field on the session.**
    - The resume is expressed entirely by the existing fields: the component's `state` stays
      `ACTIVE`, its `preconditions` are reset, its `recordId` stays null, its `override` is null,
      and the session's `measurement` is null.
    - The handover is expressed by the session's existing `operatorId` and `operatorName`.

## Data Persistence

- **Table** `WeighingSession` (MongoDB through Prisma): **unchanged in shape**.
  - The `operatorId` and `operatorName` columns now say who holds the session **now**; a handover
    overwrites them.
  - `components` — the recipe snapshot; each component document is written in exactly the shape it
    already had. The resumed component's `preconditions` are the reset ones.
  - *Relationships*: none, as before.
- **Table** `WeighingRecord`: **untouched**. The resume writes no record. The record store is
  append-only, and the resume does not even read it — the absence of a second record is a property
  of the resume, not a check the resume performs.
- **Table** `AuditEvent`: **unchanged in shape**. The event's `type` column now accepts `RESUME`.
- **Validation on read**: unchanged. The repository's validation already refuses a malformed
  component; the resume writes only shapes the repository already reads.
- **Quantities**: unchanged. The resume touches no quantity.
- **Migration**: none. `prisma db push` is not needed because no column changed.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, as in bolt 020. A request without a valid token is refused with 401 before any rule runs. The story's edge case says "allowed after sign-in", and the guard is what enforces it. |
| Authorization | The session belongs to the operator who holds it. **The resume route is the one place another operator may act on it**, and it is the route that records the change of hands. Every other route still refuses a stranger's session with 404, so its existence is not disclosed. |
| Privilege escalation | A handover needs no supervisor's badge and no PIN: any signed-in operator may take over an interrupted batch, and the trail names who did it. The story says "allowed after sign-in", and that is exactly the bar. |
| Credential handling | The resume takes no credential at all — no body, no badge, no PIN. The audit event's detail carries no credential. |
| Information disclosure | The resume's answer carries the previous operator's id and name **only to the operator who took the session over**. The `SESSION_OWNED_BY_ANOTHER_OPERATOR` refusal on the start route still names the owner, because that operator has to know who to look for — bolt 020's rule, unchanged. |
| Data at rest | Nothing secret is stored. A handover stores an operator id and a name, and the previous owner is stored in the audit trail, which is what an audit trail is for. |
| Input safety | The resume route reads **no** body, so there is nothing to validate. The session id comes from the path and is checked at the boundary, as in every other route. |
| Audit trail | A resume writes exactly one `RESUME` event, before the answer is sent. A refused resume writes none. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | The resume touches no quantity. The weighing itself remains whole milligrams throughout (ADR-1). |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the aggregate and at the service, and an API test at the route. The duplicate-record criterion is pinned by a test that counts the records after a resume. |
| NFR-05 Immutability | The resume writes **no** weighing record. The records that exist are untouched — the record store is append-only and the resume does not write to it. |
| NFR-06 Durability | The session is saved and the audit event is written **before** the answer is sent. A failed audit write fails the resume with 503. |
| NFR-11 Configurability | Nothing new is configured. The scale threshold and the profiles come from the configuration service, as before. |
| NFR-12 Integration | The audit event is reached through bolt 004's audit service. The OrgaTEX adapter is not touched by the resume. The queue's new dependency is on the session repository's port, inside the same module. |
| NFR-13 Audit trail | The `RESUME` event is written through the audit service, which refuses a detail that looks like it carries a credential. |
| Performance | The resume makes one session read, one session write and one audit write. The queue listing makes one open-session read per row; the session repository's `findOpenByBatchId` is a single indexed query. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| No such session, or one that is not `ACTIVE` | `SESSION_NOT_FOUND` | 404 | There is no interrupted session to resume. A completed session is closed work. |
| The session has no component in progress | `NO_ATTEMPT_TO_RESUME` | 409 | There is nothing to restart. The batch is open with no work in progress. |
| The station has no audit service | `AUDIT_UNAVAILABLE` | 503 | A resume that could not be recorded is refused rather than performed. The API always wires one in. |
| The audit event could not be written | `AUDIT_WRITE_FAILED` | 503 | The audit service's own refusal. The resume fails with it. |
| The body names no session id | `INVALID_SESSION_REQUEST` | 400 | The route boundary's own check, as in every other route. |

**The refusal codes.** A refused resume has two flavours, and they are told apart: "there is no such
session" and "there is nothing in progress". The first is 404 and the second is 409, because the
first is about the address the caller named and the second is about the state of the session.

## Test Design (drives Stage 4 and Stage 5)

Test-first, in groups:

- **The aggregate, unit**: a resume clears the in-progress component's measurement and its
  preconditions and leaves it `ACTIVE`; a resume leaves every other component untouched, so a
  confirmed component stays `WEIGHED` with its `recordId`; a resume writes no record id; a resume
  of a component that is not the active one is refused; a resume of a session with no active
  component is refused; a handover changes the session's owner; a handover keeps the components as
  they were; a handover of a session with no owner is refused.
- **The service, unit**: a resume saves the reset session and returns the active component; a
  resume writes a `RESUME` audit event with the operator as the actor; a resume writes no
  weighing record, so the record store still holds exactly the records it held; a resume by another
  operator changes the session's owner and the event names the previous owner; a failed audit write
  fails the resume and the session is not saved; a session that is not `ACTIVE` is refused; a
  session with nothing in progress is refused; the resume does not touch the outside system.
- **The routes, API**: 401 without a token; 200 for a resume, with the reset component active and
  the confirmed components still weighed; the answer carries `resumed` and `handedOver`; the answer
  carries the previous operator only when there was one; 404 for an unknown session and for a
  completed one; 409 for a session with nothing in progress; and the assertion that the module's
  route table contains no path that changes a component's scale.
- **The queue, unit**: the queue's row carries the id of the batch's open session; a batch with no
  open session carries no field; a batch whose session is completed carries no field; the queue
  writes nothing when it reads.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `AuditService` | The `RESUME` event | Bolt 004's service, called as it is. The vocabulary gains one type. |
| `SessionRepository` | The session, before and after the resume | Bolt 020's port, unchanged. The queue's **new** dependency. |
| `WeighingRecordRepository` | The records that must not be duplicated | Bolt 023's port, **read** by the tests only. The resume never writes to it. |
| `@weighingms/shared` | The error type | Unit 001's kernel, used as it is. |
| `BatchQueueService` | The queue's row and the eligibility rule | Bolt 017's service, widened additively by one optional field and one method. |

## Open Points for Review

1. **The queue row carries the open session's id.** This is the widening bolt 027 needs from bolt
   017's queue, and it is additive: one optional field on the row and one method on the service. The
   alternative — a new `GET /weighing-session/sessions/by-batch/:batchId` route — is one route
   instead of one field, and it leaves the browser making two calls to resume. The chosen way makes
   the queue say what it is talking about, which is what the story's UI note asks for.
2. **The start route's refusal is left standing.** `POST /weighing-session/sessions` still refuses
   an open session owned by another operator, and the new resume route is the deliberate way to take
   a batch over. The alternative — making the start route hand over silently — was rejected because
   the operator touching a row in the queue is asking to open a batch, not to take over somebody's
   work.
3. **The previous operator's name is in the audit trail, not on the session.** The session says who
   holds it now; the trail says it changed hands. The alternative — keeping both owners on the
   session — was rejected because it gives the session two owners' names and no answer to "who is
   working on this?".
4. **The screen is not this bolt's work.** The API contract is: the queue row carries `sessionId`,
   the session body carries `active`, and the resume route answers the session body plus four
   fields. The web client type and the queue screen are the later UI bolt's, exactly as bolt 021's
   report said.
5. **No ADR is proposed.** The decisions here follow the patterns bolts 004, 020, 022, 023 and 024
   established. ADR-1 (the quantity brand), ADR-3 (the preconditions belong to the attempt) and
   ADR-4 (the record is written before the session says WEIGHED) constrain the model and are
   honoured: the resume writes no record, and the preconditions are reset because the interrupted
   attempt ended.
