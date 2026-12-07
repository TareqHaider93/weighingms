---
stage: plan
bolt: 033-weighingms-weighing-station-ui
created: 2026-12-04T00:00:00Z
---

## Implementation Plan: bolt 033 — the supervisor screens

### Objective

Bolt 032 built the two supervisor **APIs**. This bolt builds the two supervisor **screens** that
read them, in the station's own visual language.

The story is `013-supervisor-screens` (unit `011-weighingms-weighing-station-ui`, Should priority).

### The acceptance criteria, mapped

| # | Acceptance criterion | What is built |
|---|---|---|
| AC1 | **Given** a SUPERVISOR session, **When** the progress view opens, **Then** batches show n of N and write-back status | The progress table renders one row per batch with `weighed` of `total` (read from the API, never re-derived) and the write-back's state (`CONFIRMED` / `PENDING`) with its failure reason. |
| AC2 | **Given** a date range, **When** the report is requested, **Then** overrides and failures are listed with reasons | The report view takes a `from` and a `to` local date, sends them to `GET /supervisor/report`, and lists every exception with the batch, the chemical, the operator, the supervisor, the reason and the result (`UNDER` / `OVER`). The counts the API sent are shown as they came. |
| AC3 | **Given** an OPERATOR session, **When** the screens are requested, **Then** they are not offered | The screen reads the role from the **existing session** (`useSession().operator.role`). An operator is not offered the screens: the screen renders a refusal notice and makes **no** API call. The server's `requireRole("SUPERVISOR")` is still the authority — a 403 is handled as a refusal, not as an error. |

The story's edge case — "No data in the range → Empty state" — is covered: both views show an
empty-state notice rather than an empty table.

### What already exists, and what is reused (read, not guessed)

