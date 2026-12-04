---
stage: test
bolt: 023-weighing-session
created: 2026-12-04T12:50:00Z
---

## Test Report: weighing-session (bolt 023: weighing record, persist-before-report, quit with audit)

This report records what was tested, how it was tested and what the results were. It closes stage 5
of the bolt.

## What was built

Bolt 023 extends bolt 022's weighing-session module rather than building a parallel one:

- A new thing — the **weighing record**, with its own port (`WeighingRecordRepository`, no update
  and no delete), its own Prisma model in `PROTECTED_MODELS`, a Prisma store and an in-memory
  store.
- Two new operations on the existing aggregate — `recordWeighing` and `quitComponent` — and one new
  field on the component, `recordId`.
- One new route — `POST /weighing-session/sessions/:sessionId/components/:chemicalId/quit` — and
  one changed answer: the confirm route's body grew a `record`.

The confirm route's **path and refusals are unchanged**. Only its answer grew a field.

## Test strategy

Tests were written in the order the layers sit: the record's own rules first, then the aggregate's
rules, then the service's orchestration, then the HTTP surface, then the stores.

The scale of the test doubles follows the shape of the code under test:

| Layer | What is real | What is stubbed | Why |
|-------|---------------|-----------------|-----|
| Record | The rules | Nothing | The record factory is a pure function over a draft, so nothing has to be faked. |
| Aggregate | The rules | Nothing | The rules are pure, so nothing has to be faked to exercise them. |
| Service | The aggregate, the record store, the session store, the audit service | OrgaTEX, the queue, the container master, the scale unit, the configuration | Those are the other units' ports. Faking them keeps the test about this bolt. |
| Routes | The Express app, the real auth service | The repository and the other units' ports | The HTTP contract is what the browser sees, so it is tested as HTTP. |

Two test doubles carry extra weight in this bolt, because this bolt is **about** the order of two
writes:

- A **recording audit** keeps every event it was given, so a test can read back the `ABANDON`
  event and its detail.
- A **write log** — the record store and the session store are wrapped in spies that push
  `"record"` and `"session"` into one array. The array's order *is* the assertion: it is how the
  persist-before-report rule (ADR-4) is pinned down.

No test waits for a clock to tick. Time is injected (`clock: { now: () => … }`), and the record's
own ids are injected (`newRecordId: () => "rec-1"`), so the tests are immediate and deterministic.

## Test counts

| File | Tests | Covers |
|------|-------|--------|
| `weighing-record.test.ts` | 22 | The record's rules and the tolerance band |
| `weighing-session-record.test.ts` | 22 | The aggregate's two new operations and the typed refusals |
| `weighing-session-record-service.test.ts` | 23 | The service's orchestration and the order of the writes |
| `weighing-session-record-routes.test.ts` | 16 | The HTTP surface |
| `testing/in-memory-weighing-record-repository.test.ts` | 10 | The in-memory store and the two layers of immutability |
| **New in this bolt** | **93** | |
| `weighing-session.test.ts` | 32 | Bolt 020's aggregate rules (1 assertion extended) |
| `weighing-session-service.test.ts` | 24 | Bolt 020's service rules (1 assertion extended) |
| `weighing-session-gate.test.ts` | 20 | Bolt 022's gate rules (1 fixture extended) |
| `weighing-session-preconditions-service.test.ts` | 31 | Bolt 022's service rules (1 harness extended) |
| `weighing-session-preconditions-routes.test.ts` | 33 | Bolt 022's routes (1 harness extended) |
| `weighing-session-routes.test.ts` | 20 | Bolt 020's routes |
| `testing/in-memory-weighing-session-repository.test.ts` | 8 | The in-memory session store |
| **Module total** | **285** | |

Whole workspace: **133 test files, 2003 tests, all passing** (baseline before this bolt: 128 files,
1910 tests).

Five of bolt 020's and bolt 022's assertions were **extended** rather than replaced: the aggregate's
"gives every component the target and tolerance of the recipe", the service's "builds the
components from the recipe" and the gate's fixture now also state the `recordId` every component
starts with (null), and bolt 022's two harnesses were given a record store so their confirmations
still succeed. The rules they were checking are unchanged; the expected objects grew a field
because the component grew a field.

## Acceptance criteria, one by one

### Story 007 — record the confirmed weighing (FR-25)

