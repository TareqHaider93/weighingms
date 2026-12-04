---
stage: implement
bolt: 030-weighingms-weighing-station-ui
created: 2026-12-04T19:20:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 030: the completion screen, the ticket and the review)

### Summary

Bolt 030 is the **fourth UI bolt** of the WeighingMS project. Bolt 019 gave `src/web` its frame, bolt 021
gave it the batch queue, and bolts 028 and 031 extended it. **This bolt builds the end of the operator's
work** — the completion screen, the ticket, and the read-only review of a finished batch.

Two stories: **010-completion-screen-and-ticket** and **011-review-completed-batch**.

The bolt adds **five source files** to `src/web` and modifies **six**. **No API change, no shared-type
change, no database, no new package.** Every route the UI calls already existed and was read from the
route files rather than guessed.

The two things worth a reviewer's attention are the **read-only guarantee** — which is proved by
construction rather than by a flag, because the completion screen renders **no weighing control at all** —
and the **review**, which is **the same screen**, opened with a batch id, rather than a second view of a
finished batch.

### The Layout

| File | What it holds |
|---|---|
| `src/api/completion.ts` | The types of the summary, the ticket, the print result and the write-back result, and the five calls. |
| `src/features/completion/CompletionScreen.tsx` | The screen: the heading, the summary, the write-back's status, the ticket preview, the print status and the three keys. |
| `src/features/completion/CompletionSummaryPanel.tsx` | The summary's rows, built from the API's summary. |
| `src/features/completion/TicketPreview.tsx` | The ticket, as the mockup draws it. |
| `src/features/completion/use-completion.ts` | The screen's logic: the read, the print, the reprint, the write-back's retry and the failures. |
| `src/features/completion/completion-format.ts` | The pure formatting: the weight, the total, the elapsed time and the clock. |
| `src/features/completion/completion-status.ts` | The mapping from the API's states onto the text table's words. |
| `src/features/batch-queue/BatchQueueTable.tsx` (modified) | A `WEIGHED` row gets a **Review** affordance; everything else is untouched. |
| `src/features/batch-queue/BatchQueueScreen.tsx` (modified) | The review handover: the batch goes into the session and the completion screen opens. |
| `src/features/batch-queue/use-batch-queue.ts` (modified) | The review callback, added beside the existing one. |
| `src/text/locales/en.ts` (modified) | The `completion` group, the queue's review word and the two new error messages. |
| `src/styles/app.css` (modified) | The completion stage, the summary panel, the ticket and the actions. |
| `src/main.tsx` (modified) | The route table, with the completion screen added. |

### The API Calls, and What Each One Is For

Every route below was read in `src/api/src/weighing-session/`, `src/api/src/tickets/` and
`src/api/src/writeback/`, and the mount points in `src/api/src/app.ts`.

| Method | Path | What it does | Called by |
|---|---|---|---|
| GET | `/weighing-session/batches/:batchId/summary` | → `CompletionSummary`, read from the stored records | `use-completion.ts` (the read) |
| POST | `/tickets/:batchId/retry` | → `PrintResult`; idempotent under the session's key | `use-completion.ts` (Print ticket) |
| POST | `/tickets/:batchId/reprint` | → `PrintResult`; a second job, marked `REPRINT` | `use-completion.ts` (Reprint) |
| POST | `/writeback/batches/:batchId/retry` | → `WritebackResult`; repeats the stored posting under the stored key | `use-completion.ts` (Retry) |

**The screen reads by batch id, not by session id.** That is the decision the whole bolt rests on, and the
plan explains why: reading is the one shape that serves both stories, because a finished batch has to be
openable long after the session that weighed it was closed.

### The Screen Re-derives Nothing

This is the bolt's central design point, and it is worth stating plainly because the screen *looks* like it
is computing things.

**The total is the API's `totalDispensedMg`.** The screen does not add the components up. **The elapsed
time is the API's `elapsedMs`.** The screen does not subtract the two timestamps. **"All within tolerance"
is the API's `allWithinTolerance`.** The screen does not look at the components and work the answer out.

That last one is the important case. **A component outside its band and a component that was overridden
are different facts**, and only the server knows which one happened. A batch accepted on a supervisor's
judgement was out of tolerance, and the API says so — the screen shows `NO` and stops there.

### The Screen Is a Reader, and That Is What Makes the Review Read-Only

The completion screen renders **no weighing control at all**. There is no confirm key, no scale readout,
no recipe rail, no override key. The only keys are **Print ticket**, **Reprint** and **Next batch** — and
the first two are about the *ticket*, not the weighing.

**So the read-only guarantee is proved by construction, not by a flag.** There is no `isReview` branch that
hides things and no `readOnly` mode that could be got wrong: the screen has nothing that could weigh
anything, in either mode. The `isReview` prop changes the heading and adds the notice that says the view
is read-only — it does not remove any control, because there is no control to remove.

### The Review Reuses the Completion View

**There is one view of a finished batch, and the review is a use of it.**

