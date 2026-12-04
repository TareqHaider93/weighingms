---
stage: test
bolt: 026-weighing-session
created: 2026-12-04T16:55:00Z
---

## Test Report: weighing-session (bolt 026: completion and summary)

This report records what was tested, how it was tested and what the results were. It closes stage 5
of the bolt.

## What was built

Bolt 026 extends the weighing-session aggregate and the weighing record rather than building a
parallel pair:

- The aggregate gained the completion: `completeSession`, `outstandingComponents`,
  `isFinishedComponent`, the two typed refusals and the session's `completedAt`.
- A new file of its own, `completion-summary.ts`, holds the **read model**: a pure function that is
  given the session, the records and the states of the outside systems, and derives everything it
  shows.
- A new `weighing-session-completion-service.ts` holds the **orchestration**: the order of the
  steps and the rule that a downstream failure never undoes the weighing.
- The routes gained three endpoints, mounted beside the session's own on the same path.
- The **weighing record** gained the `override` field, and the **override path** of bolt 024 now
  writes a record — which is what makes the summary able to show an overridden component at all.
- The **shared kernel was not touched.** `WeightClassification` still has three values and
  `WEIGHING_RESULTS` still has three values. The record's `result` stays the **measurement** of
  where the weight fell; the supervisor's **decision** rides on the record's own `override` field.
  ADR-1 records that shape and ADR-2 amends ADR-4's vocabulary.

## Test strategy

Tests were written before the implementation, in the order the layers sit: the aggregate's
completion rules first, then the read model's rules, then the service's orchestration, then the
HTTP surface.

The scale of the test doubles follows the shape of the code under test:

| Layer | What is real | What is stubbed | Why |
|-------|---------------|-----------------|-----|
| Aggregate | The rules | Nothing | The rules are pure, so nothing has to be faked to exercise them. |
| Read model | The rules, the record factory | Nothing | The summary is a function of facts, so the facts are supplied directly. |
| Service | The aggregate, the read model, the in-memory repositories | The write-back, the printing side, the OrgaTEX adapter | Those are the other units' ports. Faking them keeps the test about this bolt and makes a failure easy to place. |
| Routes | The Express app, the real auth service and the real PIN hasher | The repository and the other units' ports | The HTTP contract is what the browser sees, so it is tested as HTTP. |

No test waits for a clock to tick. Time is injected (`clock: { now: () => … }`), so the tests are
immediate and deterministic.

**The completion service's stubs are the point of the bolt.** The story's third criterion is that a
down OrgaTEX or a down printer does not undo the completion, so the harness can make the write-back
throw and the printer throw and then asserts that the batch is still `COMPLETED`. The stubs record
the **order** of the calls as well, so "the consumption is posted before the status is advanced" is
a tested fact and not a comment.

## Test counts

| File | Tests | Covers |
|------|-------|--------|
| `weighing-session-completion.test.ts` | 20 | The aggregate's completion rules |
| `completion-summary.test.ts` | 31 | The read model's rules |
| `weighing-session-completion-service.test.ts` | 34 | The orchestration, the order of the steps and the downstream failures |
| `weighing-session-completion-routes.test.ts` | 21 | The HTTP surface |
| **New in this bolt** | **106** | |
| `weighing-record.test.ts` | 30 | The record's rules (8 assertions added for the authorisation) |
| `weighing-session-record-service.test.ts` | 23 | Bolt 023's record service (1 assertion extended) |
| `weighing-session-override-service.test.ts` | 29 | Bolt 024's override service (the record store added, and the 8 tests of the record an override writes) |
| `weighing-session-override-routes.test.ts` | 23 | Bolt 024's override routes (the record store added) |
| `testing/in-memory-weighing-record-repository.test.ts` | 10 | The in-memory repository (1 assertion extended) |
| `weighing-session.test.ts` | 32 | Bolt 020's aggregate rules |
| `weighing-session-service.test.ts` | 24 | Bolt 020's service rules |
| `weighing-session-gate.test.ts` | 20 | Bolt 022's gate rules |
| `weighing-session-preconditions.test.ts` | 24 | Bolt 022's precondition rules |
| `weighing-session-preconditions-service.test.ts` | 31 | Bolt 022's precondition services |
| `weighing-session-preconditions-routes.test.ts` | 33 | Bolt 022's precondition routes |
| `weighing-session-override.test.ts` | 13 | Bolt 024's aggregate override rules |
| `weighing-session-override-gate.test.ts` | 20 | Bolt 024's override gate rules |
| `weighing-session-record.test.ts` | 22 | Bolt 023's record rules |
| `weighing-session-record-routes.test.ts` | 16 | Bolt 023's record routes |
| `weighing-session-routes.test.ts` | 20 | Bolt 020's routes |
| `testing/in-memory-weighing-session-repository.test.ts` | 8 | The in-memory session repository |
| **Module total** | **484** | |

