---
stage: implement
bolt: 021-weighingms-weighing-station-ui
created: 2026-12-04T10:55:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 021: the batch queue screen)

### Summary

Bolt 021 is the **second UI bolt** of the WeighingMS project. Bolt 019 gave `src/web` an application: a
frame for the station, a status strip, a sign-in screen and a guard. **This bolt builds the first
weighing screen the operator works in** — the batch queue, the list of work.

One story: **003-batch-queue-screen**. The operator opens the station and sees the batches OrgaTEX
knows about. Some of them may be started and some may not, and a row that may not be started is
**disabled, with the reason written on the row** — "Not released", "Already weighed", "Cancelled". A
row that may be started is touched, or its card is scanned, and the batch's recipe loads and the
operator is handed on to the weighing screen.

The bolt adds **five source files** to `src/web` and modifies **six**. **No API change, no shared-type
change, no database, no new package.** Every route the UI calls already existed and was read from the
route files rather than guessed.

The two things worth a reviewer's attention are the **routing widening** in `App.tsx` (additive, and
bolt 019's own `App.test.tsx` still passes unchanged — that is the proof) and the **one criterion
this bolt only partly meets**, which is called out rather than half-built: *"the batch opens at the
component in progress"*. The selection and the resume are wired; the screen that shows the component
in progress is bolt 028's.

### The Layout

| File | What it holds |
|---|---|
| `src/api/batch-queue.ts` | The types of `GET /batches` and the selection routes, and the four calls. |
| `src/features/batch-queue/BatchQueueScreen.tsx` | The screen: the scan prompt, the table, the empty, error and refresh states. |
| `src/features/batch-queue/BatchQueueTable.tsx` | The table and its rows. |
| `src/features/batch-queue/use-batch-queue.ts` | The screen's logic: the read, the choice, the scan poll and the failures. |
| `src/features/batch-queue/queue-status.ts` | The mapping from the outside system's status onto the text table's word. |
| `src/App.tsx` (modified) | The routing, widened additively; the client and the screen switcher published to the screens. |
| `src/session/session-context.tsx` (modified) | `setBatch`, added beside the three values the context already carried. |
| `src/text/locales/en.ts` (modified) | The `queue` group and the two new error messages. |
| `src/styles/app.css` (modified) | The queue panel, the table, the status tag and the row. |
| `src/main.tsx` (modified) | The route table, with the queue as the screen the operator arrives at. |

### The API Calls, and What Each One Is For

Every route below was read in `src/api/src/batches/` and in `src/api/src/app.ts`. Nothing was guessed.

| Method | Path | What it does | Called by |
|---|---|---|---|
| GET | `/batches` | → `{ batches: BatchQueueEntry[] }`; `503` when the outside system cannot be reached | `use-batch-queue.ts` (the read) |
| POST | `/batches/select` | `{ batchId }` → `{ batch, recipe, selectedAt, recipeLoadedInMs }`; `404` for an unknown batch, `409 BATCH_NOT_ELIGIBLE` for one that may not be started | `use-batch-queue.ts` (a touched row) |
| POST | `/batches/select/scan` | `{ code }` → the same body; the same failures | `use-batch-queue.ts` (a scanned card) |
| GET | `/scanner/scans` | → `{ scans, failures }` | `use-batch-queue.ts` (the scan poll) |

`BatchQueueEntry` is `{ batchId, orderNumber, machine, fabricDescription, shade, componentCount,
status, selectable, reason? }`, exactly as `batch-queue-service.ts` sends it.

### The Screen Decides Nothing About the Work

This is the bolt's central design point, and it is worth stating plainly because the screen *looks*
like it is deciding something.

**The UI never looks at `status` to decide whether a row may be touched.** It looks at the API's
`selectable` flag. The reason on a disabled row is the API's own `reason` string, shown as it came —
the UI does not re-word it, because the API and the UI would then disagree about what a `QUEUED`
batch is waiting for.

**The eligibility rule stays where it belongs.** `batch-eligibility.ts` is a pure function over the
outside system's status, and it already exists on the server. Re-implementing it in the UI would give
the station two rules that could drift, and it would put the rule in the one place with no tests
against the real outside system.

**The one thing the UI decides is what to do when the API says a row is not selectable and sends no
reason.** That cannot happen — the API's eligibility rule always produces one — so the screen shows
no reason rather than inventing one.

### The Reason Is on the Row, in Words

The story's UI/UX impact says "non-ready rows disabled with a reason", and the reason is written on
the row rather than in a tooltip.