| Criterion | Test |
|-----------|------|
| The record stores batch, recipe, chemical, target, actual, tolerance min and max, scale, result, lot, container, tare, operator and time | service: "carries every field of the weighing" — the whole record is asserted field by field, including `toleranceMinMg: 93_500` and `toleranceMaxMg: 94_500` |
| An update or delete is impossible | store: the in-memory store's append-only shape, and the port's own shape — `PROTECTED_MODELS.has("WeighingRecord")` is true while `PROTECTED_MODELS.has("WeighingSession")` is false, so the guard was added to the record and not to the session |
| A correction is a new record referencing the original | record: the factory accepts a `correctsRecordId` and keeps it; the Prisma store refuses a malformed correction on the way back in |
| A second confirmation of the same component creates no second record | service: "is not written twice for the same component" and "refuses a second confirmation of the same component"; route: "creates no second record for a second confirmation" and "answers 409 for a confirmation of a component that already has a record" |
| The record is not yet persisted → the UI is not shown as WEIGHED | service: "is not shown as WEIGHED when the store refuses the record" — the store fails, the confirmation throws `WEIGHING_RECORD_WRITE_FAILED` (503), the component is still `ACTIVE`, its `recordId` is null and the store is empty; service: "is written before the session is told the component is weighed" asserts the write log reads `["record", "session"]`; route: "stores the record before the answer is sent" |
| *Edge* the database is unavailable → the confirmation is refused and nothing looks successful | service: the failed-write test above; service: "is refused when the station has no record store" (`WEIGHING_RECORD_STORE_UNAVAILABLE`, 503) |
| A refused confirmation writes no record | service: "is not written for a refused confirmation" (a reading of 94,600 mg is outside the band); route: "writes no record for a refused confirmation" |

Also covered: the record's factory refuses a draft with no id, session, batch, chemical, scale,
operator or timestamp, a result the station does not know, a quantity that is not a whole number of
milligrams and an inverted band; the Prisma store validates every value that comes back from the
database rather than trusting it; a confirmation for another operator's session writes no record;
the band is clamped at zero, so a target below its tolerance has a lower edge of zero.

### Story 009 — quit the component (FR-26)

| Criterion | Test |
|-----------|------|
| The component returns to PENDING | aggregate: "puts the component back to PENDING"; service and route: the stored component's state is `PENDING` |
| The measurement resets | aggregate: "resets the measurement"; service and route: the stored session's `measurement` is null |
| No weighing record exists | aggregate: "leaves no record behind" (`recordId` is null); service and route: "writes no weighing record" — the record store is empty |
| An ABANDON audit event does | service and route: "writes an ABANDON audit event" — the event's type, actor and session are asserted; service: "names the batch and the component in the ABANDON event" |
| *Edge* quit after identity was verified → the verification resets | aggregate: "resets the verification, because the attempt is over" — identity is `UNVERIFIED`, lot and container are `UNCONFIRMED`; service and route: the same |
| The quit does not leave the batch | aggregate, service and route: the session's status is still `ACTIVE`, its batch id and operator are unchanged, and the outside system's write side is never called |

Also covered: a quit of a component that is not the active one is refused
(`NO_ATTEMPT_TO_QUIT`, 409) and writes no audit event; a quit of a component that is not in the
recipe is refused (`COMPONENT_NOT_FOUND`); a quit of a component that has already been weighed is
refused (`COMPONENT_ALREADY_WEIGHED`, 409); a refused quit changes nothing; a quit for another
operator's session is refused and writes no audit event; the other components are left exactly as
they were; the quit route answers 404 for an unknown session and 401 without a signed-in user.

## Notes on two decisions the tests pin down

**The order of the two writes is a rule, not an accident.** The service's write log makes the
order observable: the record store is asked to write first, the session store second. A test that
asserts `["record", "session"]` will fail the moment someone reorders those two calls, which is
exactly the point of ADR-4 — a browser that reads the session can never see a weighed component
without a record behind it. The mirror of the same rule is the failed-write test: when the record
store refuses, the session is never touched at all.

**Immutability has two layers and the tests check the right one.** The port has no `update` and no
`delete` — a caller cannot express "change this record" because there is no method for it — and
the Prisma model is in `PROTECTED_MODELS`, so the client extension refuses `update`, `updateMany`,
`updateManyAndReturn`, `upsert`, `delete` and `deleteMany` with `RECORD_IMMUTABLE` (409). The
store test asserts the model's membership of `PROTECTED_MODELS` rather than the extension's
behaviour, because the extension's own refusal is the audit trail's existing behaviour and is
already tested there.

## How the suite was run

```text
pnpm -r typecheck     clean (shared, api, web)
pnpm lint             clean
pnpm format:check     clean
pnpm exec vitest run --reporter=dot
  Test Files  133 passed (133)
  Tests       2003 passed (2003)
```

## Open points a human still has to decide

The open points from the design artifact that no test can settle are unchanged and still open:
whether a crash between the two writes should be repaired by a reconciliation job (this bolt
surfaces the orphan through the duplicate refusal instead), whether the corrections workflow
should be added to the UI (the record can carry `correctsRecordId`, but nothing in the running
station writes a correction yet), and whether the `WEIGHED` component should carry the record
itself in the session body (it carries the record's **id** today). The supervisor override
(bolt 024) and the overshoot/surplus work (bolt 025) are separate bolts and were deliberately left
out.
