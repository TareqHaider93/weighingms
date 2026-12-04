---
stage: plan
bolt: 031-weighingms-weighing-station-ui
created: 2026-12-04T16:10:00Z
---

## Implementation Plan: weighing-station-ui (bolt 031: the error and degraded states, and accessibility, touch and strings)

### Objective

This is the **fourth UI bolt** of the WeighingMS project. Bolt 019 gave `src/web` an application, bolt 021
gave it the batch queue screen, and bolts 028, 029 and 030 will give it the weighing screens and the
completion screen. **This bolt builds the two things every one of those screens needs and none of them
may carry for itself:** the failure states an operator meets when something is down, and the
accessibility rules that make the terminal usable with gloves, at a distance, in a dusty room.

Two stories, two jobs:

**012-error-and-degraded-states** (Must) — the operator sees **clear screens when something is down**, so
they know what is wrong and what they can still do. The scale is disconnected; OrgaTEX is down at
completion; the printer is down; the scale is past calibration; the scanner is down; the recipe will
not load. **Several failures at once → all are shown, none hides another.**

**014-accessibility-touch-and-strings** (Must) — the UI is **usable with gloves, at a distance, in a dusty
room**. Touch targets of at least 15 mm; the weight readout at least the mockup's size; reduced motion
switches the transitions and the scan beam off; text that arrives from an API with markup in it is
**escaped**.

### The Story in One Line Each

- **Error and degraded states:** when something is down, the operator sees what is wrong and what they can
  still do — and when several things are down, they see all of it at once.
- **Accessibility, touch and strings:** the terminal is usable with gloves, at a distance, in a dusty
  room, and it never trusts a string from the API as markup.

### The Rule That Shapes Everything: **the UI renders states, it does not decide them**

The unit brief says it outright: *"Presentation only: every rule is enforced on the server."* That is not
only a boundary; it is also what makes this bolt possible in isolation.

**The API already answers every question this bolt's screens ask.** The scale's status route answers
whether the scale is connected and whether it is past its calibration. The confirmation gate answers
whether a confirmation may go ahead **and names every reason it may not**. The write-back answers
`PENDING` or `CONFIRMED` with the reason it is pending. The print job answers `PRINTED` or `FAILED` with
the reason it failed. The device status strip answers the state of all five devices.

So **no screen in this bolt re-implements a rule.** A screen asks the API, and it renders the answer. Where
the API does not answer — "is the recipe loadable right now?" — the UI does not guess either; it reports
the failure it was given.

### The API Contract, Read From the Route Files

Nothing below is guessed. Every route was read in `src/api/src/` before a line of UI was written.

**The error wire format** (`src/api/src/errors/error-handler.ts`):

```json
{ "error": { "code": "SCALE_UNAVAILABLE", "message": "The scale is not available", "details": { "reason": "..." } } }
```

One handler turns everything into that shape. **An `AppError` keeps its code and its status; anything else
becomes a generic 500** with the code `INTERNAL_ERROR`, so internal details never reach the client.

**The known gap, which this bolt must survive.** A malformed JSON body currently yields **500 on every
route**: Express 5's `SyntaxError` is not an `AppError`, so the handler turns it into `INTERNAL_ERROR`.
That gap is recorded for a future bolt and **is not fixed here**. What this bolt *must* do is handle a
**500** gracefully, because that is what the UI actually receives. The UI therefore never trusts the code
alone: an unrecognised code and a 500 both fall back to the same "the station could not complete this"
message, and neither of them crashes a screen.

**The routes this bolt's screens call:**