**A tooltip would not do.** A `title` attribute is invisible until a mouse is put over it, and this
is a 15-inch touch terminal with a gloved operator. The reason is real text in the status column,
under the status tag, so it is read by a screen reader and seen by an operator who cannot distinguish
the row's colour.

**A disabled row is a real `<button disabled>`,** not a `div` with a click handler. It is announced as
unavailable, it cannot be activated by touch, and it cannot be activated by keyboard.

**A disabled row keeps its height.** A row that collapsed when it was disabled would move every row
below it, which is the last thing a shop-floor screen should do.

### The Status Tag Shows the Table's Word, Not the API's Spelling

The API sends the status as the outside system spells it (`QUEUED`, `RELEASED`, `WEIGHING`,
`WEIGHED`). That spelling cannot be translated, so it is not what the operator reads: the station
shows the text table's own word for each status it knows.

This is **the same decision bolt 019 took with the device labels** — the API sent "Scale 3 kg" and the
strip showed the table's own name, because a label that comes from the server is a string a French
station cannot translate. The **id** is the stable contract; the **word** is presentation.

**A status the table does not know is shown as the outside system spelled it.** The outside system's
vocabulary is not closed (`OrgatexBatchStatus` is `"QUEUED" | "RELEASED" | "WEIGHING" | "WEIGHED" |
(string & {})`), and an operator has to be told what the outside system actually said even when the
station has no word of its own for it. `queue-status.ts` returns no key for such a status, and the
row falls back to the API's own spelling.

### The Scan: Two Ways In

**The scanner route is behind the session guard, and that is fine here.** Bolt 019's badge prompt had
to work around this — it is shown exactly when there is *no* session, so it needed a port and an
honest "the reader is not working" message. The queue screen has the opposite situation: it is only
shown to a **signed-in** operator, so the UI holds a token and `GET /scanner/scans` answers.
**No port is needed here**, and the screen calls the scan route directly through bolt 019's
`readScans` helper.

**Only a batch card is a batch card.** The poll takes the `BATCH_CARD` scans and ignores the others:
a dyestuff barcode or a container tag is another unit's business, and taking one as a batch would
select the wrong work.

**A refused scan is told to the operator.** `POST /batches/select/scan` answers `404` for a code
that names no batch and `409` for a batch that may not be started, with the reason in
`error.details.reason`. The screen shows that reason — which is the same wording the disabled row
carries, because both come from the server's one rule.

**The poll interval is two seconds**, the same cadence as the badge prompt and the status strip. The
timer is injected, so the test fires the poll by hand: **no test waits, and no test can be flaky.**

### The Queue Does Not Poll

The API's queue route reads through the OrgaTEX adapter **on every request** and holds nothing, so a
list can never go stale on the server side. The UI therefore **does not poll the queue**: it reads
once when the screen opens and again when the operator asks for a refresh.

A station terminal is left on all shift. A second always-on timer on it is a cost for no gain, and
the API's own answer is fresh by construction. If OrgaTEX releases a batch while the operator is
looking at the queue, the operator presses refresh.

**The scanner is polled**, because a card is read at the device and the station has to ask for it.

### The Error State Leaves No Stale Rows

The story's edge case: "API unavailable → Error state, no stale rows". The API's own queue service
says the same thing: "the operator sees an error, not an empty list that looks like there is no
work."

**A failed read clears the rows.** A list of batches the outside system may have released, cancelled
or re-sequenced since is a lie, and the operator might touch a row that no longer exists. So the
read's failure empties the table and shows the error.

### The Routing, Widened Additively

Bolt 019's `App` took a `routes` prop — a `Record<string, ReactNode>` — and rendered the **first**
entry. That is enough for a placeholder and not enough for a flow: the queue screen has to be able to
say "now show the weighing screen".

**The widening, in full:**

- `routes` **stays**, with the same meaning. Bolt 019's `App.test.tsx` passes **unchanged**, and that
  is the proof that the widening was additive and not a replacement.
- `initialScreen?: string` — the screen to show first, by name. When it is not given, the app shows
  the first route, exactly as before.
- `onScreenChange?: (screen: string) => void` — called when a screen asks for another one.
- **`useScreenSwitcher()`** — how a screen asks. The queue screen asks for `"weigh"` by name and does
  not know how the app is put together.
- **`useStationClient()`** — the API client, published through a context. The route table holds
  *elements*, so a screen cannot be handed the client as a prop when the table is built; publishing
  the client lets the table stay a table of elements.

