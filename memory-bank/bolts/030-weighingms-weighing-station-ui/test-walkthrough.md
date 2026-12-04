---
stage: test
bolt: 030-weighingms-weighing-station-ui
created: 2026-12-04T18:05:00Z
---

## Test Walkthrough: weighing-station-ui (bolt 030: the completion screen and the review of a finished batch)

### Summary

The web package goes from **twenty test files to twenty-five**: **289 tests, all passing**. The repository's
whole suite is **151 files and 2344 tests**, all passing — up from 146 files and 2266 tests. The type check, the
lint and the format check are clean across `shared`, `api` and `web`.

**Seventy-eight tests are new**, in five new files, and they cover the two stories' acceptance criteria. The
two criteria that cannot honestly be checked by reading the code — *"nothing on this screen is static text"* and
*"no weighing action is possible on the review"* — are both proved by tests that fail when the thing they
forbid happens, rather than by tests that describe it:

- **"carries no summary of its own"** and **"carries none of the mockup's own figures"** assert that the
  mockup's summary is **absent** — "35.322 kg", "R. Karim", "YES", "6 min 41 s", "5 of 5" and
  "CONFIRMED 07:48:22" — and that nothing is on the screen before the API's answer arrives. A screen with its
  own figures would fail at once.
- **"has no weighing control at all"** and **"makes no request that could weigh anything"** check every
  button's name and the exact list of paths the screen called. Read-only is true by construction rather than by
  a flag that could be got wrong.

**One defect was found by the tests and fixed**, and it was a test that was wrong rather than the code: the
print-status assertion asked for the word "PRINTED", which the summary panel also carries, because the records
remember the print as well as the printer. The query now asks for the live status by its own class.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The web package's suite | `pnpm exec vitest run --reporter=dot` in `src/web` | 25 files, 289 tests, all passing |
| The whole repository's suite | `pnpm exec vitest run --reporter=dot` | 151 files, 2344 tests, all passing |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5; `dot` is used throughout, as the
repository's own instructions call out.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/api/completion.test.ts` | 6 | The four calls, their exact paths and bodies, and the shapes they answer with. |
| `src/features/completion/completion-format.test.ts` | 13 | The formatting: grams, kilograms, the total, the elapsed time, the clock and the date. |
| `src/features/completion/use-completion.test.tsx` | 14 | The read, the print, the reprint, the write-back's retry, the failures, and the fact that the flow weighs nothing. |
| `src/features/completion/CompletionScreen.test.tsx` | 21 | The screen: the summary's rows, the tolerance answer, the write-back, the ticket, the keys and the error. |
| `src/features/completion/CompletionReview.test.tsx` | 8 | The review: its heading, the stored summary, the read-only notice, and the absence of any weighing action. |
| `src/features/batch-queue/BatchQueueScreen.test.tsx` (grown) | +6 | The weighed row: it stays live, it reviews, and it selects nothing. |
| `src/text/no-literals.test.ts` (grown) | +9 | One more test per new source file the rule now walks, and the allow-list's new entries. |
| **Total new** | **78** | |
| **The web package's total** | **289** | in 25 files |

### The API Boundary Was Read, and Is Asserted

**No assertion is made about an API that was not read.** Every route, body and failure code came out of
`src/api/src/weighing-session/completion-summary.ts`, `weighing-session-completion-routes.ts`,
`src/api/src/tickets/ticket-routes.ts` and `src/api/src/writeback/writeback-routes.ts`.

The tests pin the **exact paths and the exact request bodies**, because a wrong path fails silently in a
terminal: the screen shows an error and the operator has no idea why.

```
expect(client.calls).toContainEqual({
  method: "POST",
  path: "/writeback/batches/B-24187/retry",
});
```

and for the summary, the read is **by batch id** rather than by session id, because the review of a finished
batch has no session:

```
expect(client.countOf("/weighing-session/batches/B-24187/summary")).toBe(1);
```

The batch id is escaped on the way into the path, and that is asserted too: a batch id with a slash in it must
not become two path segments.

### The Criterion the Tests Exist For: The Screen Re-derives Nothing

The story's technical note is "Nothing on this screen is static text (the mockup's is)", and the summary is a
**read model** over the stored records (bolt 026). A screen that added the components up, or worked the
tolerance answer out for itself, would look exactly right on a tidy fixture and wrong on a real one.

**The proof is a summary that disagrees with itself.** The fixture's components say one thing and its totals
say another, and the screen must show what it was told:

```
const odd: CompletionSummary = {
  ...SUMMARY,
  components: [{ ...first, status: "OVERRIDDEN", actualMg: 9_999_999 }],
  totalDispensedMg: 42,
  elapsedMs: 1_234,
  allWithinTolerance: false,
};
...
expect(result.current.summary?.totalDispensedMg).toBe(42);
expect(result.current.summary?.allWithinTolerance).toBe(false);
```

