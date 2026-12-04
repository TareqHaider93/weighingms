---
stage: design
bolt: 026-weighing-session
created: 2026-12-04T14:30:00Z
---

## Technical Design: weighing-session (bolt 026: batch completion and the completion summary)

This design turns the static model into a concrete extension of the module bolts 020, 022, 023 and
024 built. It stays at the level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api` — the same pattern bolt 020
established and bolts 022, 023 and 024 extended, extended rather than replaced.**

The change is *additive*, which is the project's own rule:

- The **domain** file `weighing-session.ts` gains the completion operation, the summary's value
  objects and the `completedAt` field. The existing types, states and operations keep their names and
  their meanings.
- A **new** domain file `completion-summary.ts` holds the summary's shape and the rule that builds it
  from the records. It is a **read model**, so it is a module of its own rather than a part of the
  aggregate: the aggregate is the write side and the summary is the read side.
- A **new** application file `weighing-session-completion-service.ts` holds the completion and the
  summary use cases and the orchestration of the write-back and the print. It is beside bolt 020's
  service rather than inside it, because the completion is a **different use case** with different
  dependencies (the write-back service, the print job service) and a different lifecycle.
- The **presentation** file `weighing-session-routes.ts` — or a new `weighing-session-completion-routes.ts`
  beside it — gains the completion route and the summary route.
- The **infrastructure** file `prisma-weighing-record-repository.ts` gains `findByBatchId` and learns
  to read and write the record's `override`.

Rationale:

- The completion is a rule about the session — "every component is finished" — so it belongs in the
  aggregate, not in a service that counts rows.
- The summary is a **read model**: it reads the stored records and derives everything it shows. It
  duplicates nothing, so it is a module of its own and it may be rebuilt at any time.
- The orchestration of the write-back and the print is an **application** concern: it is where the
  station's own work is finished and other systems are asked to do their part. It lives in the
  service, not in the aggregate, because the aggregate knows nothing about OrgaTEX or the printer.

### Layer Structure

```text
┌────────────────────────────────────────────────────────┐
│ Presentation: weighing-session-completion-routes.ts    │  HTTP in, HTTP out
├────────────────────────────────────────────────────────┤
│ Application: weighing-session-completion-service.ts    │  the use cases
│               completion-summary.ts                    │  the read model
├────────────────────────────────────────────────────────┤
│ Domain: weighing-session.ts                             │  the aggregate, extended
│         session-repository.ts                           │  the persistence contract
│         weighing-record.ts                             │  the record, extended
│         weighing-record-repository.ts                  │  the persistence contract
├────────────────────────────────────────────────────────┤
│ Infrastructure: prisma-weighing-session-repository.ts  │  MongoDB through Prisma
│                 prisma-weighing-record-repository.ts  │
│                 testing/in-memory-…                    │  the in-memory stand-ins
│ Cross-module: writeback/writeback-service.ts           │  bolt 012, called as it is
│                tickets/print-job-service.ts            │  bolt 016, called as it is
│                orgatex/orgatex-write-port.ts           │  bolt 012, called as it is
└────────────────────────────────────────────────────────┘
```

New and changed files, inside `src/api/src/weighing-session/`:

- `weighing-session.ts` — **extended**. Adds `completedAt`, the completion operation and its
  refusals.
- `weighing-record.ts` — **extended**. Adds the record's `override` field and the draft's `override`.
  The `result` vocabulary is **unchanged**.
- `weighing-record-repository.ts` — **extended**. Gains `findByBatchId(batchId)`.
- `completion-summary.ts` — **new**. The summary's types and the rule that builds it from the
  records.
- `weighing-session-completion-service.ts` — **new**. The completion and summary use cases and the
  orchestration.
- `weighing-session-completion-routes.ts` — **new**. The two routes.
- `prisma-weighing-record-repository.ts` — **extended**. Reads and writes the override, and gains
  `findByBatchId`.
- `prisma-weighing-session-repository.ts` — **extended**. Reads and writes `completedAt`.
- `testing/in-memory-weighing-record-repository.ts` — **extended**. Gains `findByBatchId` and copies
  the override.
- `testing/in-memory-weighing-session-repository.ts` — **extended**. Copies `completedAt`.
- `src/api/src/main.ts` — **extended** to wire the new service.

**One Prisma schema change.** The `WeighingRecord` model gains an `override` JSON column, and the
`WeighingSession` model gains a `completedAt` DateTime column. Both are additive: no column is
removed, renamed or retyped, so a stored record written before the change still reads.

## The shape of an overridden record — a product decision, stated loudly

The requirements (FR-26, D-7) and the unit brief say an override produces "an OVERRIDDEN record"
with "the supervisor, reason and time", and the unit brief's `WeighingRecord` attribute list
includes an `override`. The **shape** is not stated anywhere, and the two possible shapes are not
the same thing:

- **(a) A separate `override` field on the record** — the record keeps its `result` (a
  `WeightClassification`: `UNDER`, `ACCEPTABLE` or `OVER`) and gains an `override` carrying the
  supervisor, the reason, the time and the authorised reading. **This is what this bolt
  implements.**
- **(b) A fourth `WEIGHING_RESULTS` value, `OVERRIDDEN`** — what ADR-4's wording suggests. The
  `result` field stops being a measurement and becomes a decision.

The reason for (a) is that `UNDER`/`ACCEPTABLE`/`OVER` and `OVERRIDDEN` answer different questions.
The first three say **where the weight fell**; the last says **how the weighing was accepted**. FR-26
and the ticket's status line both need the first ("the material was short") as well as the second
("a supervisor accepted it"), and shape (b) cannot carry both in one field: a record whose result is
`OVERRIDDEN` has lost the information that the weight was under.

The shared kernel is therefore **not** changed. `WeightClassification` stays a three-value enum and
`WEIGHING_RESULTS` stays the same three values. Nothing about the classifier changes.

**What the product is being asked to confirm:** that an overridden weighing is recorded as *the
measurement it produced, plus the authorisation that accepted it*, rather than as a fourth kind of
measurement. If the product prefers (b), the change is: `WEIGHING_RESULTS` gains `OVERRIDDEN`, the
record's `override` field becomes redundant, and the summary's rule "a record with an override reads
as `OVERRIDDEN`" becomes "a record whose result is `OVERRIDDEN` reads as `OVERRIDDEN`". The
summary's shape, the routes and the orchestration do not change.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession`, like every other route of the module.

