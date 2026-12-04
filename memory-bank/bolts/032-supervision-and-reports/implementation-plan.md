---
stage: plan
bolt: 032-supervision-and-reports
created: 2026-12-04T18:10:00Z
---

## Implementation Plan: supervision-and-reports (bolt 032: the supervisor's two views)

### Objective

This bolt builds the **two read-only APIs** a supervisor uses to follow the dyehouse from away from
the station:

1. **The progress view** (FR-45) — the batches that are being weighed and the batches that have
   been weighed, each with its "n of N" progress and its write-back status.
2. **The period report** (FR-46) — the tolerance failures and the overrides of a chosen date
   range, each with its batch, chemical, operator, supervisor and reason.

**This bolt is APIs only.** The supervisor *screens* are bolt 033's work. Nothing here renders
anything, and nothing here is written for a screen's convenience.

Three rules shape everything below.

- **The two views are supervisor-only.** FR-42 says it: "Only SUPERVISOR users can view supervisor
  screens". The guard already exists — bolt 004's `requireRole("SUPERVISOR")` — and the audit
  route is already written that way. This bolt follows the audit route's pattern exactly.
- **Both views are read-only.** There is no route here that writes anything, weighs anything, or
  changes a batch. The report reads; the progress view reads.
- **Nothing is re-derived.** The "n of N" is bolt 026's own logic, reused. The date range is
  resolved in the station's own local time, through an injected clock, never by comparing date
  strings.

### The Two Stories in One Line Each

- **001-supervisor-progress-view** — the supervisor opens the view and sees the batches in progress
  and the batches done, each with "n of N" and the write-back's state. An operator is refused.
- **002-period-exception-report** — the supervisor asks for a date range and gets the tolerance
  failures and overrides of that range, each with who did what and why. A range with none gives an
  empty report.

### What Already Exists, and What Is Reused

Everything below was **read**, not guessed. The files are named so the reading can be checked.

| What | Where it comes from | What is reused |
|---|---|---|
| The role guard | `src/api/src/auth/auth-middleware.ts` — `requireSession`, `requireRole` | Used verbatim. `requireRole("SUPERVISOR")` after `requireSession`, exactly as `src/api/src/audit/audit-routes.ts` does. |
| The supervisor-only route pattern | `src/api/src/audit/audit-routes.ts` | Copied in shape: a `Router`, a `GET /` with query parameters, the guard, a JSON answer. |
| The completion summary | `src/api/src/weighing-session/completion-summary.ts` | `statusOf`, and the **widening** described below. |
| The session aggregate | `src/api/src/weighing-session/weighing-session.ts` | `isFinishedComponent`, `SessionComponent.state`. |
| The weighing records | `src/api/src/weighing-session/weighing-record.ts` | `WeighingRecord.result`, `WeighingRecord.override`. |
| The record store | `src/api/src/weighing-session/weighing-record-repository.ts` | `findByBatchId`. A **new** `findWithinRange` is added beside it. |
| The session store | `src/api/src/weighing-session/session-repository.ts` | `findOpenByBatchId`, `findById`. |
| The write-back | `src/api/src/writeback/writeback-service.ts` | `getWritebackState(batchId)` — the same call bolt 026's completion makes. |
| The outside system's batches | `src/api/src/orgatex/orgatex-port.ts`, `orgatex-types.ts` | `getAllBatches()`, `OrgatexBatchStatus`. |
| The audit trail | `src/api/src/audit/audit-service.ts` | `query({ type: "OVERRIDE", from, to, limit })`. |
| The station's clock | every service takes an injected clock | The same injection, here. |

### The Two Design Points, Decided

#### 1. "n of N" — bolt 026's logic, widened additively

The instruction is to **reuse** bolt 026's summary logic rather than re-derive it. Reading
`completion-summary.ts` shows exactly what is and is not available:

- `buildSummary(session, records, facts)` is the whole read model. It **refuses** a session that is
  not `COMPLETED` (409 `SESSION_NOT_COMPLETED`), and it refuses a component that has no record.
  **It therefore cannot build a progress view of a batch that is still being weighed** — which is
  half of what FR-45 asks for.
- `statusOf(record)` **is** exposed, and it is the rule that decides whether a component is
  `WEIGHED` or `OVERRIDDEN`. That is the piece the progress view needs, and it is reused as it is.

**So the widening is needed, and it is additive.** `completion-summary.ts` gains **one** new exported
function beside the existing ones — nothing is renamed, nothing is repurposed, no existing
signature changes:

