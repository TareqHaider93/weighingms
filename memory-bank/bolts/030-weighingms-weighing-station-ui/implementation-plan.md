---
stage: plan
bolt: 030-weighingms-weighing-station-ui
created: 2026-12-04T18:05:00Z
---

## Implementation Plan: weighing-station-ui (bolt 030: the completion screen, the ticket and the review)

### Objective

This is the **fourth UI bolt** of the WeighingMS project. Bolt 019 gave `src/web` its frame, bolt 021 gave
it the batch queue, and bolt 028/031 extended it. **This bolt builds the end of the operator's work** — the
completion screen, the ticket, and the read-only review of a finished batch.

Two stories:

**010-completion-screen-and-ticket** (Must) — B-24187 is weighed. The screen shows the summary, the
write-back's state and the ticket. The operator prints the ticket or presses **Next batch** and is back at
the queue.

**011-review-completed-batch** (Must) — a lab/QA analyst opens a `WEIGHED` batch from the queue and reads
what was weighed, **without being able to weigh anything**.

Three rules shape everything below.

- **The screen re-derives nothing.** The summary is a **read model over the stored records** (bolt 026), and
  the API returns it whole: the components, the total, the elapsed time, the operator, and
  `allWithinTolerance`. **The UI does not add the components up, and it does not compute "all within
  tolerance" for itself.** A batch with an override is `false` on the API's side, and the screen shows
  `NO` — it does not work that out by looking at the components.
- **The write-back's state is the API's state.** The API answers `CONFIRMED` with the time, or `PENDING`.
  The screen shows what it was told and offers the retry the API offers.
- **Every visible string comes from the text table.** Bolt 019's `no-literals.test.ts` scans the source and
  fails on any operator-visible literal. Every new word goes into `en.ts` and is referenced by key.

### The Story in One Line

The operator finishes a batch and sees what was weighed, where it went, and the ticket that was printed —
and a QA analyst can open that same view again later, read-only.

### The API Contract, Read From the Route Files

Nothing below is guessed. Every route was read in `src/api/src/weighing-session/`, `src/api/src/tickets/`
and `src/api/src/writeback/`, and the mount points in `src/api/src/app.ts`.

| Method | Path | Request | Answer | Read from |
|---|---|---|---|---|
| POST | `/weighing-session/sessions/:sessionId/complete` | — | `{ session, summary, writeback, print }` | `weighing-session-completion-routes.ts` |
| GET | `/weighing-session/sessions/:sessionId/summary` | — | `CompletionSummary` | `weighing-session-completion-routes.ts` |
| GET | `/weighing-session/batches/:batchId/summary` | — | `CompletionSummary` | `weighing-session-completion-routes.ts` |
| POST | `/tickets/print` | `TicketSummary` | `PrintResult` | `tickets/ticket-routes.ts` |
| POST | `/tickets/:batchId/retry` | — | `PrintResult` | `tickets/ticket-routes.ts` |
| POST | `/tickets/:batchId/reprint` | — | `PrintResult` | `tickets/ticket-routes.ts` |
| GET | `/tickets/:batchId` | — | `{ batchId, printJobs }` | `tickets/ticket-routes.ts` |
| POST | `/writeback/batches/:batchId/retry` | — | `WritebackResult` | `writeback/writeback-routes.ts` |

**`CompletionSummary`** is exactly `completion-summary.ts`'s interface: `batchId`, `sessionId`, `recipeId`,
`recipeName`, `components`, `totalDispensedMg`, `startedAt`, `completedAt`, `elapsedMs`, `operatorId`,
`operatorName`, `overrides`, `allWithinTolerance`, `writeback`, `print`.

**`SummaryComponent`** carries `chemicalId`, `name`, `kind`, `sequence`, `targetMg`, `actualMg`,
`toleranceMinMg`, `toleranceMaxMg`, `status` (`"WEIGHED" | "OVERRIDDEN"`) and `override`.

**`SummaryWriteback`** carries `state` (`"CONFIRMED" | "PENDING"`), `confirmedAt` and `failureReason`.
**`SummaryPrint`** carries `state` (`"PRINTED" | "FAILED"`), `printedAt` and `failureReason`.

