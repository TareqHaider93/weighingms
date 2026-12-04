---
stage: implement
bolt: 032-supervision-and-reports
created: 2026-12-04T18:35:00Z
---

## Implementation Walkthrough: supervision-and-reports (bolt 032: the supervisor's two views)

### Summary

The station can now answer the two questions a supervisor asks from away from the station, over
HTTP, and refuse anyone else who asks.

- **`GET /supervisor/progress`** lists the batches that are `WEIGHING` and the batches that are
  `WEIGHED`, each with its "n of N" progress, its operator, the moment it was started and its
  write-back state.
- **`GET /supervisor/report?from=&to=`** lists the tolerance failures and the overrides of an
  inclusive date range, each with its batch, chemical, operator, supervisor and reason — and says
  how many of the failures a supervisor authorised, and how many authorisations the audit trail
  never saw.

Both are **read-only**. Nothing in this bolt weighs anything, changes a batch, or writes a record.
Both are **supervisor-only**: the guard is bolt 004's, in the audit route's order — `requireSession`
first, so a request without a token is refused before any rule runs, and `requireRole("SUPERVISOR")`
second, so an operator's session is refused with 403 and never reaches the service.

The two read models are **pure functions**, exactly as bolt 026's `buildSummary` is: they are given
what they need and they derive everything they show. The service is the orchestration that gathers
it, and the routes are the HTTP surface.

### Structure Overview

- **`src/api/src/supervision/`** is a **new module of its own**. Unit 010 is its own unit, and the
  supervisor's two views are its own subject; they do not belong in `weighing-session/`, which is
  unit 009's.
- The module holds three **pure read models** and one **orchestration**:
  - `supervisor-date-range.ts` — two station-local dates become the two instants a range covers.
  - `supervisor-progress.ts` — the progress of one batch.
  - `supervisor-report.ts` — the exceptions of a period.
  - `supervisor-service.ts` — reads the stores and hands them to the three.
- `supervisor-routes.ts` is the HTTP surface, with the guard.
- The **"n of N" was not re-derived.** Bolt 026's `completion-summary.ts` was **widened
  additively** with one new function, `progressOf`, beside the existing `buildSummary` and
  `statusOf`. Nothing was renamed, nothing was repurposed, and no existing signature changed.

### Completed Work

- [x] `src/api/src/supervision/supervisor-date-range.ts` (**new**) — `LocalDateRange`,
      `LocalDateRangeInput`, `TimeZone`, `invalidDateRange`, `invalidTimeZone`,
      `isKnownTimeZone`, `localDateOf`, `startOfLocalDay`, `localDateRange`, `addDays`,
      `isWithinRange`.
- [x] `src/api/src/supervision/supervisor-progress.ts` (**new**) — `PROGRESS_BATCH_STATUSES`,
      `isProgressBatchStatus`, `ProgressWriteback`, `SupervisorProgressBatch`,
      `SupervisorProgress`, `NO_PROGRESS_WRITEBACK`, `ProgressBatchDescription`, `ProgressFacts`,
      `progressOfBatch`.
- [x] `src/api/src/supervision/supervisor-report.ts` (**new**) — `SupervisorException`,
      `SupervisorReport`, `ReportFacts`, `isToleranceFailure`, `buildReport`.
- [x] `src/api/src/supervision/supervisor-service.ts` (**new**) — `SupervisorService`,
      `SupervisorServiceDependencies`, `createSupervisorService`.
- [x] `src/api/src/supervision/supervisor-routes.ts` (**new**) — `GET /progress` and `GET /report`,
      both supervisor-only.
- [x] `src/api/src/weighing-session/completion-summary.ts` (**modified**) — **widened
      additively**: `progressOf(session, records)` is added beside `buildSummary` and `statusOf`.
      Nothing is changed.
- [x] `src/api/src/weighing-session/weighing-record-repository.ts` (**modified**) — **widened
      additively**: `findWithinRange(from, to)` is added beside the existing reads.
- [x] `src/api/src/weighing-session/prisma-weighing-record-repository.ts` (**modified**) —
      `findWithinRange` reads the records in the half-open range, oldest first.
- [x] `src/api/src/weighing-session/testing/in-memory-weighing-record-repository.ts` (**modified**) —
      `findWithinRange`.
- [x] `src/api/src/config/config.ts` (**modified**) — **widened additively**: `stationTimeZone` on
      `AppConfig`, default `Asia/Dhaka`, overridable with `STATION_TIME_ZONE`, validated against the
      platform's own time zone list.
- [x] `src/api/src/app.ts` (**modified**) — the supervisor router is mounted under `/supervisor`,
      and only when a supervisor service is given.
- [x] `src/api/src/main.ts` (**modified**) — the supervisor service is created and wired.
- [x] `src/api/src/supervision/supervisor-date-range.test.ts` (**new**, 32 tests).
- [x] `src/api/src/supervision/supervisor-progress.test.ts` (**new**, 14 tests).
- [x] `src/api/src/supervision/supervisor-report.test.ts` (**new**, 13 tests).
- [x] `src/api/src/supervision/supervisor-service.test.ts` (**new**, 17 tests).
- [x] `src/api/src/supervision/supervisor-routes.test.ts` (**new**, 18 tests).
- [x] `src/api/src/weighing-session/weighing-session-override-service.test.ts`,
      `weighing-session-record-service.test.ts` — extended for the widened record port.

### Key Decisions