- **`progressOf(session, records)`** — the "n of N" of a session that may still be open. It returns
  the number of components that are **finished** (weighed on their weight or accepted on a
  supervisor's judgement) and the total the recipe asks for. It is a **pure function** like
  `buildSummary`, it holds nothing and writes nothing, and it **reuses `statusOf`** rather than
  restating the rule.

The counting rule is derived from the **records**, not from the session's component states, and
that is deliberate: a component the session calls `WEIGHED` whose record is missing is a broken
store, and the progress view must not claim a component is done when the store says otherwise.
The rule is therefore "a component is finished when the store holds a record for it", and the
count of the records **is** the "n". A record with an override counts as finished, exactly as
`isFinishedComponent` counts `OVERRIDDEN` as finished — the two rules agree, and the summary's
own `statusOf` is what says so.

The **total N** is the recipe the session was opened with: `session.components.length`. The recipe
is a snapshot taken when the session started (ADR-3 of bolt 024), so N does not change while the
batch is being weighed, and a recipe edited afterwards does not move the bar.

**For a `WEIGHED` batch** — a finished one — the "n of N" is the summary's own numbers: `n` is the
number of components the summary carries and `N` is the same number, because a finished batch has
weighed everything. The progress view **does not re-read the summary's arithmetic**; it counts the
summary's components with the same helper. That keeps one rule in one place.

#### 2. The date range — inclusive, in station local time

The story's edge case is "Range spanning midnight boundaries → Inclusive dates in station local
time". The rule has three parts, and each part is a decision:

- **Inclusive on both ends.** A range from `2026-12-01` to `2026-12-03` covers the whole of the
  third of December. So the range is `[start of the first local day, start of the day after the
  last local day]`. The end is **exclusive** at that boundary, which makes the last day whole.
- **In the station's local time.** The dates the supervisor names are *station* dates: "the
  weighings of Tuesday". A weighing at `2026-12-01T23:50:00Z` is on the 2nd of December in
  `Asia/Dhaka` (UTC+6) and on the 1st in UTC. The range must be built in the station's zone, or
  the report would put weighings on the wrong day.
- **Never as UTC strings.** The comparison is done on **instants** (`Date` objects, compared by
  their epoch milliseconds), and the **only** place a local calendar day is turned into an instant
  is one small, tested function that knows the station's time zone.

**Where the station's time zone comes from.** There is no time zone setting in the station
configuration (`src/api/src/configuration/`) and none in `src/api/src/config/config.ts` today.
The config module reads the process environment, so the zone is added there — **additively**, as a
new `stationTimeZone` field with a default, so the existing `loadConfig` behaviour and every
existing config test keep passing unchanged. The default is `Asia/Dhaka`: the station is in
Bangladesh, and the machine's own zone is not used, because a report that moves when the server's
clock does is a report nobody can trust.

**The offset is computed by the platform, not by hand.** The conversion uses `Intl.DateTimeFormat`
with the named zone, which is the only way to be right across a daylight-saving change without
keeping a table of offsets. The rule is:

- The **start** of a local day is the first instant whose local date is that day.
- The **end** is the start of the next local day.
- Both are found by asking the platform what the local date is at a candidate instant, and by
  searching for the boundary — a small, pure, heavily tested helper.

The alternative — asking the operator for a time zone, or assuming the server's zone — was
rejected: the first makes the supervisor do the station's arithmetic, and the second makes the
report's answer depend on where the server happens to run.

### The Report: What Is In It

FR-46 says: "tolerance failures and overrides: **count and list** with batch, chemical, operator,
supervisor and reason."

The report is built **from the records and the audit events**, as the story's technical note says.
The two categories are:

- **A tolerance failure** — a weighing whose weight fell outside the tolerance band. On a record
  this is the record's `result`: `UNDER` or `OVER`. `ACCEPTABLE` is not a failure.
- **An override** — a weighing that was accepted on a supervisor's judgement. On a record this is
  the record's `override`.

**The two overlap, and that is a fact about the station, not a flaw in the report.** A plain
confirmation writes a record **only** when the weight is `ACCEPTABLE`; an out-of-tolerance weighing
is refused at the confirmation gate and can only become a record through an override (read in
`weighing-session-service.ts`: `writeRecord` is reached only when `verdict.canConfirm`, and the
override path is the only other writer). So in practice **every tolerance failure is also an
override**, and an override is always a tolerance failure.

The report therefore says so plainly, rather than pretending there are two independent lists:
the **failures** are the records whose `result` is not `ACCEPTABLE`, and the **overrides** are the
subset of those that carry an authorisation. The report's counts state both, so a supervisor sees
"7 tolerance failures, of which 5 were overridden by a supervisor" rather than being told there
were 12 problems where there were 7.

**Why the audit trail is read as well.** The records carry the whole exception: batch, chemical,
operator, supervisor, reason and time. The audit trail's `OVERRIDE` event carries the same fact
from the other side — who authorised it, when, and in what context — and it is the **immutable**
record of the action. The report reads **both**, and **the records are the source of the list**:
the record is the self-contained snapshot (bolt 023), so it has everything the report needs. The
audit events are read to **corroborate** — an override that the audit trail does not know about is
reported as an exception in its own right, because an authorisation that left no audit event is a
gap in the trail.

That last point is the reason the report reads the audit trail at all, and it is worth being
precise about, because the alternative — building the report purely from the audit trail — would
lose the chemical and the reason, and building it purely from the records would lose the
immutable trail's own word on the matter.

### The Report's Answer

The answer carries the range it answered for, the counts, and the list. Each entry carries the
batch, the chemical, the operator, the supervisor, the reason and the moment.

A range with **nothing** in it is **not an error**. The story says so: "Given a range with none,
when the report is requested, then an empty report is returned." The answer is an empty list with
zero counts — the same shape as any other report, so the screen does not have to special-case it.

### The Progress View's Answer

The answer carries the batches that are `WEIGHING` and the batches that are `WEIGHED`, each with:

- the batch's own description (order number, machine, shade) from the outside system,
- its "n of N" progress,
- its write-back status (`CONFIRMED` or `PENDING`, with the reason when it is pending),
- the operator who is weighing it, and the moment it was started.

The batch list comes from the **outside system's** own list (`getAllBatches`), because the outside
system owns the batch's status. The station's own contribution is the progress and the write-back
state.

A station with **no batches in progress** answers with an **empty list**, not an error — the
story's edge case says so.

### The API Surface

Two routes, both under `/supervisor`, both supervisor-only, both read-only:

1 - **`GET /supervisor/progress`** — the progress view. No parameters.
   Answer: `{ batches: SupervisorProgressBatch[] }`.

2 - **`GET /supervisor/report?from=&to=`** — the period report. The two dates are **required**,
   and they are **inclusive local dates**.
   Answer: `{ from, to, toleranceFailureCount, overrideCount, exceptions: SupervisorException[] }`.

The route file lives in a **new module** of its own, `src/api/src/supervision/`, because unit 010
is its own unit and its two views are its own subject. It does not go into `weighing-session/`,
which is unit 009's.

### Deliverables

**`src/api/src/supervision/supervisor-progress.ts`** (new) — the progress read model. The types
of the answer and the pure function that builds it.

**`src/api/src/supervision/supervisor-report.ts`** (new) — the period report read model. The types
of the answer, the exception entry, and the pure function that builds the report from records and
audit events.

**`src/api/src/supervision/supervisor-date-range.ts`** (new) — the local-date range. The function
that turns two station-local dates into the two instants the range covers, and the refusals for a
range that cannot be answered.

**`src/api/src/supervision/supervisor-service.ts`** (new) — the orchestration: reads the outside
system's batches, the sessions, the records and the write-back states, and hands them to the two
pure read models.

**`src/api/src/supervision/supervisor-routes.ts`** (new) — the two routes, with the guard.

**`src/api/src/supervision/testing/in-memory-weighing-record-range-repository.ts`** (new) — the
in-memory stand-in for the widened record port.

**`src/api/src/weighing-session/completion-summary.ts`** (modified) — **widened additively**:
`progressOf` is added beside `buildSummary` and `statusOf`. Nothing is changed.

**`src/api/src/weighing-session/weighing-record-repository.ts`** (modified) — **widened
additively**: `findWithinRange(from, to)` is added beside the existing reads.

**`src/api/src/weighing-session/prisma-weighing-record-repository.ts`** (modified) — implements
`findWithinRange`.

**`src/api/src/weighing-session/testing/in-memory-weighing-record-repository.ts`** (modified) —
implements `findWithinRange`.

**`src/api/src/config/config.ts`** (modified) — **widened additively**: `stationTimeZone` is added
to `AppConfig`, with a default and an environment override.

**`src/api/src/app.ts`** (modified) — the supervisor router is mounted under `/supervisor`.

**`src/api/src/main.ts`** (modified) — the supervisor service is created and wired.

### Files That Are Not Touched

- **`src/api/src/auth/**`** — the guard exists and is used as it is.
- **`src/api/src/audit/**`** — the audit service is called, not changed.
- **`src/api/src/weighing-session/weighing-record.ts`**, **`weighing-session.ts`** — the record's
  shape and the session's rules are used as they are.
- **`src/shared/**`** — no shared type is needed. The report carries no weights; the progress view
  carries counts and states.
- **`src/web/**`** — the supervisor screens are bolt 033's.
- **`memory-bank/**/unit-brief.md`** and **`requirements.md`** — shared with the other bolts.
- **The Prisma schema** — nothing is stored that is not already stored. The report reads the
  records that exist and the audit events that exist.

### Dependencies

- **003-operator-and-audit** and **004-operator-and-audit** — the role guard and the audit trail.
  Required by the bolt's frontmatter and satisfied.
- **024-weighing-session** — the supervisor override, and the record's `override` field.
  Required and satisfied.
- **026-weighing-session** — the completion summary and its "n of N" logic. Required and satisfied.
- **017-batch-and-recipe** — the batch queue and the OrgaTEX adapter's batch list.
- **No new unit, no new package.** Nothing is installed by this bolt.

### Acceptance Criteria

Story 001 — supervisor progress view:

- [ ] A `SUPERVISOR` session lists the `WEIGHING` and `WEIGHED` batches, each with "n of N" and
      its write-back status
- [ ] An `OPERATOR` session is **refused** (403 `FORBIDDEN`), exactly as the audit route refuses one
- [ ] No batch in progress answers with an empty list, not an error
- [ ] The "n of N" is bolt 026's own logic, reused and not re-derived

Story 002 — period exception report:

- [ ] A range containing one override lists **exactly** that override, with batch, chemical,
      operator, supervisor and reason
- [ ] A range with nothing in it answers with an **empty report**
- [ ] The range is **inclusive on both ends** and is resolved in the **station's local time**, so a
      weighing at `23:50` local belongs to that day
- [ ] An `OPERATOR` session is refused

Whole bolt:

- [ ] Type check, lint and format check clean
- [ ] The whole repository's test suite passes
- [ ] The three stage artifacts exist and describe what was built
- [ ] No UI is built — the supervisor screens are bolt 033's

### Technical Approach

- **Test-first**, per the coding standard: the read models and the date range get their tests
  before their code; the service and the routes follow.
- **The read models are pure functions.** They are given what they need and they derive everything
  they show. They hold nothing and write nothing, exactly as bolt 026's `buildSummary` does.
- **No `Date.now()` and no `sleep`.** The clock is injected, and the local-date conversion is a
  pure function of the zone and the two dates.
- **The zone is a parameter, never a global.** The conversion takes the zone as an argument, so a
  test can state the zone it means and no test depends on the machine's own clock.
- **Quantities keep their unit suffix** where they appear. The report carries no weights; the
  progress view carries counts.
- **The guard is the audit route's guard.** `requireSession(auth)` then `requireRole("SUPERVISOR")`.

### Commands That Need Approval

1 - **Vitest unit and API tests**: covered by approving this plan, because the plan states it. The
plan says the tests will run, and the user has pre-authorised the stages to run through.

2 - **Type check, lint and format check.**

### Risks and Open Points

- **The station's time zone has to be configured.** There is no setting for it today, so this bolt
  adds one to the environment configuration with a default of `Asia/Dhaka`. A station in another
  country sets `STATION_TIME_ZONE` and the report follows. **The default is a decision, and it is
  recorded here**: a report that silently used the server's zone would move when the server's
  clock moved.
- **The report's two categories overlap.** This is a fact about the station — every out-of-tolerance
  weighing that became a record did so through an override — and the report says so with two
  counts rather than pretending they are independent lists. It is described in detail above.
- **The progress view reads the outside system on every request.** That is the queue service's own
  behaviour, and it is the right one: a list that cannot go stale is worth more than a cheap
  cached one.
- **The "n of N" for a `WEIGHING` batch needs the session.** A batch the outside system calls
  `WEIGHING` but for which the station holds no session has no progress to show. The view says
  "0 of N" for it rather than leaving the row out — a row the supervisor cannot see is worse than a
  row that says nothing has been weighed yet.

### Out of Scope

- **The supervisor screens** — bolt 033. This bolt is the API they will call.
- **Live push updates** — the story's own out-of-scope list.
- **Export to file** — the story's own out-of-scope list.
- **The audit screen and the reprint screen** — not this unit's subject.