**`PrintResult`** carries `batchId`, `state`, `idempotencyKey`, `isReprint`, `printerJobId`, `printedAt`,
`failureReason` and **`ticket`** — the ticket as it was sent to the printer, which is exactly what the
ticket preview has to show.

**`WritebackResult`** carries `batchId`, `state`, `confirmedAt`, `idempotencyKey` and `failureReason`.

**The API's own errors**, which the screen must be able to survive: `BATCH_SUMMARY_NOT_FOUND` (404),
`SESSION_NOT_COMPLETED` (409), `WRITEBACK_NOT_PENDING` (404), `PRINT_JOB_NOT_FOUND` (404).

**Every route is behind `requireSession`.** The UI already holds a bearer token from the sign-in.

### The Ambiguities, and How They Are Read

Four things are not fully pinned down. Each is decided here, once.

**1. Where does the completion screen get its summary from?**

Two paths exist and they are not the same thing:

- `POST /weighing-session/sessions/:sessionId/complete` is the **write**. It completes the session, posts the
  consumption, advances the batch's status and prints the ticket. It answers with `{ session, summary,
  writeback, print }`.
- `GET /weighing-session/batches/:batchId/summary` is the **read**. It is the read model over the stored
  records, and it works for a batch the reader never opened a session for.

**This bolt's screen is the read.** The completion screen is opened with a **batch id** and reads
`GET /weighing-session/batches/:batchId/summary`, in both the fresh-completion case and the review case.
**Why:** the two stories share one screen, and the shared screen must work for a batch weighed an hour ago
by somebody else. Reading is the only shape that serves both. The write — the `complete` call — is the
weighing screen's act (bolt 028/029's job), and the completion screen shows **its** result.

**The consequence, and it is the right one:** the completion screen is a **pure reader**. It has no
weighing action on it at all, which is exactly what story 011 demands for the review. The read-only
guarantee is therefore not a special mode of the screen — it is the screen's only mode.

**2. What does "Print ticket" do when the batch already printed?**

The completion service prints the ticket as part of the completion, so by the time the completion screen is
open the ticket has usually been printed already. `POST /tickets/:batchId/retry` is the API's own
**idempotent** rule: a job that already printed is returned as it is and **nothing is printed again**; a job
that failed is printed again under the same key. `POST /tickets/:batchId/reprint` is the **replacement** — a
second job under a different key, marked `REPRINT`, with an audit event.

**So the screen offers two keys, and they are different acts:**

- **Print ticket** calls `POST /tickets/:batchId/retry`. It is idempotent, so a double press is one print
  job. It is the key that makes the printer print again when the printer was down.
- **Reprint** calls `POST /tickets/:batchId/reprint`. It is the replacement for a ticket that was lost. It
  is offered **only when the ticket was printed**, because a reprint follows a print — the API refuses with
  `PRINT_JOB_NOT_FOUND` otherwise, and the screen does not offer a key that will be refused.

This matches the story's UI/UX impact exactly: "Print ticket (F1), Reprint, Next batch (F3)".

**3. Where does the ticket preview come from?**

Two sources, and they are used for different things:

- **The summary's own components** build the preview's rows (target and actual per component), because the
  summary is what the screen has and it is the read model over the records.
- **The `ticket` on the `PrintResult`** is what was actually sent to the printer, and it is what the screen
  shows **after a print**, because it carries the printer's own quantity text and the status line.

The screen therefore shows the preview built from the summary, and after a print it shows the ticket the
API returned. The preview is **not** re-derived by the UI from the raw milligrams: the ticket's quantities
are the API's text (`value` + `unit`), and the UI renders them as they came.

**4. What does "PENDING with a Retry" mean for the operator?**

The story says: "it shows CONFIRMED with time, or PENDING with a Retry". The API's retry is
`POST /writeback/batches/:batchId/retry`, which repeats the **stored** posting under the **stored** key, so
the outside system sees a posting it already knows and creates no second record. The screen offers the retry
**only when the write-back is `PENDING`** — a confirmed write-back has nothing to retry.

**The retry is a supervisor's act.** The story's edge case says: "Batch with PENDING write-back → Shows
PENDING with Retry for a supervisor." The screen does not check the operator's role to decide whether to
offer the key: the API holds the session's principal and the retry route is behind the same guard as
everything else. **The screen shows the key when the write-back is pending, and the API decides who may
use it.** A screen that hid the key from an operator would be deciding a rule the server owns, and a screen
that showed it to everybody would be promising the server would not allow.

### The Review of a Completed Batch

**Story 011 is the same screen, opened with a batch id.**

The queue's `WEIGHED` row is **not selectable** — the API's own eligibility rule says a weighed batch may
not be started again, and the reason is on the row ("Already weighed"). **So the review is not driven from
the queue's selection route**: that route refuses a weighed batch, and it is the right refusal.

The review is therefore reached by **touching the row and asking for the review**, which is a **read**: the
row's button, when the batch is `WEIGHED`, calls `GET /weighing-session/batches/:batchId/summary` and opens
the completion view. **The completion view is the same component, with the same summary, the same write-back
status and the same ticket** — there is no second screen and no duplicated summary.

**"No weighing action is possible" is proved by construction, not by a flag.** The completion screen renders
**no weighing control at all**: there is no confirm key, no scale readout, no recipe rail, no override key.
The only keys on it are **Print ticket**, **Reprint** and **Next batch** — and the first two are about the
ticket, not the weighing. A test asserts that the screen has **no** weighing key by name.

### The Text Table

Every new string goes into `src/web/src/text/locales/en.ts`, under a new `completion` group, and is
referenced by key. The group:

- `completion.title` — the screen's heading ("Batch weighed").
- `completion.reviewTitle` — the heading in review mode ("Batch review").
- `completion.components` — "Components weighed".
- `completion.withinTolerance` — "All within tolerance".
- `completion.total` — "Total dispensed".
- `completion.elapsed` — "Elapsed".
- `completion.operator` — "Operator".
- `completion.writeback` — "Written to OrgaTEX".
- `completion.print` — "Ticket printed".
- `completion.componentsCount` — "{count} of {total}" for the components row.
- `completion.yes` / `completion.no` — "YES" / "NO" for the tolerance row.
- `completion.confirmedAt` — "CONFIRMED {time}".
- `completion.pending` — "PENDING".
- `completion.printedAt` — "PRINTED {time}".
- `completion.printFailed` — "NOT PRINTED".
- `completion.printTicket` — the "Print ticket" key.
- `completion.reprint` — the "Reprint" key.
- `completion.nextBatch` — the "Next batch" key.
- `completion.working` — what is shown while a request is in flight.
- `completion.ticketTitle` — the ticket preview's caption.
- `completion.ticketComponents` — the ticket's column head.
- `completion.ticketTarget` / `completion.ticketActual` — the ticket's two column heads.
- `completion.ticketBatch`, `completion.ticketOrder`, `completion.ticketMachine`, `completion.ticketShade`,
  `completion.ticketDate`, `completion.ticketOperator` — the ticket's own field names.
- `completion.withinToleranceLine` — the ticket's status line when everything was in tolerance.
- `completion.overrideLine` — the ticket's status line when there was an override.
- `completion.reviewNotice` — the notice that says the view is read-only.
- `completion.status` — the three write-back states as words, and the print's two.
- `errors.summaryUnavailable`, `errors.printFailed`, `errors.writebackRetryFailed` — the three failures.

**The status words are the interesting case**, for the same reason bolt 019 did not render the device
labels and bolt 021 did not render the outside system's status: the API's own spelling (`CONFIRMED`,
`PENDING`, `PRINTED`, `FAILED`) cannot be translated, so the screen shows **the text table's own word** for
the states it knows. The API's spelling is shown as the state's own detail for a state the table does not
know.

### The Layout, From the Mockup

The mockup's view 3 (`docs/customize-weighing-station.html`, lines 567-624) is the source of truth for the
look:

- A **two-column stage**: the summary and the actions on the left, the **ticket** on the right.
- The **summary** is a bordered panel of rows, each row a muted key on the left and a monospace value on the
  right, with a hairline rule between them.
- The **ticket** is a light panel (`#f6f4ef` on `#14171a`), monospace, small, with dashed rules — a label, not
  a panel of the station's own dark theme.
