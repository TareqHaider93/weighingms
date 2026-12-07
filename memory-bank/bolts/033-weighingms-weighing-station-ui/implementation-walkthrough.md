---
stage: implement
bolt: 033-weighingms-weighing-station-ui
created: 2026-12-04T19:30:00Z
---

## Implementation Walkthrough: bolt 033 — the supervisor screens

### Summary

Bolt 032 built the two supervisor **APIs**. This bolt builds the two supervisor **screens** that
read them, in the station's own visual language.

- **`SupervisorScreen`** — one screen, two views. The **progress** view lists the batches the
  station is weighing, each with its "n of N", its operator, its state and its write-back's state
  and reason. The **report** view asks for two local dates and lists the tolerance failures and the
  overrides of that period, each with its batch, chemical, operator, supervisor, reason and result.
- The story is `013-supervisor-screens` (unit `011-weighingms-weighing-station-ui`, Should).

**Every figure on the screen is the server's.** The "n of N", the three counts, the exceptions and
their order are shown exactly as the API sent them. The screen computes nothing about the business,
re-derives nothing the API already decided, and sends the date range **verbatim**.

**The screen is read-only.** There is no key on it that writes anything, and nothing on it changes
a batch, a record or a session.

### The assumption this bolt makes, stated rather than buried

**The report's exceptions carry whole milligrams and no unit, and the API sends no `kind`.**
`SupervisorException` has `actualMg`, `toleranceMinMg` and `toleranceMaxMg` — three integers in
milligrams — and **nothing that says what the chemical is**. The completion screen does not have
this problem, because its component carries `kind`; the report's exception does not, so the screen
**cannot** format the weight in the unit the container's label uses.

**This bolt does not invent a `kind` field.** The API type was **not** widened with a field the
server does not send, because a `kind` the screen made up would be a unit the API never
authorised. Instead:

- The weight is shown in **kilograms** — the station-wide unit (D-1) — as `1.252`.
- The **unit is named in the column's own header**: `Actual (kg)` and `Tolerance (kg)`.
- The assumption is written down in three places in the code: the API type, `supervisor-format.ts`,
  and the panel's own doc comment.

If a later bolt adds the chemical's kind to the report, the formatting can be widened additively
then, beside this one — the way every other widening in this repository was done.

### Structure Overview

```
src/web/src/api/supervision.ts                       the two calls and the types they answer with
src/web/src/features/supervisor/supervision-role.ts   the role rule (pure)
src/web/src/features/supervisor/supervisor-format.ts  the formatting (pure)
src/web/src/features/supervisor/use-supervisor-progress.ts  the progress flow
src/web/src/features/supervisor/use-supervisor-report.ts    the report flow
src/web/src/features/supervisor/SupervisorProgressTable.tsx the progress table
src/web/src/features/supervisor/SupervisorReportPanel.tsx   the date range + the exceptions
src/web/src/features/supervisor/SupervisorScreen.tsx        the screen: the two views and the guard
src/web/src/styles/app.css                            the new blocks, added beside the old ones
src/web/src/text/locales/en.ts                        the new words
src/web/src/main.tsx                                  the route table gains one entry
```

**The logic is in a hook and the rendering is in a component**, exactly as the batch-queue and
completion features do it. The two rules are pure functions and are unit-tested without a DOM.

**One screen, two views.** The story says "a progress view and a period report", and the unit brief
lists both under one `supervisor` feature folder. A supervisor at the station is one person with
one screen, so the two views are reached by a key rather than by two routes. `SupervisorScreen`
holds the view name and swaps between the two panels.

### Completed Work

- [x] `src/web/src/api/supervision.ts` (**new**) — `SupervisorProgressBatch`, `SupervisorProgress`,
      `SupervisorException`, `SupervisorReport`, the closed vocabularies
      (`ProgressBatchStatus`, `ProgressWritebackState`, `ExceptionResult`), `readSupervisorProgress`
      and `readSupervisorReport`. The types mirror `src/api/src/supervision/` **exactly** — same
      field names, same types, no `kind`.
- [x] `src/web/src/features/supervisor/supervision-role.ts` (**new**) — `isSupervisor` and
      `maySeeSupervisorScreens`.
- [x] `src/web/src/features/supervisor/supervisor-format.ts` (**new**) — `kilogramsText`,
      `toleranceRangeText`, `dateText`, `dateTimeText`, `localDayText`, `defaultRangeText`,
      `isCalendarDayShape`, `isInvertedRange`.
- [x] `src/web/src/features/supervisor/use-supervisor-progress.ts` (**new**) — the progress flow:
      `SupervisorProgressError`, `SupervisorProgressState`, `useSupervisorProgress`.