| Method | Path | Answer | Failure |
|---|---|---|---|
| GET | `/scales/:scaleId/status` | `{ scaleId, isConnected, calibrationDueDate, isCalibrationDue, isAvailable, isStable }` | `503 SCALE_UNAVAILABLE` |
| GET | `/scales/:scaleId/confirmation-gate` | `{ scaleId, canConfirm, reasons[], message, scaleName? }` | `503 SCALE_UNAVAILABLE` |
| POST | `/scales/:scaleId/confirmation-attempt` | the same body | `503 SCALE_UNAVAILABLE` |
| GET | `/devices/status` | `{ devices[], orgatexLinkAt, readAt }` | — |
| GET | `/writeback/pending` | `{ pending[] }` | — |
| POST | `/writeback/batches/:batchId/retry` | `{ batchId, state, confirmedAt, idempotencyKey, failureReason? }` | `404 WRITEBACK_NOT_PENDING` |
| POST | `/tickets/print` | `{ batchId, state, idempotencyKey, isReprint, printerJobId?, printedAt?, failureReason?, ticket }` | `503 PRINTER_UNAVAILABLE` |
| POST | `/tickets/:batchId/retry` | the same body | `404 PRINT_JOB_NOT_FOUND` |
| GET | `/scanner/scans` | `{ scans[], failures[] }` | — |
| GET | `/batches/selection` | `{ selection, lastScan }` | `503 ORGTEX_UNAVAILABLE` |

**The status codes that matter here:**

- `503 SCALE_UNAVAILABLE` — the scale could not be reached. A device-side problem.
- `503 PRINTER_UNAVAILABLE` — the printer could not be reached. The `details.status` detail says whether
  the printer said so itself (503) or the station could not reach it at all (absent).
- `503 ORGTEX_UNAVAILABLE` — the outside system could not be reached.
- `502 SCALE_RESPONSE_INVALID` / `PRINTER_RESPONSE_INVALID` / `ORGTEX_RESPONSE_INVALID` — the device
  answered with something unusable. **A different problem from "down"**, and the UI says so.
- `503 SCANNER_UNAVAILABLE` — the scanner could not be reached.
- `422 SCAN_CODE_UNKNOWN` — the scan could not be read.
- `404 WRITEBACK_NOT_PENDING` — there is nothing to retry (the operator pressed Retry on a batch that is
  not pending).
- `404 PRINT_JOB_NOT_FOUND` — there is no print job to retry.
- `500 INTERNAL_ERROR` — anything the station did not anticipate, **including a malformed JSON body**.

**The confirmation gate is the API's, and it is complete.** `evaluateConfirmationGate` reports **every**
reason, not only the first: `READING_NOT_STABLE`, `SCALE_UNAVAILABLE`, `SCALE_OUT_OF_CALIBRATION`,
`READING_NOT_ACCEPTABLE`. The gate's own message is the concatenation of the reasons' messages. **The UI
shows the reasons it is given, as reasons, and does not re-word them** — the same decision bolt 021 took
with the batch's refusal reason.

### The Deliverables

**Story 012 — the error and degraded states.**

1. **`src/web/src/features/errors/banner-model.ts`** (new) — the model of a failure banner. A banner has a
   **kind** (the kind of failure), a **severity** (blocking or advisory), and the **reason** it is shown.
   The kinds are the seven the story names: scale unavailable, calibration blocked, OrgaTEX unavailable or
   pending, printer down, scanner down, recipe load failure, and the station unreachable. **The model is
   a pure function**, so the composition rules are testable without a DOM.

2. **`src/web/src/features/errors/banner-model.test.ts`** (new) — the composition rules.

3. **`src/web/src/features/errors/FailureBanners.tsx`** (new) — the banner stack. **This is the answer to
   the edge case "several failures at once → all are shown, none hides another".** The stack renders
   *every* banner, in a fixed severity order (blocking first), and **never** collapses to a single
   "something went wrong" message.

4. **`src/web/src/features/errors/FailureBanners.test.tsx`** (new) — the component tests.

5. **`src/web/src/features/errors/degraded-states.ts`** (new) — the pure rules that turn the API's answers
   into the banners: `scaleBanners`, `confirmationBanners`, `writebackBanners`, `printBanners`,
   `scannerBanners`, `recipeBanners`. These map the API's codes and states onto banners, and they decide
   nothing the API has not already decided.

6. **`src/web/src/features/errors/degraded-states.test.ts`** (new) — the mapping rules, including the
   "several at once" case.

