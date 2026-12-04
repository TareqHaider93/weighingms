---
stage: implement
bolt: 026-weighing-session
created: 2026-12-04T16:45:00Z
---

## Implementation Walkthrough: weighing-session (bolt 026: completion and summary)

### Summary

A weighing session can now be completed and the finished batch can be read back. The completion
refuses a batch whose components are not all finished, and it names the ones that are outstanding.
When every component is finished, the session is saved as `COMPLETED` **before** anything outside
the station is asked, the consumption is posted, the outside system's state is advanced to
`WEIGHED` and the ticket is printed. A failure of the outside system leaves the write-back
`PENDING`; a failure of the printer leaves the print `FAILED`. Neither undoes the completion.

The summary is a **read model over the stored weighing records**: every number it shows is derived
from a record that is already in the store, so a restart of the application changes nothing about
it. It is read by session id and by batch id, and neither route weighs anything.

The bolt also **closes the gap** bolt 024 left open: an overridden weighing wrote no weighing
record, so the summary — a read model over records — would have shown an overridden component as
nothing at all. The override now writes a record, and the record carries the authorisation as its
own field. The shared kernel's `WeightClassification` is **unchanged**: `UNDER`, `ACCEPTABLE` and
`OVER` remain measurements, and the authorisation says how the weighing was accepted.

### Structure Overview

- The **aggregate** gains the completion: `completeSession`, `outstandingComponents`,
  `isFinishedComponent`, `sessionNotCompletable`, `weighingRecordMissing`, and the session's
  `completedAt`. The rule lives here, so the API and the UI refuse identically.
- The **read model** is a new file of its own, `completion-summary.ts`. It is a **pure function**:
  it is given the session, the records and the states of the outside systems, and it derives
  everything it shows. It holds nothing and writes nothing. It is separate from the aggregate
  because the summary is the read side of the module and the aggregate is the write side.
- The **completion service** is the orchestration: it owns the order of the steps and the rule that
  a downstream failure never undoes the weighing.
- The **routes** gain three endpoints, mounted beside the session's own on the same path:
  `POST /weighing-session/sessions/:sessionId/complete`,
  `GET /weighing-session/sessions/:sessionId/summary` and
  `GET /weighing-session/batches/:batchId/summary`.
- The **record** gains the `override` field. The record's `result` stays the measurement of where
  the weight fell; the authorisation is a separate field (ADR-1, accepted on 2026-12-04). ADR-2 of
  this bolt amends ADR-4's vocabulary, so the memory bank says one thing about the result of an
  overridden record.

### Completed Work

- [x] `src/api/src/weighing-session/weighing-session.ts` — `WeighingSession.completedAt`,
  `isFinishedComponent`, `outstandingComponents`, `sessionNotCompletable`,
  `weighingRecordMissing`, `completeSession`; `startSession` sets `completedAt: null`.
- [x] `src/api/src/weighing-session/completion-summary.ts` (**new**) — `SummaryComponentStatus`,
  `SummaryComponent`, `SummaryWriteback`, `SummaryPrint`, `CompletionSummary`, `SummaryFacts`,
  `statusOf`, `buildSummary`, `summaryRecordMismatch`.
- [x] `src/api/src/weighing-session/weighing-session-completion-service.ts` (**new**) —
  `CompletionClock`, `CompletionOutcome`, `WeighingSessionCompletionService`,
  `CompletionServiceDependencies`, `createCompletionService`.
- [x] `src/api/src/weighing-session/weighing-session-completion-routes.ts` (**new**) — the three
  routes and the path's reader.
- [x] `src/api/src/weighing-session/weighing-record.ts` — `RecordOverride`, the draft's `override`
  field and the factory's checks on it.
- [x] `src/api/src/weighing-session/weighing-session-service.ts` — the override path writes its
  record in ADR-4's order (record, then the component's state and `recordId`, then the save); the
  finished-component rule is checked **before** the record is written; `writeRecord` takes the
  authorisation; `OverrideOutcome` carries the record.
- [x] `src/api/src/weighing-session/weighing-record-repository.ts` — `findByBatchId`.
- [x] `src/api/src/weighing-session/prisma-weighing-record-repository.ts` — the override is read
  and written; a stored override it cannot read is refused; `findByBatchId`.
- [x] `src/api/src/weighing-session/prisma-weighing-session-repository.ts` — `completedAt` is read
  and written.
- [x] `src/api/src/weighing-session/testing/in-memory-weighing-record-repository.ts` —
  `findByBatchId`; the override is copied.
- [x] `src/api/src/app.ts` — the completion router is mounted beside the session's own.
- [x] `src/api/src/main.ts` — the completion service is created and wired.
- [x] `src/api/prisma/schema.prisma` — `WeighingSession.completedAt DateTime?`,
  `WeighingRecord.override Json?`.
- [x] `src/api/src/weighing-session/weighing-session-completion.test.ts` (**new**, 25 tests) — the
  aggregate's completion rules.
- [x] `src/api/src/weighing-session/completion-summary.test.ts` (**new**, 27 tests) — the read
  model's rules.
- [x] `src/api/src/weighing-session/weighing-session-completion-service.test.ts` (**new**, 34
  tests) — the orchestration, the order of the steps and the downstream failures.
- [x] `src/api/src/weighing-session/weighing-session-completion-routes.test.ts` (**new**, 20
  tests) — the HTTP surface.
- [x] `src/api/src/weighing-session/weighing-record.test.ts` — the authorisation's rules.
- [x] `src/api/src/weighing-session/weighing-session-record-service.test.ts`,
  `weighing-session-override-service.test.ts`, `weighing-session-override-routes.test.ts`,
  `testing/in-memory-weighing-record-repository.test.ts` — extended for the new field and the
  record the override now writes.

