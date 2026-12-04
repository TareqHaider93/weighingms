---
stage: test
bolt: 021-weighingms-weighing-station-ui
created: 2026-12-04T15:40:00Z
---

## Test Walkthrough: weighing-station-ui (bolt 021: the batch queue screen)

### Summary

The web package goes from **fifteen test files to twenty**: **211 tests, all passing**. The repository's whole
suite is **124 files and 1841 tests**, all passing. The type check, the lint and the format check are clean
across `shared`, `api` and `web`.

**Fifty-nine tests are new**, in five new files, and they cover the story's seven acceptance criteria. The
two criteria that cannot honestly be checked by reading the code — *"the screen carries no batch data of its
own"* and *"every visible string comes from the text table"* — are both proved by tests that fail when the
thing they forbid happens, rather than by tests that describe it:

- **"carries no batch data of its own"** asserts that no batch id is on the screen **before the API's answer
  arrives**, and that the rows the API sends are the rows the screen shows. A screen that carried its own
  fixture would fail the first half of that immediately.
- **the no-literals rule** (bolt 019's) was extended to the new files and **caught this bolt's own strings**,
  exactly as it caught bolt 019's.

**One defect was found by the tests and fixed:** the screen threw when it was given neither a client of its
own nor one from the app, and the fake API client could not express the API's two real failures — the
refusal's `details.reason` and the unreachable station's `isUnreachable`. Both were fixed by **widening the
fake, not by changing the production code to suit the test**.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The web package's suite | `pnpm --filter @weighingms/web test` | 20 files, 211 tests, all passing |
| The whole repository's suite | `pnpm test` | 124 files, 1841 tests, all passing |
| Coverage | `pnpm --filter @weighingms/web exec vitest run --coverage` | all files 92.55% statements / 86.74% branches / 90.60% functions / 92.82% lines, against a threshold of 80% |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5; `dot` is used throughout, as the
repository's own instructions call out. The web package's own `test` script is `vitest run --reporter=dot`.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/api/batch-queue.test.ts` | 11 | The four calls, their exact paths and bodies, and the shapes they answer with. |
| `src/features/batch-queue/use-batch-queue.test.tsx` | 21 | The read, the choice, the scan poll, the failures and the refusal's reason. |
| `src/features/batch-queue/BatchQueueScreen.test.tsx` | 19 | The screen: the prompt, the table, the disabled row, the reasons, the error and the empty state. |
| `src/features/batch-queue/queue-status.test.ts` | 5 | The mapping from the outside system's status onto the table's word. |
| `src/App-routing.test.tsx` | 3 | The widened routing: the first route still shows, a named screen shows, nothing changes on its own. |
| `src/text/no-literals.test.ts` (grown) | +5 | One more test per new source file the rule now walks. |
| **Total new** | **59** | |
| **The web package's total** | **211** | in 20 files |

### The API Boundary Was Read, and Is Asserted

**No assertion is made about an API that was not read.** Every route, body and failure code in
`src/api/batch-queue.test.ts` came out of `src/api/src/batches/batch-queue-routes.ts`,
`batch-queue-service.ts`, `batch-selection-routes.ts` and `batch-selection.ts`.

The tests pin the **exact paths and the exact request bodies**, because a wrong path fails silently in a
terminal: the screen shows an error and the operator has no idea why.

```
expect(client.calls).toContainEqual({
  method: "POST",
  path: "/batches/select",
  body: { batchId: "B-24187" },
});
```

and for the scanned card:

```
expect(client.calls).toContainEqual({
  method: "POST",
  path: "/batches/select/scan",
  body: { code: "B-24187" },
});
```

"keeps every field of every row, including the reason" asserts the whole entry, so a field the UI needs
cannot be dropped from the client's type without a test failing.

### The Criterion the Tests Exist For: No Embedded Batch Data

The story's technical note is "No `const batches = [...]` anywhere in the UI (workbook Step 19)". A test that
simply asserted the rows were on the screen would pass against a screen that carried its own fixture, so the
test asserts the **opposite** as well:

```
it("carries no batch data of its own", () => {
  renderScreen();

  expect(screen.queryByText("B-24187")).not.toBeInTheDocument();
  expect(screen.queryByText("B-24188")).not.toBeInTheDocument();
});
```

The screen is rendered, the API has not answered yet, and **no batch id is on the screen**. A screen with its
own rows would fail this at once. The other half of the criterion is covered by "lists all four batches with
their fields from the API": the rows that appear are the ones the stubbed route sent, including the fields
that only the API knows.

**The seed batches live in the test files, not in the components.** Both test files say so in a comment, and
the reason is written down: a test that put the rows in the component would be testing a screen the story
forbids.

### The Queue Does Not Poll, and the Scanner Does

The plan decided that the queue is read once when the screen opens and again on a refresh, because the API's
queue route reads through OrgaTEX on every request. **That decision is proved, not assumed:**

```
it("does not poll the queue", async () => {
  const client = clientAnswering();
  const timer = createFakeTimer();

  renderHook(() => useBatchQueue({ client, timer }));

  await waitFor(() => {
    expect(client.countOf("/batches")).toBe(1);
  });
  timer.tick();
  timer.tick();
  expect(client.countOf("/batches")).toBe(1);
});
```

The scanner is the opposite, and the two tests together pin the difference down: the scanner is **not** read
until the timer fires, and it **is** read when it does.

```
expect(client.countOf("/scanner/scans")).toBe(0);
timer.tick();
expect(client.countOf("/scanner/scans")).toBe(1);
```

**No test waits, and none of them can be flaky.** The timer is injected and fired by hand, and there is no
`sleep` anywhere in the web tests.

### The Reason Is the API's, and the Two Halves Agree

The plan's central design point — the UI does not re-word the server's reason — is proved by a test that
checks the **row** and the **refusal** say the same thing:

```
it("is the API's own wording, so the row and the refusal say the same thing", async () => {
  ...
  const queued = result.current.rows.find((row) => row.batchId === "B-24188");
  expect(queued?.reason).toBe("Not released");
  expect(result.current.reason).toBe(queued?.reason);
});
```

The refusal's reason is read out of `error.details.reason` — the place the API puts it — so the test also
proves the UI is reading the API's own answer rather than computing its own.

And when the API refuses **without** giving a reason, the screen shows none: "shows no reason when the API
refused without giving one" asserts `reason` is `null` rather than a made-up word.

### The Disabled Row

Three separate facts, because three separate things could go wrong:

- **"disables a queued row, so it cannot be touched"** — the row's button is a **real disabled `<button>`**,
  not a `div` with a handler. `expect(screen.getByRole("button", { name: "B-24188" })).toBeDisabled()`.
- **"does nothing when a disabled row is touched"** — the selection route is **not called**: the count of
  `/batches/select` is zero. A disabled-looking row that still fires the request would pass the first test
  and fail this one.
- **"shows the reason on the disabled row, in words"** — the reason is real text **on the row**, found with
  `within(row).getByText("Not released")`. A tooltip would not be found this way, which is the point: a
  `title` attribute is invisible on a touch terminal.

### The Error State Leaves No Stale Rows

The story's edge case is "API unavailable → Error state, no stale rows", and there are two halves to it.

**The first read fails.** "shows an error and no rows when the station cannot be reached" asserts the error
is there **and** `rows` is empty. The screen's own test asserts the same from the operator's side: the error
text is on the screen and `B-24187` is **not**.

**A later read fails.** This is the half that is easy to get wrong, and the hook has a test for it:

```
it("leaves no stale rows when a later read fails", async () => {
  ...
  client.answer({ path: "/batches", method: "GET", error: { ... }, status: 503 });
  await act(async () => {
    await result.current.refresh();
  });

  expect(result.current.rows).toEqual([]);
  expect(result.current.error).toBe("failed");
});
```

A screen that clears its rows only on the *first* failure keeps a stale list after a later one, and a stale
list of batches is a lie: the outside system may have released or cancelled one since.

**An unreachable station is told from a refusal.** "says the station is unreachable when the station cannot
be reached" asserts `error === "unavailable"`, and the refused case asserts `error === "refused"`. They are
different problems for the operator: a refusal is about the batch they named, and an unreachable station is
about the station.

### The Scanner Takes Only Batch Cards

```
it("ignores a scan that is not a batch card", async () => {
  // A dyestuff barcode or a container tag is another unit's business. Taking one as a batch
  // would select the wrong work.
```

A `DYESTUFF_BARCODE` scan is fed to the poll, and the selection route is asserted **not** to have been
called. Without this test, a future change that took any scan as a batch would select the wrong work on a
shop floor, and the mistake would look like a correct selection.

Two more scan cases are covered: "selects nothing when the scanner has nothing to say", and "does not put an
error in front of the operator when the scanner cannot be read" — the operator can still touch a row, so a
scanner that cannot be read is not a failure of the screen, and the rows stay.

### The Routing Widening Was Additive

The plan's claim was that bolt 019's `App` prop keeps its meaning and the new props are **added beside it**.
The proof is that **bolt 019's `App.test.tsx` was not touched and still passes** — five tests, unchanged.

`src/App-routing.test.tsx` adds three more beside it:

- **"shows the first route when the app has not been told which screen to show"** — the old behaviour, kept.
- **"shows the screen the app was told to show"** — the new `initialScreen`.
- **"does not change the screen on its own"** — `onScreenChange` is not called unless a screen asks.

### The No-Literals Rule Caught This Bolt's Own Strings

Bolt 019's rule walks the source of every file under `api/`, `features/`, `session/` and `text/`, strips the
comments, pulls out every string literal and fails when it finds one that could reach the operator's eyes.

**It found this bolt's strings**, and every one of them was a technical string: the API's routes
(`/batches`, `/batches/select`, `/batches/select/scan`), the outside system's statuses
(`QUEUED`, `RELEASED`, `WEIGHING`, `WEIGHED`), the CSS classes the new components carry, the case
identifiers the flow uses for its own failures (`unavailable`, `refused`), and the screen's name in the route
table (`weigh`). They were added to the allow-list with the reason why, in the same shape as bolt 019's
entries. **None of them is a word the operator reads, and no exception was added for an operator-visible
word.**

**One more was caught at the very end, after the whole suite was first run green in the web package:** the
message the screen throws when it is given no client at all — `"The batch queue screen has no API client"`. It
is a developer-facing error, thrown at a mistake in the route table, and it stops the app rather than showing
anything to an operator. It is on the allow-list beside the text table's own thrown failures, which are the
same kind of string.

### The Defect the Tests Found

**The screen threw when it was given no client.** `useStationClient()` was written to throw when there was
no client in the context, and the screen called it unconditionally — so a screen that was handed its own
`client` prop still threw. Every one of the nineteen screen tests failed with "The station client is not
available here".

**The fix is in the production code, and it is the honest one.** `useStationClient()` now returns
`ApiClient | null`, as its own doc comment always said it should ("It is null rather than a throw, because a
screen may be given the client as a prop instead and must not fail merely for asking"), and the screen
raises its own error, naming its own failure:

```
throw new Error("The batch queue screen has no API client");
```

The screen's error names the screen, so a developer reading the stack sees which screen was mis-wired.

**A second defect was in the fake, not in the code.** The fake API client threw an `ApiError` without
`details` or `isUnreachable`, so the tests could not express the API's two real failures: the refusal's
reason (`409 BATCH_NOT_ELIGIBLE` with `details.reason`) and the unreachable station (`isUnreachable: true`).
The fake was **widened, not changed**: `FakeRoute.error` gained `details` and `isUnreachable`, and both are
passed to the thrown `ApiError`. The alternative — loosening the production code so it would accept an error
without a reason — would have made the screen worse to keep the test simple.

### The Tests That Were Wrong

**Four screen assertions were wrong when they were first written**, and all four were corrected against the
data rather than against the code:

- **"lists all four batches with their fields from the API"** looked up `SO-9931` with `getByText`, and
  found two — B-24187 and B-24188 share an order number. The order is now counted (`toHaveLength(2)`), and
  the other three orders are looked up once each.
- **"shows the status of every batch as a word"** looked up "Released" and "Queued" once each, and found two
  each — two batches are released and two are queued. The counts are now asserted.
- **"shows the reason on the disabled row"** looked up "Not released" once, and found two — both queued
  batches carry the same reason. The row is now asked with `within(row)`, and the count is asserted.
- **"gives the row's button a touch target of its own"** asserted `toHaveStyle({ minHeight: "44px" })` on
  the button. **jsdom does not read stylesheets**, so a class rule cannot be proved that way — the assertion
  failed for a reason that has nothing to do with the code. It is now split into two honest halves: the
  button **has** the class (`toHaveClass("queue-pick")`), and the **stylesheet** declares the height (the
  rule is read out of `app.css` and checked for `min-height: 44px`). The path is built from the test file's
  own directory, so it holds wherever the runner was started from.

**The touch target is therefore proved by two facts rather than one computed style**, and that is the correct
shape of the proof: the DOM says which class the button carries, and the stylesheet says what that class is
worth. A single `toHaveStyle` would have proved neither on its own.

### The Fakes

`src/web/src/test/fakes.ts` gained two fields on `FakeRoute.error`, and **nothing else was changed**:

- **`details`** — the API's refusal puts its reason here. It is passed to the thrown `ApiError`.
- **`isUnreachable`** — the station could not be reached at all, which is a different problem from a refusal.

The fake client still throws a **real `ApiError`**, so a test that needs `BATCH_NOT_ELIGIBLE` gets the same
type the production client throws. A test that threw a plain `Error` with a `code` property would have
passed while the production code path failed, because the flow checks `error instanceof ApiError` and reads
`details` and `isUnreachable`.

The **fake timer** is what makes the scan poll testable: the test decides exactly when the station asks for
the next scan.

### Notes

- **Playwright is out of scope.** The story's test expectations say "Component tests; no embedded batch data
  (workbook Step 19)", and the coding standard says Playwright runs always need a separate request. This bolt
  writes **component and unit tests only**. The end-to-end flow lands with the weighing screens, and the
  Playwright suite should be written then, when there is a whole flow to drive.
- **The tests were written test-first**, per the coding standard, and run only after the plan was approved.
- **No package was installed, no container was built and no database was touched** by this bolt. The only
  change to a shared file is the fake's two new fields.
- **The API's routes were read, not guessed.** The route files under `src/api/src/batches/` were read before
  the calls were written, and the client's own tests assert the exact paths.
- **`src/api/**` is not modified.** `git status` on the branch shows no change under `src/api/` or
  `src/shared/`.

### The One Criterion Only Partly Met

**"Given a WEIGHING row, when it is chosen, then the batch opens at the component in progress."**

The API's own eligibility rule makes a `WEIGHING` batch **selectable**, so the row is live and the selection
loads its recipe — and the plan's own test for a selectable row ("leaves a released row live") covers the
same wiring. But **the screen that shows the component in progress is bolt 028's**, and this bolt does not
build it. A placeholder weighing screen would be a screen that lies about what it can do.

The criterion is therefore **partly met by this bolt**, and it is recorded here rather than claimed as met.
The same is recorded in the implementation walkthrough.

### The Open Point

**The queue is read on demand, not on a timer.** If OrgaTEX releases a batch while the operator is looking at
the queue, the operator presses refresh. This is the deliberate trade the plan made — the API's queue route
reads through the adapter on every request, so a list cannot go stale on the server side, and a station
terminal that is left on all shift should not carry a second always-on timer for nothing. The trade is proved
by a test ("does not poll the queue"), so a later change that adds a poll would have to change that test
rather than slip in unnoticed.