7. **`src/web/src/api/device-failures.ts`** (new) — the client-side calls and types for the routes above:
   the scale's status, the confirmation gate, the write-back's pending list and its retry, the ticket's
   print and its retry, and the scanner's read. The UI's own copy of the API's shapes, at the client
   boundary.

8. **`src/web/src/api/device-failures.test.ts`** (new) — the exact paths and bodies.

9. **`src/web/src/features/errors/use-degraded-states.ts`** (new) — the hook that holds the failure states
   and the retries, kept out of the components so the logic is testable without a DOM.

10. **`src/web/src/features/errors/use-degraded-states.test.tsx`** (new) — the hook's tests.

11. **`src/web/src/features/errors/ErrorStates.tsx`** (new) — the reusable screen-level blocks: the
    **degraded panel** (the "what you can still do" half of every degraded state), the **retry key**, and
    the **blocked-confirmation panel**.

12. **`src/web/src/features/errors/ErrorStates.test.tsx`** (new) — the component tests.

13. **`src/web/src/features/errors/ErrorStateDemo.tsx`** (new) — **a development-only screen** that puts
    every banner up at once, so the composition and the layout can be seen without unplugging a scale.
    It is **not** in the route table of the shipped app and carries no data of its own: every banner is
    built from the same pure functions the real screens use.

14. **`src/web/src/text/locales/en.ts`** (modified) — the `errors` group grows: the seven banner titles,
    the seven banner bodies, the degraded-panel words, the retry key, and the confirmation-blocked words.

15. **`src/web/src/styles/app.css`** (modified) — the banner stack's styles, in the mockup's own visual
    language.

**Story 014 — accessibility, touch and strings.**

16. **`src/web/src/features/accessibility/touch-target.ts`** (new) — the touch target rule, as a pure
    function. See *The 15 Millimetre Rule* below.

17. **`src/web/src/features/accessibility/touch-target.test.ts`** (new) — the rule's tests.

18. **`src/web/src/features/accessibility/reduced-motion.ts`** (new) — the reduced-motion seam. The rule is
    read through a **seam** so it is testable: `createReducedMotionReader()` reads
    `window.matchMedia("(prefers-reduced-motion: reduce)")`, and a component asks the reader rather than
    touching `window`.

19. **`src/web/src/features/accessibility/reduced-motion.test.ts`** (new) — the seam's tests.

20. **`src/web/src/features/accessibility/use-reduced-motion.ts`** (new) — the hook the components use.

21. **`src/web/src/features/accessibility/use-reduced-motion.test.tsx`** (new) — the hook's tests.

22. **`src/web/src/features/accessibility/Readout.tsx`** (new) — the weight readout, at **the mockup's
    size or larger**. The mockup's live cell is `52px`; the readout here is **not smaller than that**.

23. **`src/web/src/features/accessibility/Readout.test.tsx`** (new) — the readout's tests, including the
    mockup's size.

24. **`src/web/src/features/accessibility/ChemicalRow.tsx`** (new) — **the long chemical name's row**. The
    story's edge case: "very long chemical names wrap without hiding the quantity". The name wraps; the
    quantity never does.

25. **`src/web/src/features/accessibility/ChemicalRow.test.tsx`** (new) — the row's tests.

26. **`src/web/src/styles/app.css`** (modified) — the touch target rule as a CSS custom property, the
    readout's size, the wrapping row, and the reduced-motion rules.

27. **`src/web/src/text/no-literals.test.ts`** (modified) — the allow-list grows with this bolt's technical
    strings, in the same shape and with the same discipline as bolts 019 and 021.

**Not touched:** `src/api/**` and `src/shared/**` (this bolt reads the API and changes nothing in it),
`memory-bank/**/unit-brief.md` and `requirements.md` (shared with the other bolts in the unit), and
bolts 019/021's components (the header, the strip, the sign-in screen, the keypad and the queue screen
stay as they are).

### The 15 Millimetre Rule

This is the part of the story that needs arithmetic rather than a number, so it is worth being precise.