- The **actions** are the mockup's keys: **Print ticket** with the function key `F1`, and **Next batch** with
  `F3`.

**No new colour token is introduced.** The ticket's paper colours are the mockup's own literal values, as
the mockup writes them, and everything else comes from the tokens bolt 019 already copied into `app.css`.

**The mockup's summary is static, and it must not carry over.** The mockup writes "5 of 5", "YES",
"35.322 kg", "6 min 41 s", "R. Karim" and "CONFIRMED 07:48:22" as literal text in the HTML. **Every one of
those is a placeholder.** The screen renders what the API returned and nothing else; the mockup's numbers are
not in the source at all.

### The Units

The summary's quantities are **integer milligrams** (`targetMg`, `actualMg`, `totalDispensedMg`), and the
coding standard says display values are formatted **only at the screen edge**. So the screen formats:

- **A dye's weight in grams** and **an auxiliary's in kilograms**, exactly as the ticket builder does
  (`ticketQuantity`: dyes `(mg / 1_000).toFixed(3)` g, auxiliaries `(mg / 1_000_000).toFixed(6)` kg). The
  screen uses the **same rule as the API's own builder**, so the preview and the printed label agree.
- **The total** in kilograms, as the mockup shows it ("35.322 kg").
- **The elapsed time** as minutes and seconds ("6 min 41 s").

