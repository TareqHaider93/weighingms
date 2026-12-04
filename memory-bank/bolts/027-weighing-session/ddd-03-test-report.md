---
stage: test
bolt: 027-weighing-session
created: 2026-12-04T15:50:00Z
---

## Test Report: weighing-session (bolt 027: resume an interrupted session)

This report records what was tested, how it was tested and what the results were. It closes stage 5
of the bolt.

## What was built

Bolt 027 extends the weighing-session aggregate that bolts 020, 022 and 024 built rather than
building a parallel pair:

- The aggregate gained two operations — `resume` and `handOver` — and two typed refusals,
  `noAttemptToResume` (409) and `handoverOwnerMissing` (401).
- The service gained one use case, `resumeSession`, which decides whether the session changes
  hands, resets the interrupted attempt, writes the `RESUME` audit event and then saves the
  session.
- The routes gained one endpoint, `POST /weighing-session/sessions/:sessionId/resume`, with no
  body.
- The audit vocabulary gained **one new type**, `RESUME`, in `audit-event.ts` and in the Prisma
  `AuditEventType` enum. No type existed that could carry a resume.
- The batch queue was **widened additively**: `BatchQueueEntry.sessionId?`,
  `BatchQueueService.findOpenSessionId(batchId)` and an optional `sessions` dependency on the
  session **port**. Nothing in the queue was repurposed.

## Test strategy

Tests were written before the implementation, in the order the layers sit: the aggregate's rules
first, then the service's orchestration, then the HTTP surface, then the queue's widening.

The scale of the test doubles follows the shape of the code under test:

| Layer | What is real | What is stubbed | Why |
|-------|---------------|-----------------|-----|
| Aggregate | The rules | Nothing | The rules are pure, so nothing has to be faked to exercise them. |
| Service | The aggregate, the in-memory repositories | OrgaTEX, the queue, the container master, the scale unit, the configuration | Those are the other units' ports. Faking them keeps the test about this bolt. |
| Routes | The Express app, the real auth service and the real PIN hasher | The repository and the other units' ports | The HTTP contract is what the browser sees, so it is tested as HTTP. |
| Queue | The queue service | OrgaTEX and the session port | The queue's only new knowledge is the session's id. |

No test waits for a clock to tick. Time is injected (`clock: { now: () => … }` and `TestClock`), so
the tests are immediate and deterministic.

**The service test uses a recording audit and a failing audit.** Both are needed: the recording one
lets a test read the event back (its type, its actor, its detail), and the failing one proves that
a resume whose audit write fails does not silently succeed.

## Test counts

| File | Tests | Covers |
|------|-------|--------|
| `weighing-session-resume.test.ts` | 27 | The aggregate's resume and handover rules |
| `weighing-session-resume-service.test.ts` | 27 | The service's orchestration, the audit event and the handover |
| `weighing-session-resume-routes.test.ts` | 20 | The HTTP surface |
| `batch-queue-resume.test.ts` | 10 | The queue's widening |
| **New in this bolt** | **84** | |
| **Module total (weighing-session + batches)** | **545** | 27 files |

Whole workspace: **146 test files, 2229 tests, all passing**. Before this bolt the workspace was
142 files and 2145 tests; the bolt adds 4 files and 84 tests.

## Acceptance criteria, one by one

### Story 013 — resume an interrupted session (FR-44)

| Criterion | Test |
|-----------|------|
| A confirmed component is still `WEIGHED` after the resume | aggregate: "leaves a confirmed component weighed, with its record" and "resets the component in progress and leaves the confirmed one alone"; service: "leaves a confirmed component weighed, with its record"; route: "leaves a confirmed component weighed, with its record" |
| The component in progress restarts cleanly | aggregate: "leaves the interrupted component active", "clears the live measurement", "clears the identity of the interrupted attempt", "clears the lot of the interrupted attempt", "clears the container of the interrupted attempt", "writes no record id" and "clears the override of the interrupted attempt"; service: "puts the operator back on the component in progress", "clears the measurement of the interrupted attempt" and "clears the preconditions of the interrupted attempt"; route: "puts the operator back on the component in progress" and "clears the preconditions of the interrupted attempt" |
| No duplicate record exists | service: "writes no weighing record", "creates no second record when the resume is followed by a weighing" and "refuses a second weighing of a component the resume left confirmed"; route: "writes no weighing record" |
| A different operator may resume, and it is recorded | service: "is allowed for a different operator", "gives the session to the new operator", "names the previous operator in the answer" and "names the previous operator in the audit event"; route: "lets a different operator resume the batch" and "names the previous operator when the session changed hands" |

Also covered: the resume is refused with 409 `NO_ATTEMPT_TO_RESUME` when nothing is in progress
(aggregate, service and route); the same refusal applies when the component in progress was already
weighed before the browser closed, and when the active component is not in the recipe; the resume is
refused with 404 `SESSION_NOT_FOUND` for a session that does not exist; with 401 when nobody is
signed in; and with 400 for a path that names no session. A station with **no audit service**
refuses the resume with 503 `AUDIT_UNAVAILABLE`, and a **failed audit write** fails the resume and
leaves the session untouched. The resume **does not touch the outside system** — the service's test
"does not touch the outside system" asserts that no batch status was requested.