**15 mm is a physical measurement.** CSS does not know about millimetres of glass; it knows about CSS
pixels. A CSS pixel is defined as **1/96 of an inch**, so 15 mm is a computable length:

```
15 mm = 15 / 25.4 inch = 0.5905511811 inch
      = 0.5905511811 × 96 px
      = 56.692913386 px
```

**So 15 mm is 56.69 CSS px.** The rule is therefore stated as **`min-height: 57px`** (rounded **up**, never
down) on the primary action keys, and the same on the minimum width where the key's shape allows it.

**The assumptions, stated plainly, because they are assumptions:**

1. **The CSS reference pixel is the physical one.** The 96 dpi figure is the CSS specification's own
   definition of the reference pixel, so 1 CSS px = 1/96 inch *by definition*, whatever the display's
   actual density. On a display that is not 96 dpi the physical size differs, and **no CSS-only rule can
   fix that** — the fix would be a JavaScript measurement of the screen's physical size, which the terminal
   cannot be relied on to report.
2. **The terminal is not scaled.** A browser zoom of 200 % doubles the CSS pixel's physical size, which only
   makes the target **larger** in millimetres. A zoom *below* 100 % would shrink it, so the terminal's
   kiosk mode is expected to run at 100 % — that is the station's configuration, not the UI's business.
3. **No OS-level display scaling below 1.0** is assumed, for the same reason.

**What makes the guarantee survive those assumptions.** The target is expressed in **`mm` first**, with the
pixel value as the fallback:

```css
--touch-target-min: 15mm;
```

and the rule uses `max()`:

```css
.key { min-height: max(var(--touch-target-min), 57px); }
```

A browser that understands `mm` gives the physical 15 mm exactly; a browser that does not falls back to the
57 px, which is the 15 mm computed above. **The `max()` means the guarantee is the larger of the two, so a
browser that honours `mm` gives at least 15 mm and a browser that does not gives the same physical size
through the pixel route.**

**The test proves the rule, not the arithmetic alone.** The test reads `app.css` — jsdom does not read
stylesheets, so a `toHaveStyle` assertion would prove nothing — and asserts three facts:

1. The CSS declares `--touch-target-min: 15mm`.
2. The primary-action rule uses it, and does not fall below the 57 px computed from the reference pixel.
3. **Every** primary action in the app carries the class that carries the rule — the keypad's digits, the
   sign-in key, the queue's pick button, the banner stack's retry key and the weighing keys.

A test that only checked the CSS would pass with a component that forgot the class. A test that only
checked the class would pass with a stylesheet that had dropped the rule. **Both are checked, so neither
alone can be broken silently.**

**The readout's size.** The mockup's live cell is `font-size: 52px` (`.cell.live .v`). The readout here is
**52 px**, and the test reads the mockup's own stylesheet out of `docs/` and compares the two numbers — so
if the mockup is ever enlarged, the test says so rather than letting the readout fall behind it.

### Reduced Motion

**The rule is read through a seam, not through `window` inside a component.** `createReducedMotionReader()`
takes the `matchMedia` function (injected, defaulted to the real one) and answers `isReduced()`. A
component asks the reader; a test hands it a reader that answers either way.

**The CSS already has the media query** for the scan beam (`app.css` lines 273-277) and the mockup has one
for the fill's transition. **This bolt adds the missing half**: a `prefers-reduced-motion` block that turns
off *every* transition and animation the app declares, and it adds the seam so that a component that
animates can be tested with motion off.

**The seam matters because the CSS media query cannot be tested in jsdom.** jsdom does not evaluate
`@media`, so a test that asserted "the beam does not animate" would have to assert it against the
stylesheet's text — which is what this bolt does for the CSS rule, and against the seam's own answer for
the behaviour.

### The Escaping Rule

The story's technical note: *"The mockup builds rows with innerHTML; this must not carry over."* And the
unit brief's constraint: *"Escape all text received from APIs."*

**React escapes by default.** The proof that the app keeps that property is a test that fails when the
property is broken:

1. **A test renders a chemical name carrying markup** — `<script>`, `<img onerror>`, a `&` entity — and
   asserts that the markup is **inert**: the text on the screen is the literal characters, and **no element
   was created from the markup**. `container.querySelector("script")` is `null`, and the number of elements
   on the screen is exactly what the row itself contributes.
2. **A test scans the source** for `dangerouslySetInnerHTML` and for `innerHTML`, and fails when it finds
   either. This is the property the mockup breaks and the app must not.

**The mockup's own `innerHTML` row building is not ported.** The `ChemicalRow` builds its row with
elements and text, and the recipe rail (bolt 028) will do the same.

### The Banner Composition — the Edge Case

"Several failures at once → all are shown, none hides another."

**The design.** A banner stack, at the top of the screen, above the content:

- **Every** failure gets its own banner. There is no "and 2 more" and no collapse.
- The banners are ordered by **severity**: the **blocking** ones first (the ones that stop the operator
  working), then the **advisory** ones (the ones that do not stop the work but the operator must know).
- Within a severity, the banners are ordered by the **fixed order of the kinds**, so the stack does not
  shuffle when one banner comes and goes.
- **A blocking banner names what the operator can still do.** "Scale unavailable" alone leaves the operator
  guessing. The banner says the scale is not answering and that the weight on the screen is not a live
  reading, and the panel below lists what still works.
- **The banner's own severity is not colour-only.** Each banner carries a **word** (`Blocked`, `Degraded`,
  `Pending`) beside its colour, and the shape of the marker differs per severity — the strip already does
  this with its dots, and the banners follow the same rule.
- **The stack is `role="alert"`** for the blocking banners and `role="status"` for the advisory ones, so a
  screen reader says the blocking ones first.

**Why a stack and not a single banner.** A single banner that shows the "worst" failure would hide the
others: an operator would fix the scale, and then discover the printer was down as well. The story asks for
the opposite, and so does the unit brief's fail-safe rule: *"if the scale or OrgaTEX is unavailable, the UI
shows a clear state and blocks confirmation instead of continuing with a stale value."* Each of those is a
separate fact, and a separate banner is the honest shape.

### The Degraded Panel — "What You Can Still Do"

The story's own user story is *"So that I know what is wrong and **what I can still do**."* That half is
easy to leave out and is the whole point.

**Every degraded state carries a panel of what still works.** The panel is built from the same API answers
as the banners, and it is **not** a list of hard-coded sentences about the whole app:

- The scale is down → the queue, the scanner and the printer still work; the weighing does not.
- The printer is down → the weighing and the write-back still work; the ticket does not.
- OrgaTEX is down → the weighing still works; the write-back is pending and can be retried.

**The panel's contents are derived from the banners themselves** — each banner kind declares what it stops
and what it leaves alone — so the panel cannot drift from the banners, and a test can assert the two agree.

### The Scale Unavailable State, and the Disabled OK

The story's first criterion: *"Given the scale is disconnected, when the weighing screen is shown, then
'Scale unavailable' appears and OK is disabled."*

**Two things, and both come from the API:**

- The **"Scale unavailable" banner** comes from the scale's status route (`isAvailable: false`) or from the
  confirmation gate's `SCALE_UNAVAILABLE` reason.
- **OK is disabled** because the **confirmation gate** answers `canConfirm: false`. The UI reads the gate's
  verdict and disables the key. **The UI does not decide that a disconnected scale blocks confirmation** —
  the gate does, and the gate also names *every other* reason at the same time, so a screen that shows one
  banner for the scale and another for the calibration is showing both of the gate's reasons.

**The calibration case** is the same shape: `SCALE_OUT_OF_CALIBRATION` is a reason on the gate, so the
banner is shown **and** the confirmation is blocked, in one read.

**The gate's reasons are the API's own strings** (`READING_NOT_STABLE` and so on), and they are shown
**as the gate's message**, which the API built from its own per-reason sentences. The UI does not re-word
them — the same rule bolt 021 applied to the batch's refusal reason, for the same reason: two wordings of
one fact drift apart.

### The OrgaTEX Pending State and the Retry