Whole workspace: **146 test files, 2266 tests, all passing**. Before this bolt the workspace was
142 files and 2144 tests; the bolt adds 4 files and 106 tests, and the remaining 16 tests come from
the extension of the existing record tests — 8 of them in the override service, which now watches the
order of the two writes.

The existing assertions that were extended rather than replaced: the record's "carries every field
of the weighing" and the record service's "carries every field of the weighing" now also state the
`override: null` a weighing accepted on its weight carries. The rule they check is unchanged; the
expected object grew a field because the record grew a field. The in-memory repository's fixture
gained the same field for the same reason.

## Acceptance criteria, one by one

### Story 011 — complete batch (FR-30)

| Criterion | Test |
|-----------|------|
| Five of five components weighed → the session is COMPLETED | aggregate: "completes the session when every component is weighed" and "says when the batch was completed"; service: "completes the session" and "says when the batch was completed"; route: "completes the session" — 200 |
| … the batch becomes WEIGHED | service: "advances the outside system's state of the batch to WEIGHED" — the stub records the call |
| … write-back and printing are triggered | service: "posts the consumption to the outside system" and "prints the ticket"; route: "carries the write-back's and the print's own state" |
| Only four of five weighed → refused by the API | aggregate: "refuses while a component is still outstanding" and "names the outstanding components in the refusal"; service: "refuses a batch that is not finished"; route: "answers 409 for a batch that is not finished" — 409 with `SESSION_NOT_COMPLETABLE` |
| OrgaTEX or the printer down → completion still succeeds with PENDING or print-failed | service: "still completes the batch" and "reports the write-back as pending" (`PENDING` plus the reason) and "still completes the batch when the printer is down" and "reports the print as failed" (`FAILED`); route: "still completes the batch when the outside system is down" and "still completes the batch when the printer is down" — both 200 |

### Story 012 — completion summary and review (FR-31, FR-32)

| Criterion | Test |
|-----------|------|
| The summary shows required, actual and status per component | read model: "shows the required weight of each component", "shows the actual weight of each component" and "is shown as WEIGHED"; route: "shows the required, the actual and the status of each component" |
| … total dispensed | read model: "shows the total that was dispensed"; route: "shows the total, the elapsed time and the operator" |
| … elapsed time | read model: "shows how long the weighing took" |
| … operator | read model: "shows the operator who weighed the batch"; route: "shows the total, the elapsed time and the operator" |
| … overrides | read model: "carries the supervisor's authorisation" and "lists the override in the batch's own overrides" |
| … write-back status | read model: "shows the write-back's own state" and "shows a pending write-back when there is none to show"; route: "shows the overrides and the write-back's state" |
| A WEIGHED batch opened later shows the stored summary read-only | service: "finds it through the batch's own records" and "works for a batch the reader has never opened a session for"; route: "answers 200 for a weighed batch" and "shows the stored summary read-only" |
| After a restart the records are still there | service: "is the same after the application is restarted" — a **new** completion service over the same store shows the same summary |
| No route weighs anything from a summary | route: "weigh nothing: the summary is a read-only view" — the completion router's own routes are enumerated and there is no write method on any summary path |

### The edge case — a batch with an override

| Scenario | Test |
|----------|------|
| Last component overridden: counts as weighed | aggregate: "completes a session whose last component was overridden" — `COMPLETED`; aggregate: "count an overridden component as finished" |
| The override is flagged | read model: "is shown as OVERRIDDEN" and "carries the supervisor's authorisation"; route: the summary carries the component's status |
| Batch with an override: "All within tolerance" shows NO | read model: "makes the batch not within tolerance" — `allWithinTolerance` is `false` |

## Notes on the decisions the tests pin down

**The summary shows an overridden component because the override now writes a record.** This is the
gap the bolt was given to close, and the tests make it visible from both ends. The read model's
"is shown as OVERRIDDEN" reads the record's `override` field; the read model's "refuses a component
that was overridden without an authorisation" refuses the broken store in the other direction; and
the record service's tests show that the override path writes its record in ADR-4's order.

**The shared kernel was not given a fourth classification.** The record's test "is never a fourth
classification" asserts that `WEIGHING_RESULTS` has exactly three values and that none of them is
`OVERRIDDEN`. The record's test "cannot say the weighing was within the tolerance" refuses a record
that claims an override on an `ACCEPTABLE` result. The record's `result` stays the measurement of
where the weight fell, and the authorisation is a separate field.