| What | Where | What is reused |
|---|---|---|
| The route table and the screen switcher | `src/web/src/App.tsx` — `initialScreen`, `onScreenChange`, `useScreenSwitcher`, `useStationClient` | **Extended additively.** The app already publishes the API client through a context and lets a screen ask for another by name. Nothing here replaces any of it. |
| The session and the role | `src/web/src/session/session-context.tsx`, `src/web/src/api/auth.ts` — `SignedInOperator.role` | **Reused as is.** `SignedInOperator` already carries `role: "OPERATOR" \| "SUPERVISOR"`, and the session context already publishes the operator. No parallel auth mechanism is invented. |
| The API client | `src/web/src/api/api-client.ts` | `client.get` / `client.post`, the bearer token, and the typed `ApiError` with `isUnreachable` and `code`. |
| The text table | `src/web/src/text/locales/en.ts` | **Extended.** Every operator-visible string is added there; `TextTable` is derived from it, so a second language is checked against it. |
| The no-literals rule | `src/web/src/text/no-literals.test.ts` | The rule is not weakened. Technical strings (API paths, CSS classes, the API's own vocabulary) are added to `ALLOWED_STRINGS`, as every other bolt did. |
| The touch-target rule | `src/web/src/features/accessibility/touch-target.ts` — `TOUCH_TARGET_PX` = 57 | The keys on the new screens carry `key` / `key-ghost` / `key-primary`, which already carry `min-height: max(var(--touch-target-min), var(--touch-target-px))` in `app.css`. |
| The visual language | `src/web/src/styles/app.css` | The dark panel palette, the monospace figures, the `.tag` / `.summary` / `.queue-table` shapes. New CSS is **added beside** the existing blocks, in the same style. |
| The screen pattern | `src/web/src/features/batch-queue/`, `src/web/src/features/completion/` | The same split: the **logic in a hook** (`use-*.ts`, testable without a DOM) and the **rendering in a component** (`*.tsx`). |

### The API the screens call

Two calls, both `GET`, both read-only:

| Call | Route | Query | Answer |
|---|---|---|---|
| Progress | `GET /supervisor/progress` | none | `{ batches: SupervisorProgressBatch[] }` |
| Report | `GET /supervisor/report` | `from` and `to`, **both required**, inclusive local dates `YYYY-MM-DD` | `SupervisorReport` |

The new module `src/web/src/api/supervision.ts` mirrors `src/api/src/supervision/supervisor-progress.ts`
and `supervisor-report.ts` exactly: the same field names, the same types, the same closed
vocabularies (`WEIGHING` / `WEIGHED`, `CONFIRMED` / `PENDING`, `UNDER` / `OVER`).

### The supervisor-only guard — how it works

The guard is **the server's**, and the UI only refuses to *offer*.

- **The server is the authority.** `requireSession(auth)` then `requireRole("SUPERVISOR")` answers
  **403 `FORBIDDEN`** to an operator's session. The UI never decides that an operator may see
  something; it only decides that an operator is not *offered* it.
- **The UI's own check reads the session that already exists.** `useSession().operator?.role`. The
  role is already there — it comes from `GET /auth/me` through `readCurrentOperator`, and it is
  already in `SignedInOperator`. **No new auth module, no second token, no parallel sign-in.**
- **A 403 is a refusal, not a failure.** The screen shows the "not offered to this role" notice and
  does not retry. It is *not* treated as an expired session, so it does not send the supervisor
  back to sign-in — the API's own comment says the operator is signed in and must not be confused
  with being signed out.
- **A 401 is different.** It means the session is gone, and the app's own guard (`StationApp`)
  already handles that by signing out and showing sign-in. The screen does not duplicate it.

### The components and their files

```
src/web/src/api/supervision.ts                     the API calls and the types they answer with
src/web/src/features/supervisor/supervision-role.ts          the role rule (pure, unit-tested)
src/web/src/features/supervisor/supervisor-format.ts         the formatting (pure, unit-tested)
src/web/src/features/supervisor/use-supervisor-progress.ts   the progress flow's logic
src/web/src/features/supervisor/use-supervisor-report.ts     the report flow's logic
src/web/src/features/supervisor/SupervisorProgressTable.tsx the progress table
src/web/src/features/supervisor/SupervisorReportPanel.tsx   the report's date range + exceptions
src/web/src/features/supervisor/SupervisorScreen.tsx        the screen: the two views and the guard
src/web/src/styles/app.css                            the new blocks, added beside the old ones
```

**One screen, two views.** The story says "a progress view and a period report", and the unit brief
lists "supervisor progress and report views" under one feature folder (`supervisor`). A supervisor
at the station is one person with one screen; the two views are reached by a key, not by two
separate routes. `SupervisorScreen` holds the view name and swaps between the two panels.

### How the shell and the session are extended rather than duplicated

- **`App.tsx` is not changed at all.** The new screen is an ordinary route entry, exactly like the
  queue and the completion screens: `src/web/src/main.tsx` gains `supervisor: <SupervisorScreen />`
  beside the others. The route table already exists; the screen is added to it.
- **The screen switcher is used, not rebuilt.** The supervisor screen asks for the queue with
  `useScreenSwitcher().onScreenChange(QUEUE_SCREEN)` — the same `QUEUE_SCREEN` name the completion
  screen already uses, exported from `CompletionScreen.tsx`. No second navigation mechanism.
- **The API client comes from the app.** `useStationClient()` when the screen is given as an
  element; the `client` prop is optional and wins when given, exactly as the queue and the
  completion screens do it, so the tests can hand in their own client.
- **The session is read, never written.** The supervisor screen does not sign anyone in or out. It
  reads `operator.role` and shows the batch context the header already shows.

### The text-table keys that will be added

Added to `src/web/src/text/locales/en.ts`, under a new `supervisor` group:

```
supervisor.title                    "Supervisor"
supervisor.progressTitle            "Batch progress"
supervisor.reportTitle              "Exception report"
supervisor.viewProgress             "Progress"        the key that shows the progress view
supervisor.viewReport               "Report"          the key that shows the report view
supervisor.loading                  "Reading..."      while a read is in flight
supervisor.emptyProgress            "No batches are in progress."
supervisor.emptyReport              "There are no exceptions in this period."
supervisor.refresh                  "Refresh"
supervisor.fromLabel                "From"
supervisor.toLabel                  "To"
supervisor.showReport               "Show report"     the key that asks for the report
supervisor.progressCount            "{weighed} of {total}"      the "n of N"
supervisor.writeback                "Write-back"
supervisor.status                   "Status"
supervisor.components               "Components"
supervisor.columns.batch/order/machine/shade/progress/writeback
supervisor.writebackState.CONFIRMED / PENDING
supervisor.batchStatus.WEIGHING / WEIGHED
supervisor.result.UNDER / OVER
supervisor.reason                   "Reason"
supervisor.supervisorLabel          "Supervisor"
supervisor.operatorLabel            "Operator"
supervisor.unaudited                "{count} override(s) with no audit event"
supervisor.notPermitted             "These screens are for supervisors."
supervisor.rangeInvalid             "The range must not end before it starts."
supervisor.errors.progressUnavailable / progressFailed
supervisor.errors.reportUnavailable / reportFailed
supervisor.errors.forbidden         "These screens are for supervisors."
```

Every one of them is a key the table holds. `no-literals.test.ts` will prove there is no literal
left in the new code.

### The test approach

**Test-first**, per the coding standard. The logic is pure and is tested without a DOM; the
components are tested with `@testing-library/react`.

| File | What it proves |
|---|---|
| `src/web/src/api/supervision.test.ts` | The two calls hit the right paths; the report carries `from` and `to` as query parameters; an empty `batches` is answered as an empty list. |
| `src/web/src/features/supervisor/supervision-role.test.ts` | An operator is not a supervisor; a supervisor is; a missing operator is not. |
| `src/web/src/features/supervisor/supervisor-format.test.ts` | The "n of N", the weight in milligrams→kilograms, and the date strings. |
| `src/web/src/features/supervisor/use-supervisor-progress.test.tsx` | The progress is read once on open and again on refresh; a failed read clears the rows; an unreachable station is distinguished from a refusal. |
| `src/web/src/features/supervisor/use-supervisor-report.test.tsx` | The report is not asked for until a range is given; the range is sent as the API wants it; a refused range is reported as a failure with the API's own reason. |
| `src/web/src/features/supervisor/SupervisorScreen.test.tsx` | AC1: the batches show "n of N" and the write-back status. AC2: the report lists the overrides and the failures with their reasons. AC3: an operator is refused and **no API call is made**. |
| `src/web/src/features/supervisor/SupervisorProgressTable.test.tsx` | The empty state; the write-back's reason. |
| `src/web/src/features/supervisor/SupervisorReportPanel.test.tsx` | The empty state; the unaudited-override notice; the range validation. |

The full suite is run with `pnpm exec vitest run --reporter=dot` (all four projects), plus
`pnpm -r typecheck` and `eslint .`.

### The risks

1. **The screen could become a second auth mechanism.** *Mitigation:* the only role check is
   `operator?.role` from the session that already exists. There is no new sign-in, no new token, no
   new role store.
2. **A 403 could be mistaken for an expired session.** *Mitigation:* the screen treats `FORBIDDEN`
   as "not offered", and never signs anybody out. The app's own guard owns the 401.
3. **The date range could drift from the API's rule.** *Mitigation:* the UI sends `from` and `to`
   verbatim as the inclusive local dates the API asks for. The UI does **not** widen, narrow or
   re-interpret the range in the station's time zone — that is the server's rule, in
   `supervisor-date-range.ts`. The UI only refuses a range that ends before it starts, which the
   API would refuse anyway, and it says so in its own words.
4. **The screen could re-derive what the API already decided.** *Mitigation:* the counts
   (`toleranceFailureCount`, `overrideCount`, `unauditedOverrideCount`) and the "n of N" are shown
   exactly as the API sent them. The screen computes nothing about the business.
5. **New CSS could break the existing screens.** *Mitigation:* the new rules are new class names
   under a new section, beside the old ones, and never change an existing selector.
6. **The no-literals rule could be weakened.** *Mitigation:* it is not. Only technical strings (the
   two API paths, the CSS classes, the API's own vocabulary) are added to `ALLOWED_STRINGS`, and
   the *words* all go into `en.ts`.

### A design gap, reported rather than papered over

**The report's exceptions carry milligrams and no unit.** `SupervisorException.actualMg`,
`toleranceMinMg` and `toleranceMaxMg` are whole milligrams, and the report does not say whether
the chemical is a dye (grams) or an auxiliary (kilograms) — the report's exception has no `kind`.
The completion screen resolves this because its component carries `kind`. The report's exception
does not, so the screen **cannot** format the weight in the unit the container's label uses.

**This bolt does not invent a `kind` field.** The screen shows the weight in **kilograms** — the
station-wide unit (D-1) — and says so in the column's own name. The report's own text says the
two categories overlap ("7 tolerance failures, of which 5 were overridden") and the UI shows the
counts the API sent. If a later bolt adds a chemical's kind to the report, the formatting can be
widened additively then, beside this one.

### What is explicitly out of scope

- **Export.** The story says so.
- **Any write.** The two routes are read-only; the screen has no key that changes anything.
- **A separate sign-in for supervisors.** The supervisor signs in at the same sign-in screen, with
  the same badge and PIN, and the role comes from the same operator record.