- [x] `src/web/src/features/supervisor/use-supervisor-report.ts` (**new**) — the report flow:
      `SupervisorReportError`, `SupervisorReportState`, `useSupervisorReport`.
- [x] `src/web/src/features/supervisor/SupervisorProgressTable.tsx` (**new**) — the progress table.
- [x] `src/web/src/features/supervisor/SupervisorReportPanel.tsx` (**new**) — the date-range form
      and the exceptions table.
- [x] `src/web/src/features/supervisor/SupervisorScreen.tsx` (**new**) — the guard and the two views.
- [x] `src/web/src/text/locales/en.ts` (**modified**) — a new `supervisor` group: `title`,
      `progressTitle`, `reportTitle`, `viewProgress`, `viewReport`, `loading`, `emptyProgress`,
      `emptyReport`, `refresh`, `fromLabel`, `toLabel`, `showReport`, `progressCount`, `failures`,
      `overrides`, `unaudited`, `notPermitted`, the two table captions, `columns.*`, `writebackState.*`,
      `batchStatus.*`, `result.*`, and `errors.*`.
- [x] `src/web/src/styles/app.css` (**modified**) — a new `/* ── Supervisor screen ── */` section.
      **New class names only**; no existing selector was changed.
- [x] `src/web/src/main.tsx` (**modified**) — the route table gains `supervisor: <SupervisorScreen />`.
- [x] `src/web/src/text/no-literals.test.ts` (**modified**) — the technical strings are added to
      `ALLOWED_STRINGS`. **The rule itself was not weakened.**

### Key Decisions

- **The server is the authority on who may see these screens.** `requireSession(auth)` then
  `requireRole("SUPERVISOR")` answers **403 `FORBIDDEN`** to an operator's session. The UI never
  decides that an operator may see something; it only decides that an operator is not *offered* it.
- **There is no second auth mechanism.** The screen's only role check reads `operator.role` from
  the session that **already exists** — it came from `GET /auth/me` through `readCurrentOperator` and
  is already on `SignedInOperator`. There is no new sign-in, no new token, no new role store, and no
  parallel check. The rule is a pure function in `supervision-role.ts` and it is the **only** role
  check in the UI.
- **An operator's session causes no call at all — not even a call that is started.** The check
  happens *before* either hook is given a client, and the hooks take `isEnabled`. The progress
  hook's effect **returns before the read is written out**, and the report hook's `requestReport`
  **returns before it touches the client**. So no request is ever made, rather than one being made
  and ignored. This is asserted with `expect(client.calls).toEqual([])`, not with "no call
  resolved".
- **A 403 is a refusal, and it never signs anybody out.** The API's own comment says the person is
  signed in at the station and must not be confused with being signed out. So the 403 path shows a
  refusal notice and **never touches the session store**. A 401 is a different fault — the session
  is gone — and the app's own guard (`StationApp`) already owns it. The screen does not duplicate it.
- **The range is the server's rule, and it is sent verbatim.** `supervisor-date-range.ts` was read
  **before** the form was written. The server resolves the range in the station's local time, so a
  screen that widened, narrowed or re-interpreted it would be answering a different question. The
  two dates are sent exactly as the supervisor wrote them.
- **The screen refuses only what the screen can see is impossible.** An empty field, a date that is
  not written as a calendar day, or a range that ends before it starts is refused **before** the
  request is made — and it is refused in the **screen's own words**, because the server was never
  asked. The server refuses the same range with **400 `SUPERVISOR_DATE_RANGE_INVALID`** and a
  `details.reason`; that refusal is shown with **the server's own reason**, because the screen does
  not re-derive what the server decided.
- **"Impossible" and "nothing happened" are different answers, in different words, in different
  shapes.** A range that cannot be answered is a **failure**: an error with `role="alert"` and the
  red `supervisor-range-error` border, **and no report at all**. A range that is perfectly good and
  holds no exceptions is a **report**: the counts, and a `notice` with the `supervisor-empty` shape.
  The empty state is never reached by way of a failure, and the empty state is never dressed as a
  refusal.
- **A failed read leaves no report behind.** The report hook clears the report in the catch, and
  the panel refuses to render a report when there is an error. A report left on the screen after a
  refusal would be read as the answer to the range that was just asked for, and it was not.
- **The report is not asked for until a range is given.** A report for a range nobody has named is
  not a question, and sending one would put a question on the screen that nobody asked.
- **The form opens on today's date, twice.** One day is a perfectly good question, and a form that
  opened empty would ask for nothing at all. The instant is injected as a `now?: Date` prop so a
  test can state the day it means.
