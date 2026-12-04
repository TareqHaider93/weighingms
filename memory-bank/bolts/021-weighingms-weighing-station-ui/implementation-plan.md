---
stage: plan
bolt: 021-weighingms-weighing-station-ui
created: 2026-12-04T10:05:00Z
---

## Implementation Plan: weighing-station-ui (bolt 021: the batch queue screen)

### Objective

This is the **second UI bolt** of the WeighingMS project. Bolt 019 gave `src/web` an application: a
frame for the station, a status strip, a sign-in screen and a guard. **This bolt builds the first
weighing screen the operator works in** — the batch queue, the list of work.

One story, one job:

**003-batch-queue-screen** (Must) — the operator opens the station and sees the batches OrgaTEX knows
about. Some of them may be started and some may not. A row that may not be started is **disabled,
and the reason is written on the row** — "Not released", "Already weighed", "Cancelled". A row that
may be started is touched, or its card is scanned, and the batch's recipe loads and the weighing
screen opens.

Three rules shape everything below.

- **The screen carries no batch data.** The story's own technical note is: "No `const batches = [...]`
  anywhere in the UI (workbook Step 19)." The rows come from the API and from nowhere else.
- **The eligibility rule is the server's.** `batch-eligibility.ts` is a pure function over the
  outside system's status, and it already exists on the API side. The API decides what may be
  selected and says why not; the UI shows the answer. The UI does **not** re-implement the rule, and
  it does not decide for itself that a `QUEUED` batch is not startable.
- **Every visible string comes from the text table.** The rule is proved by a test that scans the
  source (bolt 019's `no-literals.test.ts`), and the table's type is derived from the English locale,
  so every new word has to be added there.

### The Story in One Line

The operator sees a list of batches. Some are startable, some are not — and a non-startable row is
disabled with the reason shown on it. There is a scan prompt so the operator can scan a batch card to
select a batch.

### The API Contract, Read From the Route Files

Nothing below is guessed. Every route was read in `src/api/src/batches/` and `src/api/src/app.ts`.

| Method | Path | Request | Answer | Read from |
|---|---|---|---|---|
| GET | `/batches` | — | `{ batches: BatchQueueEntry[] }` | `batch-queue-routes.ts`, `batch-queue-service.ts` |
| POST | `/batches/select` | `{ batchId }` | `{ batch, recipe, selectedAt, recipeLoadedInMs }` | `batch-selection-routes.ts`, `batch-selection.ts` |
| POST | `/batches/select/scan` | `{ code }` | `{ batch, recipe, selectedAt, recipeLoadedInMs }` | `batch-selection-routes.ts`, `batch-selection.ts` |
| GET | `/batches/selection` | — | `{ selection, lastScan }` | `batch-selection-routes.ts` |

`BatchQueueEntry` is exactly:

- `batchId: string`
- `orderNumber: string`
- `machine: string`
- `fabricDescription: string`
- `shade: string`
- `componentCount: number`
- `status: string` — the outside system's own status; the vocabulary is **not** closed
  (`"QUEUED" | "RELEASED" | "WEIGHING" | "WEIGHED" | (string & {})`)
- `selectable: boolean` — whether the operator may start this batch
- `reason?: string` — why not, when it cannot be started

**The status codes the selection routes answer with:**

- `404 BATCH_NOT_FOUND` — the id or the scanned code names no batch
- `409 BATCH_NOT_ELIGIBLE` — the batch may not be started; the reason is in `error.details.reason`
- `409 BATCH_ALREADY_SELECTED` — another batch is already open (`batch-selection-errors.ts`)

**The selection answer.** `POST /batches/select` and `POST /batches/select/scan` both answer with the
same body: `{ batch, recipe, selectedAt, recipeLoadedInMs }`, where `batch` is the
`OrgatexBatchSummary` (the same six fields as a queue entry plus `status`) and `recipe` is the
`RecipeView` (`{ batchId, shade, components: [{ chemicalId, name, kind, targetMg, toleranceMg, unit,
sequence, proposedLot }] }`).

**Every one of these routes is behind `requireSession`.** The UI already has a bearer token from the
sign-in, so the client presents it as it does everywhere else.

### What the UI Adds on Top of the API

The API gives a `selectable` flag and a `reason` string. The UI adds three things, and none of them
is a business rule:

1. **The row's own affordance.** A row the operator may not start is rendered as a real, disabled
   `<button>`, so it cannot be touched, and the reason is written next to the status on the row
   itself rather than only in a tooltip. The reason text is the **API's** reason, shown as it came —
   the UI does not re-word it, because the API and the UI would then disagree about what a `QUEUED`
   batch is waiting for.
2. **The scan prompt.** A batch card can be scanned as well as a row touched. The prompt is the
   mockup's E2 element: a scanner beam, "Scan a batch card to begin", and the hint that a row may be
   touched instead.
3. **The row's own status word.** The mockup's table carries a status tag (`WEIGHING`, `QUEUED`). The
   status the API sends is the outside system's own vocabulary and is **not translatable**, so — the
   same decision bolt 019 took with the device labels — the UI maps the *known* statuses onto the text
   table's own words and shows the API's own status as the tag's accessible detail for a status the
   table does not know. This is recorded as a deviation below.

### The Ambiguities, and How They Are Read

Four things in the story and the mockup are not fully pinned down. Each is decided here, once.

**1. Does the queue screen open the weighing screen, or does it only select the batch?**

The story says: "Given a RELEASED row or its scanned card, when it is chosen, **then its recipe loads
and the weighing screen opens**". The weighing screen itself is **bolt 028** (the recipe rail and the
live readout) and later. **This bolt selects the batch and hands the selection on; it does not
render the weighing screen.** The selection route already does the hard part — it loads the recipe
with the selection, all or nothing, inside the recipe budget — so the queue screen's job on a
successful choice is: call `POST /batches/select`, put the selection into the session so the header
shows the batch, and tell the app that the weighing screen should open.