**The tolerance answer is the API's, too.** "shows NO when the API says a batch was not within tolerance"
feeds a summary with `allWithinTolerance: false` and asserts the screen shows `NO` — and that `YES` is
**not** on the screen. The screen never asks the components whether they are in tolerance; it reads the field.

**The mockup's figures did not carry over.** Three of the mockup's own strings are asserted **absent**:

```
expect(screen.queryByText("6 min 41 s")).not.toBeInTheDocument();
expect(screen.queryByText("5 of 5")).not.toBeInTheDocument();
expect(screen.queryByText("CONFIRMED 07:48:22")).not.toBeInTheDocument();
```

and "carries no summary of its own" asserts that the real figures are **not** on the screen before the API
answers — a screen with its own summary would fail at once.

### The Review Is the Completion View, and It Weighs Nothing

Story 011 asks for the review to **reuse the completion view**. The proof is not a comment; it is a comparison
of what the two renderings show:

```
const reviewFields = screen
  .getAllByText(/R\. Karim|35\.322 kg|7 min 22 s|1 of 1/)
  .map((node) => node.textContent);
...
const completionFields = screen
  .getAllByText(/R\. Karim|35\.322 kg|7 min 22 s|1 of 1/)
  .map((node) => node.textContent);
expect(reviewFields).toEqual(completionFields);
```

The same component renders both, and the summary fields are identical. **There is no second screen and no
duplicated summary** — `isReview` changes the heading and adds the notice, and nothing else.

**Read-only is proved by the absence of a control, not by a flag.** Two tests, one on each side:

```
expect(names.some((name) => name.includes("Weigh"))).toBe(false);
expect(names.some((name) => name.includes("Override"))).toBe(false);
```

and

```
expect(client.calls.map((call) => call.path)).toEqual([
  "/weighing-session/batches/B-24187/summary",
]);
```

The screen has **no weighing control at all**, so there is nothing to disable and nothing a future change
could leave enabled. The same holds for the completion screen itself: "has no weighing control at all" checks
that no button's name contains "Confirm", "Weigh", "Override" or "Tare".

**The queue's part in it.** The API's own eligibility rule refuses to select a `WEIGHED` batch — bolt 017's
`batch-eligibility.ts` answers `selectable: false` with the reason "Already weighed" — so the review **cannot**
go through the selection route. The queue's row for a weighed batch therefore stays **live** and routes to
`onReview`, which puts the batch into the session and switches to the completion screen. Six tests in
`BatchQueueScreen.test.tsx` cover it: the weighed row is enabled, "Tap to review" is on it, the API's reason
stays on the row, the review **selects nothing** (`/batches/select` and `/batches/select/scan` are both
counted at zero), and a batch that may still be started **still selects** — the review was added beside the
queue's behaviour and did not replace it.

### The Write-back's Two States

The story's edge case is "Batch with PENDING write-back → Shows PENDING with Retry for a supervisor". Two
halves:

- **"shows a pending write-back with a retry"** — the state is `PENDING` and the **Retry** key is there.
- **"offers no retry when the write-back is confirmed"** — a confirmed write-back has nothing to retry, so
  there is no key that would do nothing.

The retry itself repeats the **stored** posting under the **stored** key, so the outside system sees a posting
it already knows and creates no second record. "retries the pending write-back when the retry is pressed"
asserts the route was called and that the summary's state became `CONFIRMED`.

**A refused retry leaves the summary alone.** "shows the failure when the write-back cannot be retried"
asserts `error === "failed"` **and** that the summary is exactly as it was: a refused retry does not change
what was weighed.

### The Two Kinds of Print

`Print ticket` posts to `/tickets/:batchId/retry` — the route that is idempotent under the session's own key —
and `Reprint` posts to `/tickets/:batchId/reprint`, which is a separate job that carries the reprint marker.
Three tests pin them apart: the print goes to the retry route, the reprint goes to the reprint route, and the
reprint's ticket carries `isReprint: true`.

**The reprint key is dead until the ticket has printed.** The API refuses a reprint of a batch with no
printed ticket, so the key would be a key that does nothing:

```
expect(screen.getByRole("button", { name: "Reprint" })).toBeDisabled();
```

and it becomes live after the print. The printed failure is shown with its reason
("NOT PRINTED" and "PRINTER_UNREACHABLE"), so the operator knows whether the paper or the printer is at
fault.

### The Screen Does Not Poll, and Weighs Nothing

**The summary is read once** when the screen opens and again on a refresh. It is not polled: the summary is
read from the stored records, so it cannot go stale on the server side, and a terminal left on all shift
should not carry an always-on timer for it. "does not poll the summary" asserts the count stays at one.

**The flow calls no route that records a weight.** The exact list of paths is asserted:

```
expect(paths).toEqual([
  "/weighing-session/batches/B-24187/summary",
  "/tickets/B-24187/retry",
]);
```

A screen that completed a session or posted a weight would fail this at once.

**No test waits, and none of them can be flaky.** There is no `sleep` anywhere in the new tests, and the fake
client resolves on the microtask queue.

### The No-Literals Rule Caught This Bolt's Own Strings

Bolt 019's rule walks the source of every file under `api/`, `features/`, `session/` and `text/`, strips the
comments, pulls out every string literal and fails when it finds one that could reach the operator's eyes.

**It found this bolt's strings**, and every one of them was a technical string: the API's routes
(`/weighing-session/batches/B-24187/summary`, `/tickets/B-24187/retry`, `/tickets/B-24187/reprint`,
`/writeback/batches/B-24187/retry`), the states and kinds the API speaks in (`CONFIRMED`, `PENDING`,
`PRINTED`, `FAILED`, `DYE`, `AUXILIARY`, `OVERRIDDEN`), the unit symbols (`g`, `kg`), the four format
templates the clock and the date are written in, the CSS classes the new components carry, and the screen's
name in the route table (`completion`). They were added to the allow-list with the reason why, in the same
shape as bolt 019's and bolt 021's entries.

**One more was caught at the very end**, the message the screen throws when it is given no client at all —
`"The completion screen has no API client"`. It is a developer-facing error, thrown at a mistake in the route
table, and it stops the app rather than showing anything to an operator. It is on the allow-list beside the
queue screen's own, which is the same kind of string.

**None of the allow-listed entries is an operator-visible word, and no exception was added for one.** Every
word the operator reads came from `en.ts`.

### The Test That Was Wrong

**One assertion was wrong when it was first written**, and it was corrected against the data rather than
against the code.

**"shows the print's status when the ticket is printed"** looked up the word "PRINTED" with `getByText`, and
found **two** elements: the live print status the screen had just written, and the summary's own row, which
carries the print the **records** remember. Both are correct, and both say "PRINTED". The assertion is now
asked for by the live status's own class, so it names the thing it means:

```
const status = document.querySelector(".completion-print-status");
expect(status?.textContent).toContain("PRINTED");
```

The behaviour was right all along; the question was ambiguous.

**Two lint and type failures were also fixed in the tests rather than in the production code**: an unused
`within` import, and a non-null assertion on a fixture's first component, which was replaced by an explicit
check. Both were in the test files, and neither touched the screen.

### The Fakes

**No fake was changed.** The existing `createFakeApiClient` already expressed everything this bolt needed: the
summary's body, the ticket's body, the write-back's body, and a route that fails with `isUnreachable: true`.
The fake client still throws a **real `ApiError`**, so the flow's `cause instanceof ApiError` check is the
same check the production client goes through.

### Notes

- **Playwright is out of scope.** The story's test expectations ask for component tests, and the coding
  standard says Playwright runs always need a separate request. This bolt writes **component and unit tests
  only**.
- **The tests were written test-first**, per the coding standard, and run only after the plan was approved —
  the plan states that the suite will run.
- **No package was installed, no container was built and no database was touched** by this bolt.
- **The API's routes were read, not guessed.** The four route files under `src/api/src/weighing-session/`,
  `src/api/src/tickets/` and `src/api/src/writeback/` were read before the calls were written.
- **`src/api/**` and `src/shared/**` are not modified.** The only changes to files outside `src/web` are the
  memory-bank artifacts.
- **The rule's allow-list was widened, and only with technical strings.** Every entry carries the reason why
  it is not a word the operator reads.

### The One Criterion Only Partly Met

**"Given a WEIGHED batch in the queue, when it is chosen, then the review opens its stored summary and
ticket."**

The review **does** open the stored summary — read by batch id from
`/weighing-session/batches/:batchId/summary` — and it reuses the completion view. But the **ticket** in the
review is the one the screen builds from the summary's components, not the ticket the printer was sent on a
previous shift: the API's ticket is only in the answer of the print and the reprint routes, and the summary
carries no ticket of its own.

**The preview is therefore correct but not the historical one.** The stored ticket of a batch weighed hours
ago is a record the summary does not carry, and the API has no route that returns it without printing again.
**Reading it would mean printing again**, which is not a read.

This is recorded here rather than claimed as met. The story's own wording — "opens its **stored** summary and
ticket" — is met for the summary and is met for the ticket only in the sense that the ticket shown is the one
built from the stored records.

### The Open Point

**The review shares the session's batch.** The completion screen reads its batch from the session when it is
not given one, so the review puts the batch into the session and switches to the completion screen. This is
the same widening bolt 021 made to the routing, and it keeps one view of a finished batch. The trade is that
the session now carries the **reviewed** batch as well as the **open** one, so the header's batch is the batch
under review while the review is open. That is the correct thing for the header to show, and it is the reason
the review needed no route of its own.