**The formatting is a pure function in its own module**, `completion-format.ts`, so it is unit-tested
without a DOM and so the screen carries no arithmetic.

### The Touch Target Rule

NFR-07 asks for at least 15 mm. The mockup's action keys are 62 px, which is what the sign-in screen's keys
already use, and **the completion screen's keys are 62 px too**. The **Review** key on a `WEIGHED` queue row
is the same row button the queue already has, at its existing 44 px.

### Accessibility

- **The error is `role="alert"`** and the loading state is `role="status"`.
- **The summary is a real list of rows** with the key as the term and the value as the value, so a screen
  reader reads "All within tolerance: NO" rather than two loose words.
- **The write-back's state is a word, not a colour.** `PENDING` is amber, `CONFIRMED` is green, and the word
  is there in both.
- **The read-only guarantee is announced.** The review mode carries a notice saying the view is read-only, so
  a screen reader says it and not only a sighted operator can tell.
- **The ticket preview is a real `<figure>`** with a `<figcaption>`, so the ticket is named.

### Deliverables

**`src/web/src/api/completion.ts`** (new) — the types of the summary, the ticket and the print result, and
the calls: `readBatchSummary`, `completeSession`, `printTicket`, `retryPrint`, `reprintTicket`,
`retryWriteback`.

**`src/web/src/features/completion/CompletionScreen.tsx`** (new) — the screen: the heading, the summary, the
write-back's status with its retry, the ticket preview, the print status and the three keys.

**`src/web/src/features/completion/CompletionSummaryPanel.tsx`** (new) — the summary's rows, built from the
API's summary.

**`src/web/src/features/completion/TicketPreview.tsx`** (new) — the ticket, as the mockup draws it.

**`src/web/src/features/completion/use-completion.ts`** (new) — the screen's logic: the read of the summary,
the print, the reprint, the write-back's retry, and the failures. Testable without a DOM.

**`src/web/src/features/completion/completion-format.ts`** (new) — the pure formatting: the weight, the
total, the elapsed time and the clock. No DOM, no `Date.now()`.

**`src/web/src/features/batch-queue/BatchQueueTable.tsx`** (modified) — a `WEIGHED` row gets a **Review**
affordance: the row's button opens the completion view in review mode. The change is **additive** — the
row's existing behaviour (selecting a batch that may be started) is untouched, and the eligibility rule is
still the API's.

**`src/web/src/features/batch-queue/use-batch-queue.ts`** (modified) — the queue tells the caller when a
weighed row was opened for review. **Additive**: a new optional callback beside the existing one.

**`src/web/src/text/locales/en.ts`** (modified) — the `completion` group and the three error messages.

**`src/web/src/styles/app.css`** (modified) — the completion stage, the summary panel, the ticket and the
actions.

**`src/web/src/main.tsx`** (modified) — the route table gains the completion screen.

### Files That Are Not Touched