- **POST /weighing-session/sessions/:sessionId/complete** — *Request*: no body.
  *Response* 200: `{ "session": { …, "status": "COMPLETED", "completedAt": "…" }, "summary": { … },
  "writeback": { "state": "CONFIRMED", "confirmedAt": "…" }, "print": { "state": "PRINTED",
  "printedAt": "…" } }`.
  *Behaviour*: the completion. Every component of the recipe must be finished. The session becomes
  `COMPLETED`, the consumption is posted to OrgaTEX, the batch's status is advanced to `WEIGHED` and
  the ticket is printed.
  *Refusals*:
  - 404 (`SESSION_NOT_FOUND`) — no such session, or one belonging to another operator.
  - 409 (`SESSION_NOT_COMPLETABLE`) — a component is still `PENDING` or `ACTIVE`. The details carry
    the outstanding components' ids and names.
  - 409 (`WEIGHING_RECORD_MISSING`) — a finished component has no weighing record. The station will
    not complete a batch on the strength of a weighing that was never recorded (ADR-4).
- **GET /weighing-session/sessions/:sessionId/summary** — *Response* 200: the completion summary of
  the session.
  *Behaviour*: the read model over the session's records. It is **read-only**: the route offers no
  action, and there is no route that weighs anything from a summary.
  *Refusals*:
  - 404 (`SESSION_NOT_FOUND`) — no such session, or one belonging to another operator.
  - 409 (`SESSION_NOT_COMPLETED`) — the session has not been completed, so it has no summary.
  - 409 (`WEIGHING_RECORD_MISSING`) — a finished component has no record, or a record whose
    override does not match the component's own state.