*"Given OrgaTEX is down at completion, when the completion screen is shown, then the batch is WEIGHED with
PENDING and a Retry."*

**The API's answer carries the whole of it.** `POST /writeback/consumption` answers with
`{ batchId, state: "PENDING", confirmedAt: null, idempotencyKey, failureReason }` — **a 200, not an
error.** The write-back could not be made, so it is kept and it is pending; that is an *outcome*, not a
failure of the request. **The UI must not treat a 200-with-PENDING as an error**, or the operator would see
a red failure for a batch that is perfectly fine and merely waiting for the outside system.

**The batch stays WEIGHED.** The batch's status is the station's own fact — the weighing happened — and the
write-back's state is a separate fact about the outside system. **The two are shown side by side**, and the
UI never rewrites one because of the other.

**The Retry** calls `POST /writeback/batches/:batchId/retry`, which repeats the stored posting under the
stored idempotency key, so the outside system sees a posting it already knows and **no second record
appears**. The retry's own failure is `404 WRITEBACK_NOT_PENDING`, which the UI shows as its own message
rather than as a crash.

### The Printer Failure and the Retry

*"Given the printer is down, when Print is pressed, then a failure message and a Retry appear and the batch
stays WEIGHED."*

**The API's answer is a 200 with `state: "FAILED"`** — the print job failed, but the request was valid and
the job is kept for a retry. **Same rule as the write-back:** `FAILED` is an outcome, not an error.

**The batch stays WEIGHED**, because the weighing happened and the ticket did not. The UI shows the two
facts side by side.

**The Retry** calls `POST /tickets/:batchId/retry`, which prints again **under the same idempotency key**,
so the retry is the same print attempt and never a second job. Its failure is `404 PRINT_JOB_NOT_FOUND`.

### The Scanner Down

The scanner's failure is in `GET /scanner/scans`'s `failures` array: `{ type, code, reason }`. The sign-in
screen (bolt 019) already handles the scanner being down by offering the manual badge entry, and the queue
screen (bolt 021) ignores a scan it cannot read rather than failing.

**This bolt adds the banner** for the scanner being down, so the operator is told rather than left wondering
why the badge does not scan. The scanner's unavailability is **advisory, not blocking**: the operator can
still type the badge number, and the queue screen can still be touched.

### The Recipe Load Failure

The recipe is loaded by `POST /batches/select`, which answers `404 BATCH_NOT_FOUND` or
`409 BATCH_NOT_ELIGIBLE` with the reason in `details.reason`. **The queue screen already shows that
reason** (bolt 021).

**This bolt adds the banner** for the case the queue screen does not cover: the selection route fails
because the **station could not be reached** or the **outside system could not be reached**, which is not
a refusal of the batch but a failure of the station. The banner is **blocking** — the operator cannot weigh
a recipe that did not load — and it says the operator may try again.

### The Text Table

Every new string goes into `src/web/src/text/locales/en.ts`, and is referenced by key. The `errors` group
grows with:

- **`errors.banner.*`** — the seven banner titles: "Scale unavailable", "Calibration overdue", "OrgaTEX
  unavailable", "OrgaTEX write-back pending", "Printer unavailable", "Scanner unavailable", "Recipe could
  not be loaded", and "The station cannot be reached".
- **`errors.bannerBody.*`** — the seven bodies: each says what happened **and** what the operator can still
  do.
- **`errors.severity.*`** — the three severity words: "Blocked", "Degraded", "Pending".
- **`errors.degraded.*`** — the degraded panel's words: its heading, the "still working" line, and the
  "not working" line.
- **`errors.retry`** — the retry key ("Retry").
- **`errors.retrying`** — what is shown while the retry is in flight.
- **`errors.confirmationBlocked`** — the confirmation-blocked heading.
- **`errors.writebackPending`**, **`errors.printFailed`** — the two states that are outcomes, not errors,
  but that the operator must be told about.
- **`errors.stationFailed`** — the fallback for a 500 or an unrecognised code.

**The severity words are the reason the state is not colour-only.** A banner that is only red is a banner
an operator who cannot distinguish red from amber cannot read. The word carries it.