- **`src/api/**`** — no API change. Every route this bolt needs already exists and was read from the route
  files.
- **`src/shared/**`** — no shared type is needed. The summary's quantities are plain numbers at the client
  boundary, as the queue's are.
- **`memory-bank/**/unit-brief.md` and `requirements.md`** — shared with the other bolts; they are written
  after the merge.
- **Bolt 019's, 021's and 031's components** — the header, the strip, the sign-in screen, the keypad, the
  queue screen and its table are not rewritten. The queue table gains one affordance and nothing else.

### Dependencies

- **012-orgatex-integration** — the write-back's state and the retry. Required by the bolt's frontmatter and
  satisfied.
- **016-ticket-and-printing** — the ticket, the print, the retry and the reprint. Required and satisfied.
- **021-weighingms-weighing-station-ui** — the shell, the routing, the text table and the queue screen.
  Required and satisfied.
- **026-weighing-session** — the completion and the summary read model. Required and satisfied.
- **No new unit, no new package.** Nothing is installed by this bolt.

### Acceptance Criteria

Story 010 — completion screen and ticket:

- [ ] The summary lists the components, the all-within-tolerance answer, the total, the elapsed time and the
      operator, **from the API's summary**
- [ ] The screen does **not** re-derive the total and does **not** compute the tolerance answer for itself —
      proved by a test that changes the API's answer and sees the screen follow it
- [ ] The write-back shows `CONFIRMED` with the time, or `PENDING` with a **Retry**
- [ ] Pressing **Print ticket** shows the ticket preview and the print's status
- [ ] Pressing **Next batch** returns to the queue

Story 011 — review a completed batch:

- [ ] A `WEIGHED` batch chosen in the queue opens its **stored** summary and ticket
- [ ] The review has **no weighing action**: there is no weighing key on the screen at all
- [ ] The review **reuses the completion view** — the same component, not a second screen

Whole bolt:

- [ ] Type check, lint and format check clean
- [ ] The whole repository's test suite passes
- [ ] The API is not modified
- [ ] Every visible string comes from the text table — proved by the source-scanning rule
- [ ] The three stage artifacts exist and describe what was built

### Technical Approach

- **Test-first**, per the coding standard: the formatting and the logic (the read, the print, the retry)
  get their tests before their code; the component tests follow.
- **The API client is the only place that knows the URLs.** The components deal in typed values.
- **No `Date.now()` and no `sleep`.** The clock is injected, so the test pins the time.
- **No weights are re-derived.** The summary's numbers are shown as they came.
- **Escape all text from the API.** React escapes by default; the UI uses no `dangerouslySetInnerHTML`.
- **The screen is a pure reader.** It calls no route that writes to the weighing: the only writes it makes
  are the print and the write-back's retry, both of which the story asks for.

### Commands That Need Approval

1 - **Vitest unit and component tests**: covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**

### Risks and Open Points

- **The completion screen reads the summary rather than taking the completion's answer.** The API's `complete`
  route answers with the summary too, but reading by batch id is the one shape that serves both stories, and
  it is what makes the review work. The trade is that the screen does not itself trigger the completion: the
  weighing screen does that, and the completion screen shows the result. This is recorded here rather than
  left ambiguous.
- **The mockup's static summary does not carry over.** The mockup's numbers are the mockup's, and the screen
  shows the API's. An operator comparing the two will see different figures, and the API's are the truth.
- **The Reprint key is offered only when the ticket was printed.** The API refuses a reprint of a batch with
  no printed ticket, so the key would be a key that does nothing.
- **The write-back's retry is offered to whoever is signed in.** The API decides whether the session may
  retry; the screen shows the key because the story says a pending write-back shows one. A screen that hid
  it would own a rule the server owns.

### Out of Scope

- **The weighing screen** and everything in it — the recipe rail, the live readout, the band bar, the status
  messages, the action keys and the overshoot panel. Bolts 028 and 029.
- **The completion's own write** — the `POST /sessions/:sessionId/complete` call is the weighing screen's
  act. This bolt reads its result.
- **The history screen** — story 011's own out-of-scope list.
- **Playwright end-to-end tests** — they need the operator's approval and the whole flow, which lands later.