- **GET /weighing-session/batches/:batchId/summary** — *Response* 200: the completion summary of the
  batch.
  *Behaviour*: the review of a completed batch. The summary is found through the **records of the
  batch**, so it works after a restart and for a batch the reader has never opened a session for.
  *Refusals*:
  - 404 (`BATCH_SUMMARY_NOT_FOUND`) — the batch has no records, so it was never weighed here.

The summary route is **separate** from the completion route on purpose: a completion is a write and a
summary is a read. The review of a completed batch must work when there is no session to complete.

### The wire shape of the summary

```text
{
  "batchId": "B-24187",
  "sessionId": "s-1",
  "recipeId": "B-24187",
  "recipeName": "Teal 4C",
  "components": [
    {
      "chemicalId": "DYE-4471",
      "name": "Remazol Yellow RGB",
      "kind": "DYE",
      "sequence": 1,
      "targetMg": 94000,
      "actualMg": 92000,
      "status": "OVERRIDDEN",
      "override": {
        "supervisorId": "sup-1",
        "supervisorName": "S. Rahman",
        "reason": "Customer approved the short weight",
        "authorizedAt": "2026-12-04T09:30:00.000Z"
      }
    }
  ],
  "totalDispensedMg": 250000,
  "startedAt": "2026-12-04T09:00:00.000Z",
  "completedAt": "2026-12-04T09:41:00.000Z",
  "elapsedMs": 2460000,
  "operatorId": "op-1",
  "operatorName": "R. Karim",
  "overrides": [ { …the same authorisation… } ],
  "allWithinTolerance": false,
  "writeback": {
    "state": "PENDING",
    "confirmedAt": null,
    "failureReason": "ORGATEX_UNAVAILABLE"
  },
  "print": { "state": "FAILED", "failureReason": "PRINTER_UNAVAILABLE" }
}
```

## Key Design Decisions

1. **The completion is an aggregate operation.**
   - `completeSession(session, completedAt)` refuses with `SESSION_NOT_COMPLETABLE` when a component
     is `PENDING` or `ACTIVE`, and sets `status: "COMPLETED"` and `completedAt` **together**.
   - The refusal names the outstanding components, so the operator sees what is left rather than
     being told "not yet".
   - The aggregate is idempotent: a session that is already `COMPLETED` is returned unchanged. The
     operator may press the button twice.

2. **A finished component must have a record, and the completion checks it.**
   - The completion reads the session's components' `recordId`s and asks the record store for them. A
     component that is finished but has no record blocks the completion with
     `WEIGHING_RECORD_MISSING`.
   - This is ADR-4's invariant, extended from `WEIGHED` to `OVERRIDDEN`. It is what stops a batch
     from completing on the strength of a weighing that was never recorded, and it is what forces
     bolt 024's override to write a record.

3. **Bolt 024's override now writes a record.**
   - The override path is changed from "mark the component" to "write the record, then mark the
     component", in **ADR-4's order**: the record is appended first, then the component becomes
     `OVERRIDDEN` with the record's id, then the session is saved, then the answer is sent.
   - The record's `result` is the **classification of the authorised reading** — `UNDER` or `OVER` —
     and the record's `override` carries the authorisation. A record with an override is never
     `ACCEPTABLE`.
   - The change is in bolt 024's service, not in a parallel one: `overrideWeighing` gains the record
     write, and the record's `result` is `verdict.classification`, which bolt 024's gate already
     computes.

4. **The record gains an `override` field; the kernel does not change.**
   - See the section above. `WEIGHING_RESULTS` and `WeightClassification` are untouched.
   - The repository refuses a stored record whose override is malformed, exactly as it refuses a
     stored record with an unknown result.