### The Layout, From the Mockup

The mockup (`docs/customize-weighing-station.html`) has **no banner**, because the mockup is a happy-path
prototype. **The mockup's visual language is still the source of truth**: the banner is built from the
mockup's own pieces.

- The mockup's **`.notice`** (an amber panel with a 1 px border, a 3 px radius and a tinted background) is
  the banner's shape. The banner is that panel, with the mockup's `--warn` for a degraded state.
- The mockup's **`.error`** (the same shape in `--over`) is the banner's shape for a blocking state.
- The mockup's **`.status-line`** (a monospace line with a 1 px border and a 3 px radius) is the
  **degraded panel's** shape.
- The mockup's **`.key`** (62 px high, a 3 px radius, a 1 px border) is the **retry key's** shape, and the
  retry key carries the **same touch-target rule** as every other primary action.

**No new colour token is introduced.** The banner uses `--over` (blocking), `--warn` (degraded) and
`--steel` (pending). Everything else comes from the mockup's own palette, which bolt 019 already copied
into `app.css`.

### Accessibility

- **Every banner carries a word**, so the state is not colour-only. The severity word is beside the title.
- **Every banner's marker differs in shape** per severity — a bar, a dot and a rule — so the stack can be
  read in greyscale, which the unit brief's success criteria ask for.
- **The blocking banners are `role="alert"`** and the advisory ones are `role="status"`.
- **The banner stack is a list** (`<ul>`), so a screen reader announces how many failures there are.
- **The retry key is a real `<button>`** with the touch-target rule, and it is **disabled while the retry is
  in flight**, so a second press cannot make a second attempt.
- **The touch target is 15 mm** by the rule above, and the rule is asserted by the test.
- **The readout is 52 px**, the mockup's own size, so it is legible at 1.5 m (NFR-08).
- **The long chemical name wraps and the quantity does not.** The quantity is in its own cell with
  `white-space: nowrap`, and the name's cell wraps.
- **Reduced motion turns the transitions and the scan beam off**, through the media query in the sheet and
  through the seam in the code.
- **The API's text is escaped**, proved by a rendering test and by a source scan for
  `dangerouslySetInnerHTML` and `innerHTML`.

### Deliverables, in one list

1 - `src/web/src/features/errors/banner-model.ts` + test — the banner model and its composition rules.
2 - `src/web/src/features/errors/degraded-states.ts` + test — the mapping from the API's answers to banners.
3 - `src/web/src/features/errors/use-degraded-states.ts` + test — the hook that holds the states and the retries.
4 - `src/web/src/features/errors/FailureBanners.tsx` + test — the banner stack.
5 - `src/web/src/features/errors/ErrorStates.tsx` + test — the degraded panel, the retry key and the blocked panel.
6 - `src/web/src/features/errors/ErrorStateDemo.tsx` — the development screen that shows every banner.
7 - `src/web/src/api/device-failures.ts` + test — the API calls and types.
8 - `src/web/src/features/accessibility/touch-target.ts` + test — the 15 mm rule.
9 - `src/web/src/features/accessibility/reduced-motion.ts` + test — the reduced-motion seam.
10 - `src/web/src/features/accessibility/use-reduced-motion.ts` + test — the hook.
11 - `src/web/src/features/accessibility/Readout.tsx` + test — the weight readout.
12 - `src/web/src/features/accessibility/ChemicalRow.tsx` + test — the wrapping chemical row.
13 - `src/web/src/text/locales/en.ts` (modified) — the new words.
14 - `src/web/src/styles/app.css` (modified) — the banner, the panel, the touch rule, the readout and the wrapping row.
15 - `src/web/src/text/no-literals.test.ts` (modified) — the allow-list grows.

### Dependencies

- **012-orgatex-integration** — the write-back's pending state and its retry. Required and satisfied.
- **014-device-integration** — the scale's availability and its calibration. Required and satisfied.
- **016-ticket-and-printing** — the print with its retry. Required and satisfied.
- **021-weighingms-weighing-station-ui** — the app, the text table, the queue screen and the routing.
  Required and satisfied.