### Key Decisions

- **The record carries the authorisation as its own field** (ADR-1, accepted by the product on
  2026-12-04). `UNDER`, `ACCEPTABLE` and `OVER` say where the weight fell; the authorisation says
  how the weighing was accepted. The shared kernel is **not** touched, and `WEIGHING_RESULTS` still
  has exactly three values. A fourth classification would have said that a decision is a
  measurement.
- **The authorisation carries only what the record does not already say** (ADR-1): the supervisor,
  the reason and the time. The authorised reading is on the record as `actualMg`, and its
  classification is the record's `result`. Carrying either of them inside the authorisation as well
  would put the same fact in two places, and two places that could disagree.
- **ADR-4's order still stands; only its vocabulary was amended** (ADR-2 of this bolt). ADR-4 of
  bolt 023 promised that the override writes a record "with a result of `OVERRIDDEN`" — a fourth
  value in the shared kernel. ADR-2 supersedes that one sentence and leaves ADR-4's accepted
  decision — the order of the two writes — exactly as it was.
- **The override now writes a record**, in ADR-4's order. Before this bolt, an overridden
  component was finished without a record behind it, and the summary — a read model over records —
  would have shown it as nothing. The rule "a finished component always has a record" is now true
  for an overridden component too, and the completion enforces it.
- **The record's `result` is the classification of the authorised reading**, never `ACCEPTABLE`. An
  out-of-tolerance weighing was not acceptable; it was overridden. The factory refuses a record
  that claims otherwise.
- **The session is saved before anything outside the station is asked.** The weighing is the
  station's own work; the write-back and the print are requests to other systems, and neither may
  undo a completed batch.
- **The consumption is posted before the status is advanced.** The outside system must never say
  `WEIGHED` for a batch it has no consumption for.
- **A downstream failure is a state, not an error.** A refused posting is `PENDING` with the reason
  written down; a refused print is `FAILED` with the reason written down. Both are caught in the
  completion service and neither is raised to the operator.
- **The summary is a pure function.** It is given the session, the records and the outside
  systems' states, and it derives everything. That is what makes it the same after a restart.
- **The summary is refused when the store is broken.** A component the session calls `OVERRIDDEN`
  whose record carries no authorisation would be shown as an exception with no exception to show,
  and the other way round would hide one. The mismatch is refused (500) rather than summarised.
- **"All within tolerance" is false for a batch with an override.** A weighing accepted on a
  supervisor's judgement was out of tolerance, and a summary that said otherwise would be wrong.
- **The batch summary is found through the records.** `findByBatchId` names the session the
  weighing happened in, so a `WEIGHED` batch opened from the queue opens read-only even though the
  reader never opened that session.
- **The summary refuses a session that has not been completed** (409). A summary of a batch that is
  still being weighed would be a summary of half a batch.

### Deviations from Plan

- The plan named a `CompletionGatekeeper`, a `SummaryReader` and a `CompletionOrchestrator` as
  three domain services. They are **one** service with three operations: `completeSession`,
  `getSummary` and `getBatchSummary`. Three factories over one set of dependencies would have
  meant three places that know the order of the steps, and the order is the rule.
- The plan's `SessionCompletion` and `CompletionRefusal` value objects did not earn their keep. The
  completion's outcome is the summary, and the refusal is an `AppError` with the outstanding
  components in its details — which is what every other refusal in the module already is.
- The plan did not say what the summary shows for an overridden component, because at the time of
  the plan no record existed for one. It is answered in ADR-1 and in the DDD-01 model.
- The plan's shape for the authorisation carried the authorised reading inside it as well. It was
  dropped once the product confirmed the record's shape: the reading is already on the record as
  `actualMg`, and its classification is already the record's `result`. The **session's** own copy of
  the authorisation does keep the reading, because on the session it is the only statement of what
  was authorised.
- The override path now checks that the component is not already finished **before** the record is
  written. Without that, a second override of the same component would be refused with
  `WEIGHING_RECORD_EXISTS` — a store's answer — instead of `OVERRIDE_NOT_PENDING`, which is the
  domain's answer and the one the operator can act on. The refused attempt now also leaves no
  record behind.
- The Prisma client is **regenerated** as part of the change: the schema gained two fields, and
  the generated types are the ones the repositories are written against.

### Dependencies Added

- None. The write-back service (bolt 012), the print job service (bolt 016) and the OrgaTEX
  adapter (bolt 005) all existed; this bolt calls them and wires them together.

### Developer Notes

- **The story's edge case** — "Last component overridden: counts as weighed; the override is
  flagged" — is met in three places: `isFinishedComponent` counts `OVERRIDDEN` as finished, so the
  completion accepts it; the summary shows the component's status as `OVERRIDDEN` and carries the
  authorisation; and the summary's `allWithinTolerance` is **false**, which is the second story's
  edge case ("Batch with an override: 'All within tolerance' shows NO").
- **The ticket already knows about an override.** `TicketSummary.override` and `TicketOverride`
  exist in `src/api/src/tickets/ticket-types.ts`, and `statusLineFor` builds the status line from
  them. The completion service fills that field from the summary's first override, so a batch that
  was accepted on a judgement never claims on its ticket that every component was within
  tolerance.
- **A batch the outside system no longer knows is still printable.** The ticket's order number,
  machine and shade fall back to empty text when the outside system cannot be read. A finished
  batch must not fail to print because the outside system is down.
- The whole workspace suite passes: 146 files, 2258 tests. This bolt adds 4 files and 114 tests to
  the 142 files and 2144 tests it started from.