**How the app is told.** Bolt 019 built the app with a `routes` table and a `RouteView` that renders
the **first** entry. That is not enough for a flow: the queue screen has to be able to say "now show
the weighing screen". **This bolt widens the app's routing from a table to a small named-screen
model**, additively — the `routes` prop stays and keeps working exactly as before, and a new optional
`initialScreen` / `onScreenChange` pair is added beside it. The existing `App.test.tsx` keeps
passing unchanged, which is the proof that the widening was additive.

**2. What does "a WEIGHING row opens at the component in progress" mean here?**

FR-44 ("resume an interrupted batch") belongs to the weighing session, which is **bolt 020** and has
landed: `POST /weighing-session/sessions` answers with `{ session, active, suggested }`, and an open
session for the batch is returned exactly as it is — the same body, no second session. So a `WEIGHING`
row is **selectable** (the API's eligibility rule says so) and its selection loads the recipe; the
"component in progress" is then whatever the weighing session says the active component is, and
that screen is bolt 028's. **This bolt does not render the weighing screen, so it does not claim to
resume at a component.** It selects the batch and records the intent to resume, and the recipe it
loads is the batch's recipe. This is recorded as a deviation: the acceptance criterion "the batch
opens at the component in progress" is only **partly** met by this bolt — the selection and the
resume are wired, the screen that shows the component in progress is bolt 028's.

**3. What happens when the API cannot be reached?**

The story's edge case: "API unavailable → Error state, no stale rows". The API's own queue service
says the same thing: "If the outside system cannot be reached the adapter's error is passed on
unchanged: the operator sees an error, not an empty list that looks like there is no work." **So the
screen clears its rows when a read fails** and shows the error. A stale list of batches would be a
lie: the outside system may have released or cancelled one since.

**4. Does the queue poll?**

The API's queue route reads through the OrgaTEX adapter **on every request** and holds nothing, so a
list can never go stale on the server side. The UI therefore **does not poll**. It reads the queue
when the screen opens, and reads it again when the operator asks for a refresh. A poll would be a
cadence, and it would be one more timer to keep alive on a station terminal that is left on all
shift. The **scanner**, on the other hand, is polled — a card scan arrives at the device and the
station has to ask for it.

### The Scan: How a Card Reaches the Queue Screen

The API has two ways in, and both are used:

1. **`POST /batches/select/scan`** — the UI sends the code it read. This is the **manual** path: the
   operator types a code and the screen sends it.
2. **`GET /scanner/scans`** — the station's scan feed. The UI polls it, the way bolt 019's badge
   prompt polls it, and takes the `BATCH_CARD` scans.

**The scanner route is behind the session guard**, and that is fine here: the queue screen is only
shown to a signed-in operator, so the UI has a token and the route answers. This is the difference
from bolt 019's badge prompt, which is shown precisely when there is no session — which is why that
one needed a port and this one does not. **No port is needed here**: the queue screen calls the scan
route directly, through the same `readScans` helper bolt 019 wrote.

**The poll interval is two seconds**, the same cadence as the badge prompt and the status strip. The
timer is injected, so the test fires the poll by hand: **no test waits, and no test can be flaky.**

**A scan that is refused is told to the operator.** The API records the outcome of the last scan
(`GET /batches/selection` carries `lastScan`), and `POST /batches/select/scan` answers `404` for a
code that names no batch and `409` for a batch that may not be started — with the reason in
`error.details.reason`. The screen shows that reason, which is the same wording the disabled row
carries. So a scan of a `QUEUED` card tells the operator "Not released", exactly as the row would.

### The Reason on a Disabled Row

This is the one place the UI's own decision could look like a business rule, so it is worth being
precise about.

**The UI does not compute the reason.** The API sends `selectable: false` **and** `reason: "Not
released"`, and the screen writes that reason on the row. The UI never looks at `status` to decide
whether a row is disabled — it looks at `selectable`. The status is shown as a tag beside the
reason, and that is all it is for.

**The one thing the UI decides is what to do when the API says a row is selectable but sends no
reason.** That cannot happen for a disabled row (the API's eligibility rule always produces one), so
the UI simply shows no reason rather than inventing one.

### The Text Table

Every new string goes into `src/web/src/text/locales/en.ts`, under a new `queue` group, and is
referenced by key. The group:

- `queue.title` — the screen's heading ("Batch queue").
- `queue.scanPrompt`, `queue.scanHint` — the scan prompt's two lines.
- `queue.columns.*` — the seven column names (Batch, Order, Machine, Fabric, Shade, Components,
  Status).
- `queue.status.*` — the four known statuses, as words ("Queued", "Released", "Weighing",
  "Weighed") plus the fallback for a status the table does not know.
- `queue.reasonLabel` — the word that introduces the reason on a row.
- `queue.empty` — what is shown when the outside system knows no batches.
- `queue.loading` — what is shown while the first read is in flight.
- `queue.refresh` — the refresh key.
- `queue.working` — what is shown while a selection is in flight.
- `errors.queueUnavailable`, `errors.selectionFailed` — the two failures the screen can show.

The **status words are the interesting case**, for the reason given in *The API Contract* above: the
API's status string cannot be translated, so the UI maps the four statuses the API is known to use
onto the table's own words, and shows the API's own string for a status the table does not know (a
language cannot be expected to have a word for a state it has never heard of, but the operator still
has to see what the outside system said).

### The Layout, From the Mockup

The mockup's view 1 (`docs/customize-weighing-station.html`, lines 447-484) is the source of truth
for the look:

- A **scan prompt** panel: the dashed border, the scanner beam, the big line and the small line.
- A **batch table**: seven columns (Batch, Order, Machine, Fabric / lot, Shade, Comp., Status), the
  small uppercase column heads, the monospace figures, the hairline row rules and the status tag.
- The **status tag**: a small monospace pill, with the "now" state in amber (the mockup's
  `WEIGHING`) and the others in the muted colour.

The CSS is added to `src/web/src/styles/app.css` beside the sign-in screen's, using the same tokens
the mockup defines. **No new colour token is introduced.** The tag's amber is the existing `--warn`
and the muted grey is `--hmi-muted`.

**The reason is written on the row**, in the status column, under the status tag: the row's own
reason, in the muted colour, so a disabled row reads as "WEIGHED — Already weighed" without the
operator having to touch anything.

### The Touch Target Rule

NFR-07 asks for at least 15 mm, and bolt 019's keypad is at least 78 px high. **A batch row is a
touch target too**: the row's button is at least 56 px high (the mockup's row height is 12 px of
padding around a 13.5 px line, and the sign-in screen's action keys are 62 px), and the whole row is
clickable, not just its text. A disabled row's button keeps the same height — a row that collapses
when it is disabled would move every row below it, which is the last thing a shop-floor screen
should do.

### Accessibility

- **A disabled row is a real `<button disabled>`.** It is not a `<div>` with a click handler, so it is
  announced as unavailable and it cannot be activated by keyboard or by touch.
- **The reason is real text on the row**, not a `title` attribute and not a tooltip, so it is read by
  a screen reader and it is visible to an operator who cannot see the colour.
- **The status tag carries the status as text**, so the state is not colour-only.
- **The queue is a real `<table>`** with a caption and column headers, so the rows are navigable by
  a screen reader.
- **The error is `role="alert"`** and the empty state is `role="status"`.
- **The scan prompt's beam is `aria-hidden`**, as it is on the sign-in screen: it is decoration, and
  the prompt's words say what it is for.

### The App's Routing, Widened Additively

Bolt 019's `App` takes a `routes` prop — a `Record<string, ReactNode>` — and renders the first entry.
That is enough for a placeholder and not enough for a flow. This bolt widens it, **additively**:

- `routes` stays, with the same meaning, and the existing `App.test.tsx` keeps passing unchanged.
- `initialScreen?: string` — the screen to show first, named by a key of `routes`.
- `onScreenChange?: (screen: string) => void` — called when a screen asks for another one.

**No existing prop is repurposed and no existing field is renamed.** This is the project's
"widen a dependency's port additively" rule applied to the app's own routing.

### Deliverables

**`src/web/src/api/batch-queue.ts`** (new) — the types of `GET /batches` and the selection routes,
and the calls: `readBatchQueue`, `selectBatch`, `selectBatchByCode`. The UI's own copy of the API's
shapes, at the client boundary.

**`src/web/src/features/batch-queue/BatchQueueScreen.tsx`** (new) — the screen: the scan prompt, the
table, the disabled rows with their reasons, the empty, loading and error states.

**`src/web/src/features/batch-queue/BatchQueueTable.tsx`** (new) — the table and its rows.

**`src/web/src/features/batch-queue/use-batch-queue.ts`** (new) — the screen's logic, kept out of the
component: the read, the selection, the scan poll and the failures. All of it is testable without a
DOM.

**`src/web/src/features/batch-queue/queue-status.ts`** (new) — the mapping from the outside system's
status onto the text table's word, and the fallback for a status the table does not know.

**`src/web/src/App.tsx`** (modified) — the routing widened additively.

**`src/web/src/text/locales/en.ts`** (modified) — the `queue` group and the two new error messages.

**`src/web/src/styles/app.css`** (modified) — the queue panel, the table, the tag and the row.

**`src/web/src/test/fakes.ts`** (modified) — nothing, unless a fake is needed that is not there. The
fake API client already records the calls and answers by route.

### Files That Are Not Touched

- **`src/api/**`** — no API change. Every route this bolt needs already exists and was read from the
  route files.
- **`src/shared/**`** — no shared type is needed. The queue carries no weights.
- **`memory-bank/**/unit-brief.md` and `requirements.md`** — shared with the other bolts; they are
  written after the merge.
- **Bolt 019's components** — the header, the strip, the sign-in screen and the keypad are not
  changed. The queue screen puts the selection into the session, and the header reads the session.
- **The weighing screen** — bolt 028's. This bolt selects the batch and hands the selection on.

### Dependencies

- **017-batch-and-recipe** — the queue service, the eligibility rule and the queue route. Required
  by the bolt's frontmatter and satisfied.
- **018-batch-and-recipe** — the selection routes and the selection service. Required and satisfied.
- **019-weighingms-weighing-station-ui** — the shell, the text table, the session store and the
  guard. Required and satisfied.
- **020-weighing-session** — the weighing session's start route, for the resume. Required and
  satisfied.
- **No new unit, no new package.** Nothing is installed by this bolt.

### Acceptance Criteria

Story 003 — batch queue screen:

- [ ] The four seed batches are listed with their fields from the API, and the screen carries **no**
      batch data of its own
- [ ] A `QUEUED` row is disabled and shows "Not released"
- [ ] A `RELEASED` row, touched, loads the recipe and the weighing screen opens
- [ ] A scanned card selects the batch and loads the recipe
- [ ] A `WEIGHING` row is selectable and opens the batch for resume
- [ ] The API being unavailable shows an error and **no stale rows**
- [ ] Every visible string comes from the text table — proved by the source-scanning rule

Whole bolt:

- [ ] Type check, lint and format check clean
- [ ] The whole repository's test suite passes
- [ ] The API is not modified
- [ ] The three stage artifacts exist and describe what was built

### Technical Approach

- **Test-first**, per the coding standard: the logic (the status mapping, the queue read, the
  selection, the scan poll) gets its tests before its code; the component tests follow.
- **The API client is the only place that knows the URLs.** The components deal in typed values.
- **No `Date.now()` and no `sleep`.** The scan poll runs on an injected timer and the test fires it
  by hand.
- **No weights appear in this bolt.** The queue carries ids, names, counts and states.
- **Escape all text from the API.** React escapes by default; the UI uses no
  `dangerouslySetInnerHTML`, and the lint rule for it is already in place.
- **The API's status string is not rendered as the tag's word** where the table knows a better one,
  for the same reason bolt 019 did not render the device labels.

### Commands That Need Approval

1 - **Vitest unit and component tests**: covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**

### Risks and Open Points

- **The "opens at the component in progress" criterion is only partly met by this bolt.** The
  selection is wired and the weighing session's start route is there to be called, but the screen
  that shows the component in progress is bolt 028's. This is called out rather than half-built: a
  placeholder weighing screen would be a screen that lies about what it can do.
- **The status tag's word is the table's, not the API's.** An operator comparing the queue against
  the outside system's own screen will see "Queued" where OrgaTEX says "QUEUED". That is the price of
  translatable text, and bolt 019 paid the same price for the device labels.
- **The scan poll is a timer on a terminal that is left on all shift.** Two seconds is the cadence
  bolt 019 uses for the badge prompt and the strip, and it is the same cadence the API's own scanner
  route is read at.
- **The queue does not poll.** If OrgaTEX releases a batch while the operator is looking at the
  queue, the operator presses refresh. This is a deliberate trade against a second always-on timer.

### Out of Scope

- **The weighing screen** and everything in it (recipe rail, live readout, band bar, status messages,
  action keys, overshoot panel) — bolts 028 and 029.
- **The completion screen, the ticket and the review of a completed batch** — bolt 030.
- **The error and degraded states as a screen of their own, and the accessibility pass** — bolt 031.
- **Filtering and search** — the story's own out-of-scope list.
- **Playwright end-to-end tests** — they need the operator's approval and the whole flow, which lands
  later.