**`SessionContextValue.setBatch` was added beside the three values it already carried**, so the queue
screen can put the chosen batch into the session and the header shows it. The three existing values
mean exactly what they meant before.

No existing prop was repurposed and no existing field was renamed. This is the project's
"widen a dependency's port additively" rule applied to the app's own routing.

### The Text Table

Every new string went into `src/web/src/text/locales/en.ts` under a new `queue` group, and is
referenced by key. The group holds the title, the two scan-prompt lines, the table's caption, the
seven column names, the four status words, the empty state and the refresh key. Two error messages
were added to `errors`: `queueUnavailable` and `selectionFailed`.

**The status words are the interesting case**, for the reason given above. The API's status string
cannot be translated, so the table's own words are what the operator reads.

**The rule is proved, not asserted.** Bolt 019's `no-literals.test.ts` walks the source of every file
under `api/`, `features/`, `session/` and `text/`, strips the comments, pulls out every string
literal and fails when it finds one that could reach the operator's eyes and is not a table lookup.

**It caught this bolt's own new strings**, and every one of them was a technical string — a CSS
class, an outside system's status, a scan outcome's name, a case identifier in the code. They were
added to the allow-list with the reason why, in the same shape as bolt 019's entries: an API route, a
storage key, an error code, a CSS class. **None of them is a word the operator reads.** No exception
was added for an operator-visible word.

### Accessibility

- **A disabled row is a real `<button disabled>`** — announced as unavailable, not activatable.
- **The reason is real text**, not a `title` and not a tooltip.
- **The status tag carries the status as a word**, so the state is not colour-only. The "now" state
  (`WEIGHING`) is amber, and the word is there too.
- **The queue is a real `<table>`** with a `<caption>` and `<th scope="col">` on every column, so the
  rows are navigable by a screen reader. The caption is kept for the screen reader alone
  (`.visually-hidden`), because the screen's heading already says what the table is.
- **The error is `role="alert"`** and the empty state is `role="status"`.
- **The scan prompt's beam is `aria-hidden`**, as it is on the sign-in screen: it is decoration, and
  the prompt's words say what it is for.
- **The row's button is at least 44 px high** and the whole row is the touch target, not just the
  word in it.

### The Touch Target Rule

NFR-07 asks for at least 15 mm. Bolt 019's keypad is at least 78 px high and the mockup's action
keys are 62 px. **A batch row is a touch target too**: the row's button is at least 44 px high, which
is the accepted minimum for a pointer target, and the row's padding gives it more in practice.

**No new colour token was introduced.** The status tag's amber is the existing `--warn`, the muted
grey is `--hmi-muted`, and everything else comes from the mockup's own tokens, which bolt 019 already
copied into `app.css`.

### What Was Not Built

Deliberately out of scope, per the plan:

- **The weighing screen** and everything in it — the recipe rail, the live readout, the band bar, the
  status messages, the action keys and the overshoot panel. Bolts 028 and 029.
- **The completion screen, the ticket and the review of a completed batch** — bolt 030.
- **The error and degraded states as a screen of their own, and the accessibility pass** — bolt 031.
- **Filtering and search** — the story's own out-of-scope list.
- **Playwright end-to-end tests.** They need the operator's approval and the whole flow, which lands
  later.

### The One Criterion Only Partly Met

**"Given a WEIGHING row, when it is chosen, then the batch opens at the component in progress."**

The API's own eligibility rule makes a `WEIGHING` batch **selectable**, so the row is live and the
selection loads its recipe. The weighing session — bolt 020, which has landed — owns "the component
in progress": `POST /weighing-session/sessions` answers with `{ session, active, suggested }`, and an
open session for the batch is returned exactly as it is.

**What this bolt wires** is the selection and the handover to the weighing screen. **What it does not
build** is the screen that shows the component in progress — that is bolt 028's, and a placeholder
would be a screen that lies about what it can do.

The criterion is therefore **partly met by this bolt** and it is called out in the test walkthrough
rather than claimed as met.

### The Boundary Kept

- **`src/api/**` is not touched.** No route was added, widened or changed. The UI only reads.
- **`src/shared/**` is not touched.** The queue carries no weights.
- **`memory-bank/**/unit-brief.md` and `requirements.md` are not touched.** They are shared with the
  other bolts in the unit and are written after the merge.
- **Bolt 019's components are not changed.** The header, the strip, the sign-in screen and the keypad
  are as they were. The queue screen puts the selection into the session, and the header reads the
  session.
- **The UI decides nothing.** The only thing it decides is when to ask again, which is a display
  cadence rather than a business rule.