- **The operator is refused with 403, not 401.** The person is signed in at the station; the
  screen must not treat a refused view as an expired session and send them back to the sign-in.
  The guard is the audit route's guard, in the audit route's order.
- **The write-back that cannot be read is reported as `PENDING`, not as an error.** The supervisor
  must be able to see the batch's progress even when the outside system is down. A progress view
  that fails to load is a progress view nobody looks at.
- **The batch list comes from the outside system on every request.** The outside system owns the
  batch's status. A progress view that could go stale would tell the supervisor a batch is being
  weighed when it finished an hour ago.
- **A batch the station holds no session for is still listed**, as "0 of N" with no operator. A row
  the supervisor cannot see is worse than a row that says nothing has been weighed yet. N is the
  recipe's size from the outside system in that case.
- **The report's list comes from the records; the audit trail corroborates.** The record is the
  self-contained snapshot (bolt 023): batch, chemical, operator, supervisor, reason and time are all
  on it. The `OVERRIDE` event is the immutable record of the action (bolt 004). An authorisation the
  trail does not know about is **an exception in its own right**, and the report counts it as
  `unauditedOverrideCount` rather than hiding it.
- **The two report categories overlap, and the report says so.** A plain confirmation writes a
  record **only** when the weight is `ACCEPTABLE`; an out-of-tolerance weighing is refused at the
  confirmation gate and can only become a record through an override. So every tolerance failure is
  also an override. The report gives both counts — "7 tolerance failures, of which 5 were
  overridden" — rather than pretending there are 12 problems where there are 7.
- **The range is half-open: `[first moment of the first local day, first moment of the day after
  the last local day)`.** The end is exclusive at the day's start, which is what makes the last day
  whole without a special case for it. Both ends are inclusive as **named days**.
- **The zone is computed by the platform, not by hand.** `Intl.DateTimeFormat` with the named zone
  is the only way to be right across a daylight-saving change without keeping a table of offsets.
  The offset is read twice, because the offset at the guessed instant may not be the offset that
  applies at the answer — that is the hour a daylight-saving change happens.
- **The dates are never compared as strings.** The only place a calendar day becomes an instant is
  `startOfLocalDay`, and the only comparison is on epoch milliseconds.
- **The station's zone is a setting, not the server's zone.** A report that moves when the
  server's clock moves is a report nobody can trust. `STATION_TIME_ZONE` defaults to `Asia/Dhaka`.
- **The report orders its own list.** The order is put in `buildReport`, not left to the order the
  records arrived in, so the report is a pure function of the facts it is given: two callers giving
  the same records in a different order must get the same report. This was a real defect found by
  the test — the first version relied on the caller pre-sorting.
- **An empty answer is not an error.** No batch in progress is an empty list; a range with nothing
  in it is an empty report with zero counts. Both have the same shape as any other answer, so the
  screen does not have to special-case them.

### Deviations from Plan

- The plan named a separate **`testing/in-memory-weighing-record-range-repository.ts`** for the
  widened record port. It was not needed: the in-memory record repository already stood in for the
  whole port, so `findWithinRange` was added to it and there is no second store to keep in step.
- The plan's wording for the `WEIGHED` case — that the progress view "does not re-read the
  summary's arithmetic" but counts the summary's components — turned out to describe something the
  code does not need. The progress view counts **records** for every batch, open or finished, and
  the same `progressOf` does it for both. The `WEIGHED` batch's session is found through its
  records, so the finished batch's "N" is its recipe's size and its "n" is what the store holds.
- The plan said the report's answer carries `{ from, to, toleranceFailureCount, overrideCount,
  exceptions }`. It carries one more field, **`unauditedOverrideCount`**. The audit trail is read to
  corroborate the overrides, and a corroboration that can fail has to be counted, or reading the
  trail would buy nothing.
- The plan's "`audit.query({ type: "OVERRIDE", from, to, limit })`" needed a limit. It is 500,
  which is the audit service's own maximum.

### Dependencies Added

- None. The audit service (bolt 004), the write-back service (bolt 012), the OrgaTEX adapter (bolt
  017), the weighing records (bolt 023) and the session store (bolt 024) all existed; this bolt
  calls them and wires them together. No package is installed.

### Developer Notes

- **The "n of N" rule is one rule in one place.** `progressOf` in bolt 026's `completion-summary.ts`
  counts a component as weighed when the **store holds a record for it**, which is the same rule the
  summary uses, and a record with an override counts as weighed — exactly as `isFinishedComponent`
  counts `OVERRIDDEN` as finished. The progress view does not restate it.
- **A record of a component the session does not have is not counted.** The store would be broken,
  and counting it would make the "n" disagree with the recipe's "N".
- **The report reads the range out of the records, not out of the session.** A record's
  `confirmedAt` is the moment the weighing was confirmed, and that is the moment the report is
  about. The range is half-open, so a record confirmed at exactly the first moment of the day
  after the last day is **not** in the range.
- **A weighing at 23:50 in the station's time belongs to that day.** The tests say so at the exact
  boundary (`2026-12-01T18:00:00.000Z` is the local midnight in Dhaka, and it belongs to the 2nd,
  not the 1st), because a boundary that is off by one millisecond of offset is a boundary that is
  wrong.
- **The route answers 400 `VALIDATION_ERROR` for a missing or repeated query parameter and 400
  `SUPERVISOR_DATE_RANGE_INVALID` for a date that is not a calendar day.** The two are different
  faults: one is a malformed request, the other is a well-formed request that asks for a range that
  cannot be answered.