- **The progress is read once on open and again on refresh — and it is not polled.** The API's
  progress route reads through the outside system on every call and holds nothing, so the list
  cannot go stale on the server side; and a terminal left on all shift should not carry a second
  always-on timer.
- **A failed progress read clears the rows.** A stale list is worse than an empty one.
- **Every visible word is in the text table.** `no-literals.test.ts` proves it. The technical
  strings — the API's paths, its vocabulary, its failure codes, the CSS classes — are in
  `ALLOWED_STRINGS`, as every other bolt did.

### Deviations from Plan

- **The plan's text-key list was not followed literally.** The plan listed `supervisor.writeback`,
  `supervisor.status`, `supervisor.components`, `supervisor.reason`, `supervisor.supervisorLabel`,
  `supervisor.operatorLabel` and `supervisor.rangeInvalid` as separate top-level keys. In the
  implementation these became **`columns.*`** (because they are column headers, and the header is
  what carries the unit) and **`errors.rangeInvalid`** (because a refusal of the range is a
  *failure*, and the failures are grouped). The plan's key list was a proposal of names, not a
  contract; the grouping is clearer and the words are the same.
- **`supervisor.rangeInvalid` is worded differently from the plan's.** The plan said "The range must
  not end before it starts." The implementation says "The date range cannot be answered. Both dates
  must be calendar days, and the range must not end before it starts." The screen refuses **two**
  things locally — a shape that is not a calendar day, and an inverted range — so the word has to
  cover both, and it has to say the range **cannot be answered** so it cannot be read as "there was
  nothing in it".
- **The plan's `use-supervisor-progress.ts` was described as reading "once on open and again on
  refresh"**. It does, and the implementation also **guards the effect against a screen that has
  gone** (an `isRunning` flag), which the plan did not mention. The guard is there because the
  effect's own body must not set the screen's state synchronously, and an answer that lands after
  the screen has gone must not set state on a screen that is no longer there.
- **The plan named `SupervisorProgressTable`'s props as including `isWorking`.** The prop was
  **removed** as unused: the table renders the API's rows and nothing else, and the refresh key
  that owns the running flag lives on the screen.
- **`App.tsx` was not changed, and neither was the screen switcher.** The plan had proposed that
  the supervisor screen ask for the queue with `useScreenSwitcher().onScreenChange(QUEUE_SCREEN)`.
  That was **not** built: the story does not ask for it, the existing screens do not all offer it,
  and a supervisor who is on the progress view has no reason to be sent to the queue. The screen is
  a route entry like the others, and the app's own screen switcher is untouched.
- **The report's panel takes the `report`, `error` and `reason` as props** rather than calling the
  hook itself. The panel is then a pure function of what it is given, which is what made the
  "a failure never shows a report" rule testable at the panel level.

### Dependencies Added

- None. The supervisor APIs (bolt 032), the session and its role (bolt 028's `auth` module), the
  API client, the text table and the no-literals rule all existed. **No package was installed and
  no dependency was widened.**

### Developer Notes

- **The report's flow is the risky one, and its shape is deliberate.** The hook holds
  `report`, `error`, `reason` and `range` as separate pieces of state, and the screen's rule is
  that a report and an error are never both on the screen. The panel enforces it a second time
  (`report === null || error !== null ? null : (...)`) so that the rule holds even if the hook's
  state is ever wrong.
- **`isInvalidRange` recognises the code, and falls back to the code's sibling.** The API answers an
  impossible range with `SUPERVISOR_DATE_RANGE_INVALID`; a missing or empty parameter is
  `VALIDATION_ERROR`. Both are "the range was refused", and both are the screen's `invalidRange`
  case. The **code** is the authority; the status is only a fallback for a caller that saw the
  status without the body.
- **The screen branches on `ApiError.code` and `ApiError.status`, never on the message.** The
  message is a sentence for a person; the code is the machine's word for the same fault.
- **`refusalReason` reads `details.reason`, not the message.** The server puts the *reason* in the
  details and the *sentence* in the message, and the reason is the one worth showing beside a
  refusal of a range.
- **The `now` prop is a default, not a rule.** It decides what the form opens on. It does not
  decide what is sent: the range that is asked for is what is written in the fields.
- **`supervisor-format.ts` is pure and has no React in it.** That is what makes "the weight in
  kilograms" and "a same-day range is not an inverted range" testable without a DOM, and it keeps
  the arithmetic in one place.
- **The new CSS is a new section with new class names.** The existing `.tag`, `.summary`,
  `.queue-table`, `.notice` and `.error` shapes are reused where they fit and were not touched.
  `.supervisor-range-error` has a red left border and `.supervisor-unaudited` an amber one, so the
  two notices are told apart by shape as well as by colour.