5. **The summary is a read model over the records, and it is built from the records.**
   - `buildSummary(session, records, writeback, print)` is a **pure function** over the facts it is
     given. It holds nothing and writes nothing.
   - The records supply the target, the actual, the name, the order and the override. The session
     supplies the operator, the start and the completion moment.
   - A recipe edited after the weighing does not change the summary: the record is the snapshot.

6. **The summary is found through the batch as well as through the session.**
   - The record repository gains `findByBatchId(batchId)`. The batch route reads the records of the
     batch and reads the session out of the records' own `sessionId`.
   - This is what makes the review of a completed batch work after a restart, and it is why the
     summary needs no storage of its own.

7. **"All within tolerance" is false exactly when a record carries an override.**
   - The summary's `allWithinTolerance` is computed from the records, not from a flag. A batch with
     an override shows **NO**, which is the story's edge case.
   - The same fact drives the ticket: `TicketSummary.override` is filled from the summary's first
     override, so `statusLineFor` names it and the ticket never claims "ALL WITHIN TOLERANCE" for a
     batch that was not.

8. **The completion is written before the write-back and the print.**
   - The order is: complete the session → post the consumption → advance the batch's status to
     `WEIGHED` → print the ticket.
   - The write-back is bolt 012's service and it already answers `CONFIRMED` or `PENDING` and keeps
     the pending item for the retry. The print is bolt 016's service and it already answers `PRINTED`
     or `FAILED` and keeps the failed job. **Neither failure is raised to the operator.**

9. **The status advance comes after the consumption posting.**
   - The outside system must never say `WEIGHED` for a batch it has no consumption for.
   - A refused status advance is caught and logged; the local completion stands, because the weighing
     was done and the write-back's own retry covers the rest.

10. **The consumption posting is built from the summary's components.**
    - `WeighedComponent` needs a `code` and a `kind`; the record carries both the chemical's id and
      the kind is the component's kind from the recipe snapshot.
    - The posting is made under bolt 012's idempotency key, which is derived from the session and the
      batch, so a completion that is retried creates no second consumption record.

11. **The ticket is built from the summary.**
    - `TicketSummary` needs an order number, a machine, a shade, a date and an operator. The order
      number, the machine and the shade come from the outside system's batch summary, which the
      completion reads once; the date and the operator come from the summary.
    - A batch the outside system no longer knows is still printable: the order number, the machine
      and the shade fall back to empty text, and the ticket is still built. A finished batch must not
    fail to print because the outside system is down.

12. **The completion and the summary are a service of their own.**
    - `weighing-session-completion-service.ts` sits beside `weighing-session-service.ts`. The
      completion has different dependencies (the write-back service, the print job service) and a
      different lifecycle, and putting it in the session service would make that service's
      dependency list a list of everything the station talks to.
    - The service is **optional** in the app: when it is not wired, the completion and summary routes
      are not mounted. The API always wires it.

13. **The routes are in a file of their own.**
    - `weighing-session-completion-routes.ts` is mounted under the same `/weighing-session` path,
      beside `weighing-session-routes.ts`. Two routers on one path is what the app already does for
      the batch queue and the batch selection.

## Data Persistence

- **Table** `WeighingSession` (MongoDB through Prisma): **extended**.
  - `completedAt` — the moment the batch was completed, or null while it has not been. A session
    stored before the completion existed has none, and is read as a session that has not been
    completed.
  - *Relationships*: none, as before.
- **Table** `WeighingRecord` (MongoDB through Prisma): **extended**.
  - `override` — the supervisor's authorisation, or null. A JSON column, because the authorisation is
    a small object of strings and a number, exactly like the session's `components` column.
  - *Relationships*: none, as before.
- **Validation on read.** Both repositories refuse what they cannot read: a stored override that is
  malformed, a stored `completedAt` that is not a date.
- **Quantities**: every quantity is a whole number of milligrams (ADR-1).
- **Migration**: `prisma db push` is needed for the two new columns. The change is additive, so a
  record written before it still reads.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, as in bolt 020. A request without a valid token is refused with 401 before any rule runs. |