- **Bolt 019** — the shell, the strip, the text table's rule and the session. Required and satisfied.
- **No new unit and no new package.** Nothing is installed.

### Acceptance Criteria

Story 012 — error and degraded states:

- [ ] The scale being disconnected shows "Scale unavailable" **and** disables OK
- [ ] OrgaTEX being down at completion shows the batch as **WEIGHED** with **PENDING** and a **Retry**
- [ ] The printer being down shows a failure message and a **Retry**, and the batch stays **WEIGHED**
- [ ] A scale past calibration shows a clear message **and** blocks the confirmation
- [ ] **Several failures at once → every one is shown, and none hides another**
- [ ] Banners exist for: scale unavailable, calibration blocked, OrgaTEX unavailable or pending, printer
      down, scanner down, recipe load failure
- [ ] A 500 from the API is handled gracefully and shows a message

Story 014 — accessibility, touch and strings:

- [ ] Every primary action's touch target is **at least 15 mm**, and the rule is asserted by a test
- [ ] The weight readout is **at least the mockup's size**, and the comparison is asserted by a test
- [ ] Reduced motion turns the transitions and the scan beam **off**
- [ ] Text from an API that contains markup is **escaped**, and the proof fails when it is not

Whole bolt:

- [ ] Type check, lint and format check clean
- [ ] The whole repository's test suite passes
- [ ] The API and the shared package are not modified
- [ ] The three stage artifacts exist and describe what was built

### Technical Approach

- **Test-first**, per the coding standard: the logic (the banner model, the composition, the mapping from
  the API's answers, the touch rule, the reduced-motion seam) gets its tests before its code; the component
  tests follow.
- **The API client is the only place that knows the URLs.** The components deal in typed values.
- **No `Date.now()` and no `sleep`.** The retries are on the client; the tests await the promise, never a
  timer.
- **No `dangerouslySetInnerHTML`, no `innerHTML`, and no `eval`-shaped string building.** A test scans the
  source for them.
- **The UI decides no rule.** Every banner is a rendering of an answer the API gave.
- **Every visible string comes from the text table.** The no-literals rule proves it, and it will catch this
  bolt's own strings, as it caught bolts 019's and 021's.

### Commands That Need Approval

1 - **Vitest unit and component tests**: covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**

### Risks and Open Points

- **The 15 mm guarantee depends on the terminal running at 100 % zoom and 96 dpi.** No CSS-only rule can
  survive a browser that is zoomed out or a display that reports a different density. The rule is written in
  `mm` with a pixel fallback, and the assumption is stated rather than hidden.
- **The banner stack is shown by the screens that own the failure**, not by a single global component. A
  screen that does not ask the API for a state cannot show a banner for it, and this bolt does not change
  the screens that bolt 028, 029 and 030 will write. **What this bolt builds is the machinery** — the
  model, the mapping, the stack and the panel — **and the demo screen that shows all of it at once**. The
  weighing and completion screens wire it in when they land. This is called out rather than half-built: a
  global banner that guessed at the screen's state would be a banner that lied.
- **The station's 500 is handled but not explained.** The UI shows "the station could not complete this" for
  an unrecognised code and a 500 alike, because the UI does not know what went wrong. That is honest.
- **The mockup has no banner**, so the banner's look is composed from the mockup's own panels rather than
  copied. It uses the mockup's tokens and no new ones.

### Out of Scope

- **The weighing screen** and the completion screen themselves — bolts 028, 029 and 030. This bolt builds
  the machinery they use.
- **Alert sounds** — the story's own out-of-scope list.
- **Translations** — the story's own out-of-scope list.
- **The malformed-JSON 500** — a known gap, recorded for a future bolt. This bolt only has to survive it.
- **Playwright end-to-end tests with fault injection** — the story says "when approved", and the coding
  standard says Playwright always needs a separate request. The **component and fault-injection unit tests**
  are in this bolt: the failures are injected through the fake API client, which is exactly the boundary
  the dummy services sit behind.
