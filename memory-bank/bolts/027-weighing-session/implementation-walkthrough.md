---
stage: implement
bolt: 027-weighing-session
created: 2026-12-04T15:30:00Z
---

## Implementation Walkthrough: weighing-session (bolt 027: resume an interrupted session)

### Summary

A weighing session whose browser closed can now be picked up again. The operator posts to
`POST /weighing-session/sessions/:sessionId/resume`; the station puts them back on the component
that was in progress, with the interrupted attempt closed off — the live measurement is dropped and
all three preconditions (identity, lot, container) are cleared, because the physical evidence
belongs to the attempt that ended with the browser. Components that were already confirmed stay
`WEIGHED` with their record behind them, and **no weighing record is written by the resume**. A
different operator may resume after signing in; the session changes hands and the change is written
to the audit trail as a `RESUME` event that names both operators.

### Structure Overview

- The **aggregate** gains two operations and two error constructors. `resume` closes the interrupted
  attempt and leaves the component `ACTIVE`; `handOver` gives the session to a new owner. The
  previous owner travels in the service's answer and in the audit event, not on the session.
- The **service** gains `resumeSession`. It loads the session, decides whether the session changes
  hands, resets the attempt, writes the `RESUME` audit event and then saves the session.
- The **routes** gain one endpoint: `POST /weighing-session/sessions/:sessionId/resume`, with no
  body. The existing start route keeps its own meaning — it still refuses a batch that another
  operator is holding.
- The **audit vocabulary** gains one type, `RESUME`, in `audit-event.ts` and in the Prisma
  `AuditEventType` enum.
- The **batch queue** is widened additively: a row carries the id of its batch's open session, and
  the queue service can answer `findOpenSessionId(batchId)`. The queue learns the id from the
  session **port** — it never asks the session module about its rules.

### Completed Work

- [x] `src/api/src/weighing-session/weighing-session.ts` — `noAttemptToResume`,
  `handoverOwnerMissing`, `resume`, `handOver`.
- [x] `src/api/src/weighing-session/weighing-session-service.ts` — `ResumeOutcome`,
  `resumeSession`.
- [x] `src/api/src/weighing-session/weighing-session-routes.ts` — the resume route.
- [x] `src/api/src/audit/audit-event.ts` — the `RESUME` event type.
- [x] `src/api/prisma/schema.prisma` — `RESUME` in the `AuditEventType` enum; the Prisma client
  was regenerated.
- [x] `src/api/src/batches/batch-queue-service.ts` — `BatchQueueEntry.sessionId?`,
  `findOpenSessionId`, the optional `sessions` dependency.
- [x] `src/api/src/main.ts` — the session store is created once and shared by the queue and the
  weighing-session service.
- [x] `src/api/src/weighing-session/weighing-session-resume.test.ts` (27 tests) — the aggregate's
  resume and handover rules.
- [x] `src/api/src/weighing-session/weighing-session-resume-service.test.ts` (27 tests) — the
  service's orchestration, the audit event and the handover.
- [x] `src/api/src/weighing-session/weighing-session-resume-routes.test.ts` (20 tests) — the HTTP
  surface.
- [x] `src/api/src/batches/batch-queue-resume.test.ts` (10 tests) — the queue's widening.

### Key Decisions

- **The interrupted attempt ends with the browser** (ADR-5). The resume is modelled as a *quit* of
  the interrupted attempt followed by a *re-selection* of the same component, so the component is
  left `ACTIVE` and the operator lands on it rather than on the queue's suggestion. This is what
  makes the story's sentence — "a `WEIGHING` batch in the queue opens at the component in progress"
  — true at the API level.
- **The component keeps its identity and loses its evidence.** Which chemical is being weighed
  survives the resume; the live measurement, the three preconditions and the override do not. ADR-3
  already says the preconditions belong to the attempt rather than to the component; after an
  interruption that argument is stronger, not weaker, because the operator who resumes may be a
  different person who never saw the bottle that was weighed.
- **`resume` refuses a component that is already weighed.** The question the resume asks is "is
  there an attempt to restart?", not "may this component be weighed twice?". A session whose last
  weighing was confirmed before the browser closed has no interrupted attempt, so the answer is
  `NO_ATTEMPT_TO_RESUME` (409) — not a component error.
- **The resume writes no weighing record.** The record is the append-only evidence of a weighing;
  a resume is not a weighing. Only a confirmation writes one.
- **The audit event's actor is the resuming operator.** The detail carries the session's batch, the
  chemical in progress and its name; on a handover it also carries the previous operator's id and
  name. The session itself stores only the *current* owner — the previous one lives in the trail.
- **A failed audit write fails the resume**, exactly as a failed audit write failed the override in
  bolt 024. A resume that happened but was not recorded is not a resume anybody can defend.
- **The start route was not repurposed.** It still refuses a batch another operator is holding with
  `SESSION_OWNED_BY_ANOTHER_OPERATOR`. Touching a queue row never silently hands over somebody's
  work; the handover happens only where it is asked for.
- **The queue was widened, never repurposed.** `BatchQueueEntry.sessionId` is optional and additive,
  and `findOpenSessionId` is a new method beside the old ones. The queue depends on the session
  **port** (`SessionRepository`), so the rule "a session is open when its status is `ACTIVE`" stays
  in the session module.

### Deviations from Plan

- The plan's domain model named a `Handover` value object with a `handedOverAt` moment. The
  value object was **removed altogether**: nothing in the code consumes it, so it would have been an
  unused export, and the project's standards forbid one. The handover is carried by the service's
  answer and by the audit event — the moment of the change belongs to the event, and a timestamp on
  the session would have been a second record of the same fact.
- The plan listed the "the queue carries the session id" behaviour inside the session module's
  design. It was implemented in the **queue** module, where the row lives, and the session module
  was left untouched by it — the dependency points one way only.

### Dependencies Added

- None. The session repository, the audit service and the queue service all existed; this bolt
  calls them and wires the shared session store into the queue.

### Developer Notes

- **The story's acceptance criteria** are met by three facts, each pinned by a test: a confirmed
  component stays `WEIGHED` with its record; the component in progress restarts with no record; and
  a second record for the same component never appears. The service test "creates no second record
  when the resume is followed by a weighing" drives the whole path — confirm the first component,
  move to the second, interrupt, resume, weigh — and asserts that exactly one record exists.
- **A confirmation after a resume is refused by the gate**, not by the module: the preconditions
  were reset, so the gate answers `CONFIRMATION_REFUSED`. The service test asserts that code
  exactly, because the refusal is the proof that the preconditions were really cleared.
- **The web screen is untouched.** `src/web/src/api/batch-queue.ts` was not widened, because
  `sessionId` is optional and the queue screen is a later UI bolt's work — the same call bolt 021's
  report made. The API contract is this bolt's; the screen is not.
- The whole workspace suite passes: **146 files, 2229 tests**. This bolt adds 4 files and 84 tests
  to the 142 files and 2145 tests it started from.