### The edge case — a different operator resumes

| Scenario | Test |
|----------|------|
| Different operator resumes: allowed after sign-in; recorded | service: "is allowed for a different operator" (`handedOver: true`), "gives the session to the new operator", "names the previous operator in the answer", "names the previous operator in the audit event" and "names the new operator as the actor"; route: "lets a different operator resume the batch" (200, `handedOver: true`, `session.operatorId: "op-2"`), "names the previous operator when the session changed hands" and "names no previous operator when nobody changed" |

The handover is recorded in the audit trail as a `RESUME` event whose **actor is the resuming
operator** and whose detail carries the previous operator's id and name — only when the session
actually changed hands. When the same operator resumes their own session, `handedOver` is `false`
and no previous operator appears in either the answer or the event.

### The technical note — the queue shows a `WEIGHING` batch

| Behaviour | Test |
|-----------|------|
| The queue's row carries the id of its batch's open session | queue: "carries the id of the batch's open session on the row" and "gives each row the id of its own session" |
| A batch with no open session carries no id | queue: "carries no id for a batch with no open session", "carries no id for a batch whose session is closed" and "carries no id when the station has no session store" |
| The queue's other fields are untouched | queue: "leaves the row's other fields untouched" and "writes nothing when it reads the queue" |

## Notes on the decisions the tests pin down

**The interrupted attempt ends with the browser (ADR-5).** The aggregate's test "clears the
identity of the interrupted attempt" asserts that `verifiedChemicalId` is `null` as well as the
state being `UNVERIFIED` — the *evidence* is cleared, not merely the flag. The service's test
"clears the preconditions of the interrupted attempt" makes the same point against the stored
session. The route's test "clears the preconditions of the interrupted attempt" proves it over
HTTP.

**The component keeps its identity.** The aggregate's test "keeps the component's identity in the
recipe" asserts that the chemical id, the name and the sequence survive the resume. That is the
answer to "what is the component in progress after a resume": the same component, restarted, not
the queue's suggestion.

**A resume writes no weighing record.** The service's test "creates no second record when the
resume is followed by a weighing" drives the whole path — confirm the first component, move to the
second, interrupt there, resume, and then weigh — and asserts that exactly **one** record exists
and that the confirmed component still points at `rec-1`. The service's test "refuses a second
weighing of a component the resume left confirmed" shows the same fact from the other side: the
confirmation is refused with `CONFIRMATION_REFUSED` because the preconditions were really cleared,
and the record store still holds exactly one record.

**A resume with nothing in progress is a 409, not a component error.** The aggregate's test "is
refused when the component in progress is already weighed" expects `noAttemptToResume("session-1",
"DYE-1180")` — not `componentAlreadyWeighed`. The resume asks "is there an attempt to restart?",
which is a different question from "may this component be weighed twice?".

**The start route was not repurposed.** The route's test "leaves the start route refusing a batch
another operator is weighing" asserts the 409 `SESSION_OWNED_BY_ANOTHER_OPERATOR` still stands.
Touching a queue row never silently hands over somebody's work.

**A failed audit write fails the resume.** The service's test "is refused when the audit event
cannot be written" asserts that the resume throws *and* that the stored session still has
`activeChemicalId: "DYE-4471"` — the session was not changed behind the operator's back. The
service's test "is refused when the station has no audit service" makes the same point for a
station with no trail at all.

**The `RESUME` event is written before the session is saved.** The service's test "writes the event
before the session is saved" observes the order of the writes and expects exactly `["session"]`
after the setup — that is, the audit write happened first and left no session write behind it
because the session write is the last thing the resume does.

## How the suite was run

```text
pnpm -r typecheck     clean (shared, api, web)
pnpm lint             clean
pnpm format:check     clean
pnpm exec vitest run --reporter=dot
  Test Files  146 passed (146)
  Tests       2229 passed (2229)
```

## Open points a human still has to decide

1. **Should a refused resume leave a record in the audit trail?** This bolt's answer is **no**, on
   bolt 024's precedent: a refusal changes nothing, so there is nothing to record, and an event
   describing a resume that did not happen would be a lie. If the product wants every refused
   attempt in the trail, the audit vocabulary has to grow first — a type such as `RESUME_REFUSED`
   is a shared decision and this bolt does not take it on its own.
2. **The queue screen.** The story says "a `WEIGHING` batch in the queue opens at the component in
   progress". This bolt answers the **API** half: the queue's row carries the id of its batch's open
   session, so a client can open the right place. The **screen** is a later UI bolt's work — this
   bolt deliberately does not touch `src/web`, and `src/web/src/api/batch-queue.ts` was not widened
   because the field is optional.
3. **Should a handover be its own audit event type?** This bolt answers **no**: the handover is
   recorded as part of the `RESUME` event, whose detail names the previous operator only when the
   session changed hands. If the product wants a handover to stand on its own in the trail — for
   instance because a handover can happen without a resume — the vocabulary has to grow a
   `HANDOVER` type first.
4. **Should the session remember its previous owner?** Today it does not: the session stores only
   the current owner and the previous one lives in the trail. A handover that happens without a
   resume — which no route offers today — would leave no trace in the session itself.