| Authorization | The session belongs to the operator who opened it. Another operator's session is refused with 404, so its existence is not disclosed to a stranger. The **batch** summary route is open to any signed-in operator: a summary is a read-only view of a finished batch, and the queue shows every batch to every operator. |
| Privilege escalation | Nothing here grants a privilege. The override itself is still authorised by a fresh supervisor badge and PIN, through bolt 004's authoriser (bolt 024). |
| Credential handling | Nothing in this bolt touches a PIN. The override's authorisation carries the supervisor's id and name, never a credential. |
| Information disclosure | The completion refusal names the outstanding components of the caller's **own** session. The batch summary carries no operator's PIN and no audit detail. |
| Data at rest | Nothing secret is stored. The override is a fact about a weighing: who authorised it, why, when and which weight. |
| Input safety | The completion takes no body. The summary takes a path id, which is read and trimmed at the boundary. |
| Audit trail | This bolt writes **no** new audit event type. The `OVERRIDE` event of bolt 024 is written by the override path, which now also writes the record. |
| Read-only review | The summary route offers **no** action. There is no route that changes a component from a summary, so the "no weighing action is possible there" of FR-32 holds by construction. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | Every quantity — the target, the actual, the total, the tare — is a whole number of milligrams throughout. |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the aggregate, at the summary's rule, at the service and an API test at the route. |
| NFR-05 Immutability | The record is still append-only; the port offers no update and no delete, and the model is still protected. The override is part of the snapshot and is never edited. |
| NFR-06 Durability | The session is saved and the record is written **before** the answer is sent. A failed record write fails the override, exactly as it fails a confirmation. |
| NFR-11 Configurability | Nothing here is configured: the completion, the summary and the orchestration are the same on every station. |
| NFR-12 Integration | The write-back is reached through bolt 012's service, the print through bolt 016's service and the batch's status through bolt 012's write port. None of them is re-implemented. |
| NFR-13 Audit trail | No new audit type. The `OVERRIDE` event is written by the override path. |
| Performance | The completion makes one session read, one record read per finished component and one write-back and one print. The summary makes one record read and one write-back-state read. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| No such session, or one belonging to another operator | `SESSION_NOT_FOUND` | 404 | Bolt 020's rule, unchanged. |
| The session is not finished | `SESSION_NOT_COMPLETED` | 409 | The summary of a session that has not been completed. |
| The batch has no records | `BATCH_SUMMARY_NOT_FOUND` | 404 | The review of a batch that was never weighed at this station. |
| A component is still outstanding | `SESSION_NOT_COMPLETABLE` | 409 | The four-of-five refusal. The details carry the outstanding components. |
| A finished component has no record | `WEIGHING_RECORD_MISSING` | 409 | ADR-4's invariant, enforced at the completion. |
| A record's override does not match the component's state | `WEIGHING_RECORD_INVALID` | 500 | A broken stored record, refused rather than summarised. |
| The write-back could not be made | — | — | **Not an error.** The write-back becomes `PENDING` and the summary says so. |
| The printer could not be reached | — | — | **Not an error.** The print becomes `FAILED` and the summary says so. |
| The batch's status could not be advanced | — | — | **Not an error.** The completion stands; the write-back's retry covers the rest. |

**The refusal codes.** A refusal that stops the work has a code the caller can act on: "you are one
component short" is a different problem from "this batch was never weighed" and from "this session
is not finished". The downstream failures deliberately have **no** code, because they are outcomes
and not refusals.

## Test Design (drives Stage 4 and Stage 5)

Test-first, in groups:

- **The aggregate, unit**: the completion refuses while a component is outstanding and names it; the
  completion sets the status and the moment together; a session that is already completed is
  returned unchanged; a completed session's `completedAt` never changes.
- **The record, unit**: a record with an override keeps its three-valued result; a record without an
  override has `override: null`; a record whose override is malformed is refused.
