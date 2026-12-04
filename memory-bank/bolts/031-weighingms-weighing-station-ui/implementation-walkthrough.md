---
stage: implement
bolt: 031-weighingms-weighing-station-ui
created: 2026-12-04T16:25:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 031: the error and degraded states, and the accessibility pass)

### Summary

Bolt 031 is the **seventh UI bolt** of the WeighingMS project. Bolts 019 and 021 gave `src/web` an
application, a sign-in screen and the batch queue; bolts 028 and 029 are building the weighing screen
and the recipe rail beside it. **This bolt builds the part of the station that shows up when something
is wrong** — and the pass that makes the station operable with gloves and legible without colour.

Two stories: **012-error-and-degraded-states** and **014-accessibility-touch-and-strings**.

The bolt adds **eleven source files** to `src/web` and modifies **three**. **No API change, no
shared-type change, no database, no new package.** Every route the UI calls already existed and was
read from the route files rather than guessed.

The three things worth a reviewer's attention are the **banner stack's composition rule** (every
failure is kept, because the story's edge case is several failures at once), the **touch-target rule**
(15 mm stated as a physical length, with the assumptions written down rather than assumed), and the
**reduced-motion seam** (jsdom cannot evaluate `@media`, so the rule is asked for through an injected
reader).

### The Layout

| File | What it holds |
|---|---|
| `src/api/device-failures.ts` | The types and the calls for the failure-facing routes: the scale's status, the confirmation gate, the write-back's pending list and its retry, the ticket's print and its retry. |
| `src/features/errors/banner-model.ts` | What a banner is, the eight kinds, the three severities, and the composition rule. |
| `src/features/errors/degraded-states.ts` | The mapping from the API's answers onto banners, and the composition of several sources into one stack. |
| `src/features/errors/use-degraded-states.ts` | The hook that holds the failure states and the retries, with the poll on an injected timer. |
| `src/features/errors/FailureBanners.tsx` | The stack itself: every banner, in order, with its severity in words. |
| `src/features/errors/ErrorStates.tsx` | The degraded panel, the retry key and the blocked-confirmation panel. |
| `src/features/errors/ErrorStateDemo.tsx` | The development screen that puts every banner up at once. |
| `src/features/accessibility/touch-target.ts` | The 15 mm rule, computed from the CSS reference pixel. |
| `src/features/accessibility/reduced-motion.ts` | The seam: the reader that answers whether less motion was asked for. |
| `src/features/accessibility/use-reduced-motion.ts` | The hook over the seam. |
| `src/features/accessibility/Readout.tsx` | The weight readout, in the mockup's three cells. |
| `src/features/accessibility/ChemicalRow.tsx` | One chemical's row: the name wraps, the quantity does not hide. |
| `src/text/locales/en.ts` (modified) | The `errors` group grows, and the `readout` and `chemical` groups are new. |
| `src/styles/app.css` (modified) | The touch-target rule, the banner stack, the degraded panel, the readout, the chemical row, and the reduced-motion overrides. |
| `src/text/no-literals.test.ts` (modified) | The allow-list grows with this bolt's technical strings. |

### The API Calls, and What Each One Is For

Every route below was read in `src/api/src/scales/`, `src/api/src/writeback/`, `src/api/src/tickets/`
and `src/api/src/devices/`. Nothing was guessed.

| Method | Path | What it answers | Called by |
|---|---|---|---|
| GET | `/scales/:scaleId/status` | → `{ scaleId, isConnected, calibrationDueDate, isCalibrationDue, isAvailable, isStable }` | `use-degraded-states.ts` (the poll) |
| GET | `/scales/:scaleId/confirmation-gate` | → `{ scaleId, canConfirm, reasons, message }` | `use-degraded-states.ts` (the poll) |
| POST | `/scales/:scaleId/confirmation-attempt` | the same body; writes the calibration-block audit | `use-degraded-states.ts` (the OK key) |
| GET | `/writeback/pending` | → `{ pending: [{ batchId, state, confirmedAt, idempotencyKey, failureReason }] }` | `use-degraded-states.ts` (the write-back read) |
| POST | `/writeback/batches/:batchId/retry` | → `{ batchId, state, confirmedAt, idempotencyKey, failureReason }`; `404 WRITEBACK_NOT_PENDING` | `use-degraded-states.ts` (the retry) |
| POST | `/tickets/print` | → `{ batchId, state, idempotencyKey, isReprint, ticket, … }` | `use-degraded-states.ts` (the print) |
| POST | `/tickets/:batchId/retry` | the same body; `404 PRINT_JOB_NOT_FOUND` | `use-degraded-states.ts` (the retry) |

**The status route answers even for a scale that is not connected** — that is how the station learns a
scale is down — so "the scale is unavailable" is a *read*, not a failed call. The distinction matters
and the code keeps it: `scaleBanners` turns an unavailable status into a banner, and the failed call
path is a separate thing.

**The gate names every reason, not only the first.** `evaluateConfirmationGate` in
`src/api/src/scales/confirmation-gate.ts` pushes each reason it finds and joins their messages. The UI
shows them all, and the API's own message is carried as the banner's reason rather than re-worded —
the same decision bolt 021 took with a batch's refusal reason.

### PENDING and FAILED Are Outcomes, Not Errors

This is the point the story turns on, and it is worth stating plainly because it looks like an error
and is not one.

**A write-back that could not be made is answered with `200` and `state: "PENDING"`.** The request
was valid, the weighing happened, and the posting is waiting for the outside system. **A print that
failed is answered with `200` and `state: "FAILED"`.** The request was valid, the job was kept, and the
operator can retry it.

So in both cases **the batch stays weighed**, and the UI never rewrites a status to make the banner
look consistent. The severity carries the difference instead: a pending write-back is `pending` — the
work is done and is waiting — and a failed print is `advisory` — the weighing went on and the ticket
did not print.

**A screen that treated either as a failure would show a red banner for a batch that is perfectly
fine**, and the operator would stop work that should have carried on.

### The Banner Stack: Every Failure, None Hidden

The story's edge case is the reason the module exists: *"Several failures at once → All are shown,
none hides another."*

**There is no "worst failure".** Every failure gets its own banner. The stack renders **every**
banner it is given: no "and two more", no collapse, no single "something went wrong". An operator who
fixes the scale has to be able to see that the printer was down as well, without pressing anything.

**The composition rule is one function, and it is total.** `composeFailureBanners` flattens the
sources, keeps one banner per kind, and orders the stack by **severity and then by kind**. A banner
with an unknown kind or severity sorts last rather than disappearing — a failure that cannot be
classified is still shown.

**The order is fixed so the stack does not shuffle** when a banner comes and goes. An operator who has
learned "the scale's banner is first" is not re-reading the stack every time.

**The severity is never colour-only.** Each banner carries the severity's own **word** — "Blocked",
"Degraded", "Pending" — beside its title, and the marker beside the title differs in **shape** per
severity: a solid bar for a blocking failure, a ring for an advisory one and a dashed rule for a
pending one. The stack can be read in greyscale, which the unit brief asks for.

**The blocking banners are `role="alert"`** and the advisory ones are `role="status"`, so a screen
reader says the thing that stops the work first. The stack is a `<ul>`, so the screen reader also
says **how many** failures there are.

### The Degraded Panel Is Derived From the Banners

The story's user story is "So that I know what is wrong **and what I can still do**." That second half
is the part a failure banner usually leaves out, and it is the part that keeps the operator working:
the scale is down, but the queue, the scanner and the printer still work.

**Each kind declares what it stops and what it leaves alone**, and the panel is built from those
declarations — so the panel **cannot drift away from the banners**, and a test can assert that the two
agree.

**A part is broken when *any* banner says it is broken.** Two banners that between them stop
everything leave nothing working, and the panel says so rather than claiming the operator can carry
on.

### The Touch Target Rule: 15 mm, Computed

NFR-07 asks for at least 15 mm on a touchscreen used with gloves. **15 mm is a physical measurement
and CSS does not know about glass.** CSS knows about CSS pixels, and the CSS specification defines the
reference pixel as **1/96 of an inch**:

```text
15 mm = 15 / 25.4 inch = 0.5905511811 inch
     = 0.5905511811 × 96 px
     = 56.692913386 px
```

**The rule is therefore 57 px, rounded up.** A target that is 56.69 px long satisfies the rule in
mathematics and fails it on the shop floor, where a millimetre is a millimetre.

**The stylesheet states the rule in `mm` first, with the pixel value as the fallback**, so the physical
size survives a display whose density is not 96 dpi:

```css
--touch-target-min: 15mm;
--touch-target-px: 57px;
.key { min-height: max(var(--touch-target-min), var(--touch-target-px)); }
```

**The `max()` is the point.** The guarantee is the **larger** of the two, so a browser that understands
`mm` gives at least 15 mm and a browser that does not gives the same physical size through the pixel
route. The rule is stated once, in one place, and every primary action carries the class it is written
against — `.key`, `.queue-pick` and `.banner-retry` — so a component added later inherits it.

**What this cannot cover, stated rather than hidden.** A browser zoomed below 100 %, an OS display
scaling below 1.0, or a display whose density the CSS pixel does not match would all make the physical
target smaller than 15 mm. **No CSS-only rule survives those**, and fixing them would need a JavaScript
measurement of the screen's physical size, which a kiosk terminal cannot be relied on to report. **The
station is expected to run at 100 % zoom**, and that is a configuration fact about the terminal rather
than a rule the UI can enforce.

### Reduced Motion Is Asked For Through a Seam

jsdom does not evaluate `@media`, so **a CSS media query cannot be proved by a component test** — only
by reading the stylesheet's text. A component that decides in JavaScript *can* be proved by a component
test.

**So the rule is asked for, not read from `window` inside a component.** A component asks the reader
whether the operator has asked for less motion; the reader answers. A test hands the reader a
`matchMedia` that says yes or no, and the component's behaviour follows.

**The reader owns the subscription, not the component.** A component that reached for `window.matchMedia`
itself would be reaching past the seam, and a test could not then drive the change. The reader's
`subscribe` returns its own unsubscribe, and the hook's effect only ever calls `setState` from inside
that callback — never synchronously in the effect body, which is both a lint rule and the right shape:
the first answer is read when the state is built, so there is nothing to correct afterwards.

**The stylesheet carries the rule as well.** The scan beam's sweep, the progress fill's transition and
every animation are turned off under the same query, and the sheet is read by the test to prove it.

### What Reduced Motion Does Not Turn Off

**The station's motion is decoration, not information.** The scan beam sweeps, the progress fill slides,
a key's colour changes on hover — none of it carries a fact the operator has to read, so all of it may
go.

**What must stay is every word and every state change.** A banner that appears is still a banner that
appears, and the operator still has to be told which banner it is. So the banner stack's shapes change
but the banners do not go, and the severity's word is still there.

### The Text Table

Every new string went into `src/web/src/text/locales/en.ts` and is referenced by key. The `errors`
group grew the eight banner titles, the eight banner bodies, the three severity words, the degraded
panel's words and the parts it names, the retry key and the confirmation-blocked line. The `readout` and
`chemical` groups are new.

**The rule is proved, not asserted.** Bolt 021's `no-literals.test.ts` walks the source of every file
under `api/`, `features/`, `session/` and `text/`, strips the comments, pulls out every string literal
and fails when it finds one that could reach the operator's eyes and is not a table lookup.

**It caught this bolt's own new strings**, and every one of them was a technical string — a CSS class,
an API failure code, a gate reason, a banner kind, the development screen's own sample answers. They
were added to the allow-list with the reason why, in the same shape as bolts 019 and 021's entries.
**None of them is a word the operator reads.** No exception was added for an operator-visible word.

### Escaping: There Is No `dangerouslySetInnerHTML`

The story asks that API text containing markup is **escaped**, and names the mockup's `innerHTML` row
building as the thing not to port.

**Nothing in this bolt renders a string as markup.** Every value that came from the API — a chemical's
name, a failure's reason, the gate's message — reaches the DOM as a **text child**, which React
escapes. The mockup's row building is not ported; the chemical row is built from React elements.

**A long chemical name wraps rather than hiding the quantity.** The name's cell wraps
(`overflow-wrap: anywhere`) and the quantity sits in its own cell that does not wrap, so the number the
operator has to read is never pushed out of sight by a long name.

### The Readout

The mockup's readout is the source of truth for the weight's size: **52 px** for the live reading. The
stylesheet carries it as `--readout-live-size`, and the component takes the three cells from the
mockup's E7 layout: the live weight, the remaining weight and the target.

**The readout is not colour-only either.** Each cell says what it is — the live cell reads "live" when
the reading is live and says so when it is not — so an operator who cannot distinguish the colours still
knows which number is the one moving.

### The Poll Is on an Injected Timer

A scale can fall quiet between two operator actions, and the operator has to be told within seconds
rather than at the next press of a key. **The poll runs every two seconds**, the same cadence as the
badge prompt and the status strip.

**The timer is injected, so the test fires the read by hand: no test waits, and none of them can be
flaky.** The hook's `refresh` is also exposed, so a screen can ask for a fresh read without waiting.

**A read that fails keeps the last known states.** A scale that has just gone quiet has not yet been
noticed by the station, and a screen that blanked the reading would hide a working scale behind a
failure. The failure is **added to** the stack rather than replacing it: a scale that has gone quiet and
a printer that is down are two facts, and the operator needs both.

### What Was Not Built

Deliberately out of scope, per the stories and the plan:

- **Alert sounds.** The story says so itself.
- **Translations.** The story says so itself. The words are externalised so a translation *can* be added,
  and none was added.
- **The weighing screen's own use of the failure states.** The hook, the stack and the panels are
  built and tested, and the weighing screen (bolt 028) and the completion screen (bolt 030) wire them
  into their own layouts.
- **The malformed-JSON 500.** The API's error handler turns a malformed body into a `500
  INTERNAL_ERROR` on every route, which is a known gap in the API. **It is not fixed here** — that is
  the API's business — but the UI handles a `500` gracefully, falling back to the station's own "the
  station could not complete this" banner rather than showing the operator nothing.
- **Playwright end-to-end tests.** They need the operator's approval and the whole flow, which lands
  later.

### The Boundary Kept

- **`src/api/**` is not touched.** No route was added, widened or changed. The UI only reads.
- **`src/shared/**` is not touched.** The failure states carry no weights.
- **`memory-bank/**/unit-brief.md` and `requirements.md` are not touched.** They are shared with the
  other bolts in the unit and are written after the merge.
- **Bolt 019's and bolt 021's components are not changed.** The header, the strip, the sign-in screen,
  the keypad and the queue are as they were. This bolt adds beside them.
- **The UI decides nothing.** The only things it decides are when to ask again — a display cadence —
  and what to show, which is the API's own answer, shown in the text table's words.