**A finished component always has a record.** The service's "refuses a finished component that has
no weighing record" and "does not post anything when it refuses" hold. The aggregate's
`WEIGHING_RECORD_MISSING` refusal is what makes the rule enforceable rather than merely stated.

**The session is saved before the outside systems are asked.** The service's "saves the session
before it asks the outside system anything" holds with the write-back throwing: the stored session
is `COMPLETED` and the stub recorded the call. The weighing is the station's own work, and a
downstream failure may never undo it.

**The consumption is posted before the status is advanced.** The service's "posts the consumption
before it advances the status" and "prints the ticket last" compare the recorded order of the
calls. The outside system must never say `WEIGHED` for a batch it has no consumption for.

**The completion is idempotent.** The service's "completes the same batch twice without posting
twice" and "keeps the moment of the first completion when it completes twice" hold: the second
completion reuses the first moment, so the summary's elapsed time does not change under the
operator's feet.

**The summary refuses a broken store.** The read model's four mismatch tests hold: a component with
no record, a component that was overridden without an authorisation, and a record that carries an
authorisation the component does not. Each is refused with `WEIGHING_RECORD_INVALID` (500) rather
than summarised, because a summary that hid an exception would be worse than one that refused.

**The summary is a read model, not a second copy.** The service's "is the same after the
application is restarted" builds a **new** completion service over the same repositories and reads
the same numbers. Nothing about the summary is held in memory between the completion and the read.

**A refused override leaves no record.** The override path checks that the component is not already
finished **before** it writes the record, so a second override of the same component is refused
with the domain's `OVERRIDE_NOT_PENDING` rather than the store's `WEIGHING_RECORD_EXISTS`, and it
leaves no record behind.

**A batch the outside system no longer knows is still printable.** The service's "still prints the
ticket when the outside system cannot be read" and "prints a ticket without the outside system's
fields when it cannot be read" hold: the ticket's order number and machine fall back to empty text
and the batch status still reads `WEIGHED`.

## How the suite was run

```text
pnpm -r typecheck     clean (shared, api, web)
pnpm lint             clean
pnpm format:check     clean
pnpm exec vitest run --reporter=dot
  Test Files  146 passed (146)
  Tests       2266 passed (2266)
```

## Open points a human still has to decide

1. **Should the completion be refused when the outside system cannot be read?** This bolt's answer
   is **no**: the completion succeeds with the write-back `PENDING` and the print `FAILED`, because
   the operator's weighing happened and the station says so. If the product wants a batch that
   cannot be written back to stay `ACTIVE` instead, the rule belongs in the completion service and
   not in the domain.
2. **Should a supervisor's override be shown on the ticket of a batch with more than one
   override?** This bolt fills `TicketSummary.override` from the summary's **first** override, in
   recipe order, because the ticket's status line names one override. A batch with two overrides
   shows the first one on the ticket and both of them in the summary. If the ticket should name all
   of them, the ticket module's `TicketSummary` has to grow, and that is bolt 016's shape.
3. **The write-back's pending store is still in memory.** The completion service asks the write-back
   service for the batch's state, and the write-back service keeps its pending item in memory until
   the durable store lands. A restart therefore loses a pending write-back's *queue*, though the
   summary's own numbers come from the records and survive. That is bolt 012's open point, not this
   bolt's.

## The one decision that was open, and is now closed

The shape of the override on the record was **put to the product and answered on 2026-12-04**. The
record keeps its `result` as the **measurement** — the shared kernel's own three values, with
`WEIGHING_RESULTS` **unchanged** — and carries the **decision** in a separate `override` field:
`supervisorId`, `supervisorName`, `reason` and `authorizedAt`. The authorised reading is not carried
a second time inside the authorisation: it is on the record already, as `actualMg`, and its
classification is the record's `result`.

**ADR-1** of this bolt records the shape and is `status: accepted`. **ADR-2** of this bolt amends
ADR-4 of bolt 023, whose "Next bolts" wording said the override would write "a record with a result
of `OVERRIDDEN`" — a **fourth** value in the shared kernel. ADR-4's accepted decision, which pins
the **order** of the two writes, is untouched; only its vocabulary is amended. The memory bank now
says one thing.

The tests pin the decided shape from both ends:

- the record's test "is never a fourth classification" asserts `WEIGHING_RESULTS` has exactly three
  values and that none of them is `OVERRIDDEN`;
- the record's test "cannot say the weighing was within the tolerance" refuses a record that claims
  an override on an `ACCEPTABLE` result;
- the record's test "does not carry the authorised reading a second time" pins the authorisation's
  four fields and nothing more;
- the override service's eight tests show the record an override writes: it is written, it carries
  the authorised reading as its actual weight, it keeps `UNDER` as its result, it carries the
  supervisor, the reason and the time, and it is written **before** the session is told the
  component is overridden.