- **The summary's rule, unit**: the summary shows the target, the actual and the status per
  component; the total is the sum of the actuals; the elapsed time is the difference between the
  completion and the start; the operator is the session's; the overrides are the records' overrides in
  recipe order; "all within tolerance" is true with no override and **false** with one; a component
  with an override reads as `OVERRIDDEN`.
- **The service, unit**: a completion with four of five is refused and nothing changes; a completion
  with five of five completes the session, posts the consumption, advances the status and prints; the
  session is saved **before** the write-back; a write-back failure leaves the completion `COMPLETED`
  and the write-back `PENDING`; a printer failure leaves the print `FAILED`; a status failure leaves
  the completion `COMPLETED`; the summary of a batch is read from the records of the batch; the
  summary of a session is read from the records of the session; a completed session's summary is the
  same after a restart of the service.
- **The routes, API**: 401 without a token; 200 for a completion and for both summaries; 409 for the
  four-of-five refusal and for a missing record; 404 for an unknown session and for an unknown batch;
  409 for the summary of an unfinished session; and the assertion that the module's route table
  contains no path that changes a component's weight from a summary.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `WritebackService` | The consumption posting, the pending item and the retry | Bolt 012's service, called as it is. |
| `PrintJobService` | The ticket's build and the print | Bolt 016's service, called as it is. |
| `OrgatexWritePort` | The batch's status advance to `WEIGHED` | Bolt 012's port, called as it is. |
| `OrgatexPort` | The batch's order number, machine and shade for the ticket | Bolt 012's read side, called as it is. |
| `SessionRepository` | The session and its components | Bolt 020's port, extended to carry `completedAt`. |
| `WeighingRecordRepository` | The records the summary is built from | Bolt 023's port, extended with `findByBatchId` and the override. |
| `AuditService` | The `OVERRIDE` event of the override path | Bolt 004's service, called as it is (bolt 024). |

## Open Points for Review

1. **The shape of an overridden record — decided.** The record keeps `result` as the **measurement**
   (`UNDER` / `ACCEPTABLE` / `OVER`, the shared kernel's own three values) and carries the
   **decision** in a separate `override` field: `supervisorId`, `supervisorName`, `reason` and
   `authorizedAt`. The shared kernel's `WeightClassification` is **not** extended and
   `WEIGHING_RESULTS` gains no fourth value. The product confirmed this on 2026-12-04; **ADR-1** of
   this bolt records it, and **ADR-2** of this bolt amends ADR-4's wording about the result
   vocabulary so the memory bank does not contradict itself.
2. **The override now writes a record.** This changes bolt 024's behaviour: an override writes an
   immutable weighing record, exactly as a confirmation does, in ADR-4's order. FR-26 asks for
   precisely that ("produce an OVERRIDDEN record"), and ADR-4 promised it. Until it is done, an
   overridden component has no record and cannot be summarised.
3. **The batch summary is open to any signed-in operator.** A summary is a read-only view of a
   finished batch, and the queue already shows every batch to every operator. If the product wants
   the summary to be restricted to the operator who weighed the batch, the rule belongs on the route.
4. **The status advance to `WEIGHED` is best-effort.** The local completion is never undone by a
   refused status advance, and the write-back's retry carries the rest. A product that wants the
   status to be guaranteed would need a retry of its own.
5. **Two ADRs, one amendment.** ADR-1 of this bolt records the shape of an overridden record
   (accepted on 2026-12-04). ADR-2 of this bolt amends ADR-4 of bolt 023: ADR-4 still owns the
   **order** of the two writes, but its "Next bolts" wording about a result of `OVERRIDDEN` is
   superseded, because the record's `result` is the measurement and the decision rides on
   `override`. The remaining decisions here follow the patterns bolts 020, 022, 023 and 024
   established: the completion is an aggregate operation, the summary is a read model over the
   records, the write-back and the print are called as they are, and ADR-1, ADR-3 and ADR-4 are all
   honoured.