The queue's `WEIGHED` row is **not selectable** — the API's own eligibility rule refuses it, with the
reason "Already weighed", and the refusal is right: nothing may be weighed from a finished batch. **The
review is therefore not driven from the selection route.** It is driven from the row itself:

- The row's button, for a `WEIGHED` batch, stays **live** and opens the review.
- The review puts the batch into the session — so the header shows it, and the completion screen knows
  which batch it is showing — and asks for the completion screen by name.
- The completion screen reads the **stored** summary through the batch summary route.

The reason the API gives ("Already weighed") stays on the row, and the row says it can still be reviewed.
A row that carried a reason and was dead would tell the analyst that the batch could not be looked at,
which is not true.

### The Ticket's Two Sources, and Which Is Which

- **Before the printer has answered**, the preview is built from the **summary's** components, because
  the summary is the only thing the screen has. The quantities are formatted at the screen edge, with the
  station's own builder's rule.
- **After a print**, the preview is the **`ticket` on the `PrintResult`** — the ticket that was actually
  sent to the printer, with the printer's own quantity text and the status line it carries, including the
  override's reason when there was one.

The screen therefore shows what was printed rather than a second copy it made up.

### The Reprint Key Is Offered Only When the Ticket Was Printed

A reprint follows a print: the API refuses with `PRINT_JOB_NOT_FOUND` when the batch has no printed
ticket. **A key that will be refused is not a key**, so the **Reprint** key is live only once the print
has come back `PRINTED`. The **Print ticket** key is always live, because the API's own retry is
idempotent — a double press is one print job, and a failed print is printed again under the same key.

### The Write-back's Retry Is Offered When the Write-back Is Pending

The summary's own `writeback.state` decides it: a `PENDING` write-back shows the **Retry** key, and a
`CONFIRMED` one does not. The retry repeats the **stored** posting under the **stored** key, so the
outside system sees a posting it already knows and creates no second record.

**The screen does not check the operator's role.** The API holds the session's principal and the retry
route sits behind the same guard as everything else. The screen shows the key because the story says a
pending write-back shows one; the server decides who may use it. A screen that hid the key from an
operator would own a rule the server owns.

### The Text Table

Every new string went into `src/web/src/text/locales/en.ts` under a new `completion` group, and is
referenced by key. The group holds the two headings, the read-only notice, the summary's six row labels,
the two answers to the tolerance question, the three keys, the function-key marks, the ticket's eleven
field names and the two states groups. Two error messages were added to `errors`: `summaryUnavailable` and
`summaryFailed`.

**The states are the interesting case.** The API sends `CONFIRMED`, `PENDING`, `PRINTED` and `FAILED`, and
that spelling cannot be translated — so the table's own words are what the operator reads, the same
decision bolt 019 took with the device labels and bolt 021 took with the outside system's status. **A
state the table does not know is shown as the API spelled it.**

### The Mockup's Static Summary Did Not Carry Over

The mockup writes the completion view's summary as literal text in the HTML: "5 of 5", "YES", "35.322 kg",
"6 min 41 s", "R. Karim", "CONFIRMED 07:48:22". **None of those figures is in the source.** Every one of
them is read from the API's summary. The mockup's figures are the mockup's, and the API's are the truth.

### The Units

The summary's quantities are **integer milligrams**, and the coding standard says display values are
formatted only at the screen edge. So:

- A **dye's** weight is in grams, to three decimals.
- An **auxiliary's** weight is in kilograms, to six decimals.
- The **total** is in kilograms, to three decimals, as the mockup shows it.
- The **elapsed time** is minutes and seconds.

**The rule is the station's own ticket builder's rule**, so the preview and the printed label agree — a
preview that said "1.2415 kg" where the label said "1.242 kg" would be a screen arguing with the printer.

**The formatting is a pure function in its own module**, so it is unit-tested without a DOM and the
screen carries no arithmetic.

### What Was Not Built

Deliberately out of scope, per the plan:

- **The weighing screen** and everything in it — the recipe rail, the live readout, the band bar, the
  status messages, the action keys and the overshoot panel. Bolts 028 and 029.
- **The completion's own write** — the `POST /sessions/:sessionId/complete` call is the weighing screen's
  act. This bolt reads its result.
- **The history screen** — story 011's own out-of-scope list.
- **Playwright end-to-end tests** — they need the operator's approval and the whole flow, which lands
  later.

### The Boundary Kept

- **`src/api/**` is not touched.** No route was added, widened or changed. The UI only reads, and the two
  writes it makes are the API's own retry routes.
- **`src/shared/**` is not touched.** The summary's quantities are plain numbers at the client boundary.
- **`memory-bank/**/unit-brief.md` and `requirements.md` are not touched.** They are shared with the other
  bolts in the unit and are written after the merge.
- **Bolt 019's, 021's and 031's components are not rewritten.** The queue table gains one affordance and
  the queue screen gains one handover; everything else is as it was.
- **The UI decides nothing.** The only thing it decides is which key to offer, and that is a question the
  API's own state answers.
