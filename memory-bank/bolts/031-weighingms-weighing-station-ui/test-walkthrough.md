---
stage: test
bolt: 031-weighingms-weighing-station-ui
created: 2026-12-04T16:30:00Z
---

## Test Walkthrough: weighing-station-ui (bolt 031: the error and degraded states, and the accessibility pass)

### Summary

The repository's whole suite goes from **133 files and 1974 tests** to **144 files and 2185 tests**,
**all passing**. The type check, the lint and the format check are clean across `shared`, `api` and
`web`.

**199 tests are new**, in eleven new files, and they cover the two stories' acceptance criteria. The
criteria that cannot honestly be checked by reading the code — *"several failures at once, all shown,
none hides another"*, *"API text containing markup is escaped"* and *"the touch targets are at least
15 mm"* — are proved by tests that **fail when the thing they forbid happens**, rather than by tests
that describe it:

- **"shows every failure at once and hides none of them"** puts four failures up at once and asserts
  all four are on the screen, and that the blocking ones come first.
- **"shows a name carrying markup as text"** feeds the row a name that carries an `<img onerror>` and
  asserts that **no element was created** and the markup is on the screen as characters.
- **The touch target** is proved by the arithmetic (15 mm is 56.69 px, so the rule is 57 px, rounded
  up) *and* by reading the stylesheet to confirm the rule is stated in `mm` with a pixel fallback.

**Two defects were found by the tests and fixed**, and **one existing test in bolt 021 was found to
have been asserting an old literal** — all three are written down below rather than quietly fixed.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The whole repository's suite | `pnpm exec vitest run --reporter=dot` | 144 files, 2185 tests, all passing |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5; `dot` is used throughout, as the
repository's own instructions call out.

**The suite is run from the repository root**, because `pnpm -r test` runs only one project and the
full suite is what proves that this bolt did not break another one.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/api/device-failures.test.ts` | 16 | The seven calls, their exact paths and bodies, the shapes they answer with, and the two refusals. |
| `src/features/errors/banner-model.test.ts` | 18 | The eight kinds, the three severities, the composition rule, the uniqueness rule and what blocks the work. |
| `src/features/errors/degraded-states.test.ts` | 42 | The mapping from every API answer onto a banner, and the stack composed from several sources at once. |
| `src/features/errors/use-degraded-states.test.tsx` | 19 | The poll, the failures, the gate's verdict, the write-back and the print. |
| `src/features/errors/FailureBanners.test.tsx` | 26 | The stack: every banner, in order, with its severity in words, and the retry key. |
| `src/features/errors/ErrorStates.test.tsx` | 18 | The degraded panel, the retry key and the blocked-confirmation panel. |
| `src/features/accessibility/touch-target.test.ts` | 18 | The 15 mm rule: the arithmetic, the stylesheet's two halves, and the classes that carry it. |
| `src/features/accessibility/reduced-motion.test.ts` | 14 | The seam: the reader, the subscription, and the stylesheet's overrides. |
| `src/features/accessibility/use-reduced-motion.test.tsx` | 6 | The hook over the seam. |
| `src/features/accessibility/Readout.test.tsx` | 10 | The three cells, the live state in words, and the size against the mockup's own. |
| `src/features/accessibility/ChemicalRow.test.tsx` | 12 | The long name, the quantity that must not hide, and the escaping. |
| **Total new** | **199** | in 11 files |
| **The repository's total** | **2185** | in 144 files |

### The API Boundary Was Read, and Is Asserted

**No assertion is made about an API that was not read.** Every route, body and failure code in
`src/api/device-failures.test.ts` came out of `src/api/src/scales/scale-routes.ts`,
`src/api/src/scales/scale-service.ts`, `src/api/src/scales/confirmation-gate.ts`,
`src/api/src/writeback/writeback-routes.ts`, `src/api/src/writeback/writeback-service.ts`,
`src/api/src/tickets/ticket-routes.ts` and `src/api/src/tickets/print-job-service.ts`.

The tests pin the **exact paths**, because a wrong path fails silently in a terminal: the screen shows
an error and the operator has no idea why.

```
expect(client.calls).toEqual([
  { method: "GET", path: "/scales/precision/status" },
]);
```

and for the retry:

```
expect(client.calls).toEqual([
  { method: "POST", path: "/writeback/batches/B-24187/retry" },
]);
```

**Two shapes were wrong when the client was first written, and the route files caught both.** The
pending list does **not** answer with the repository's `PendingWriteback` — it answers with the
service's `WritebackResult`, so the client's type was corrected to match the route rather than the
other way round. And the print result carries the built `ticket`, which the client's type was missing.

### The Criterion the Tests Exist For: Several Failures at Once

The story's edge case is *"Several failures at once → All are shown, none hides another."* A test that
checked one banner at a time would pass against a stack that kept only the worst failure, so the test
puts **four failures up at the same time** and checks all of them:

```
it("shows every failure at once and hides none of them", () => {
  renderStack([
    banner("scaleUnavailable"),
    banner("calibrationBlocked"),
    banner("printerUnavailable", "advisory"),
    banner("writebackPending", "pending"),
  ]);

  expect(screen.getByText("Scale unavailable")).toBeDefined();
  expect(screen.getByText("Calibration overdue")).toBeDefined();
  expect(screen.getByText("Printer unavailable")).toBeDefined();
  expect(screen.getByText("OrgaTEX write-back pending")).toBeDefined();
});
```

**Three more tests pin the rest of the rule.** "shows the blocking failures first" asserts the order
by reading the stack's own `data-kind` attributes. "says the severity in words, so the stack can be
read in greyscale" asserts that "Blocked", "Degraded" and "Pending" are all on the screen. And "marks
each severity with a shape of its own" asserts that the three marker classes are all present — the
colour is never the only signal.

**The composition rule is proved at the pure level too.** "keeps every banner it is given" asserts
the length, and "sorts a kind it does not recognise after the kinds it does" asserts that an
**unclassifiable** failure is kept and put last rather than dropped. A stack that dropped what it could
not classify would lose a failure the operator needed to know about.

### PENDING and FAILED Are Outcomes, Not Errors

This is the point the story turns on, and it is proved from both sides.

**From the mapping:** "raises the pending banner when the write-back is pending" asserts the banner's
severity is `pending`, and "raises the printer banner when the print failed" asserts it is `advisory`.
**From the hook:** "prints the ticket and raises the printer's banner when it failed" asserts that a
`200` with `state: "FAILED"` **resolves** rather than throws, that the banner is raised, and that the
batch stays weighed.

**The retry resolves it.** "retries the pending write-back" asserts the state becomes `CONFIRMED`
**and that the banner goes away** — `expect(kinds).not.toContain("writebackPending")`. A stack that
kept a stale banner after a successful retry would tell the operator the work was still waiting when
it was not.

### A Read That Fails Keeps the Last Known States

This is the half that is easy to get wrong, and the hook has three tests for it.

**The states survive.** "keeps the last known states and marks the read as failed" reads the status
successfully, then makes the next read fail, and asserts `scaleStatus` is **not** `null` while
`isFailed` is `true`. A screen that blanked the reading would hide a working scale behind a failure.

**The failure is added, not put in place.** "adds the failure to the stack rather than replacing it"
asserts that both `scaleUnavailable` and `stationUnavailable` are on the stack at once. **A scale
that has gone quiet and a printer that is down are two facts, and the operator needs both.**

**A failed attempt is not a verdict.** "keeps the gate as it was when the attempt itself fails" makes
the confirmation attempt answer `500 INTERNAL_ERROR` and asserts the gate still says what it said. The
API's own failure codes — the malformed-body `500` in particular — are handled by the generic
fallback banner rather than by a blank screen.

### The Gate Names Every Reason

The API's `evaluateConfirmationGate` reports **every** reason rather than only the first, and the UI
shows them all. "raises a banner for every reason the gate names" feeds a gate with three reasons and
asserts three banners come back.

**The gate's own message is carried, not re-worded.** "carries the gate's own message rather than one
of its own" asserts `banners[0]?.reason` is exactly the string the API sent — the same decision bolt
021 took with a batch's refusal reason.

### The Touch Target: 15 mm, Proved in Two Halves

**The arithmetic is proved, not asserted.** The test file computes the reference-pixel conversion
itself and checks that 15 mm is between 56.69 and 56.7 px, that the rule is `Math.ceil` of that, and
that the rule is 57 — **rounded up**, because a target of 56.69 px satisfies the rule in mathematics
and fails it on the shop floor.

**The stylesheet is read, because jsdom does not read stylesheets.** Four tests check that the sheet
states `--touch-target-min: 15mm` and `--touch-target-px: 57px`, and that `.key`, `.key-digit`,
`.queue-pick` and `.banner-retry` each take `max(var(--touch-target-min), var(--touch-target-px))`.
The `max()` is the guarantee: **the larger of the two**, so a browser that understands `mm` gives at
least 15 mm and one that does not gives the same physical size through the pixel route.

**The classes that carry the rule are checked against the sheet.** "gives every class that carries
the rule a rule in the stylesheet" asserts each of the seven names appears — so a class added to the
list without a rule fails the test.

### The Reduced Motion Rule Is Proved in the Place It Can Be

**jsdom does not evaluate `@media`,** so the two halves are proved in the two places each half can be.

**The JavaScript half** is proved through the injected reader: "says the motion is reduced when the
reader says so", "follows the reader when the setting changes", and "stops listening when it is
unmounted" (which asserts the listener list is empty afterwards).

**The CSS half** is proved by reading the sheet: the beam's sweep is `animation: none`, the fill's
transition is `transition: none`, and every animation and transition is shortened to `0.001ms`.

**What reduced motion does not turn off is proved by the component tests**, which are unaffected by
the rule: the banner stack still renders every banner and still says the severity in words.

### Escaping: There Is No `dangerouslySetInnerHTML`

The story asks that API text carrying markup is escaped, and names the mockup's `innerHTML` row
building as the thing not to port.

**The test feeds the row a name that carries an `<img onerror>` and asserts two things:**

```
expect(container.querySelector("img")).toBeNull();
expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeDefined();
```

**No element was created** and the markup is on the screen **as characters**. A row built from a
string of HTML would fail the first assertion at once.

**The row is built from elements, not from a string.** "builds the row from elements rather than from
a string of markup" asserts the name's tag is a `SPAN` — the mockup's `innerHTML` building is not
ported.

### The Long Chemical Name

The story's edge case: *"Very long chemical names → Wrap without hiding the quantity."* Three tests
cover it. The name is shown **in full** rather than cut off; **the quantity is still on the screen**
— the number the operator is working to must not be pushed out of the row by a long trade name; and
the stylesheet carries the two halves of the rule, `overflow-wrap: anywhere` on the name and
`white-space: nowrap` on the quantity.

### The Readout Is at Least the Mockup's Size

**The size is checked against the mockup's own stylesheet**, not against a number typed here. The
test reads `docs/customize-weighing-station.html`, finds the mockup's `.cell.live .v` rule, reads
its `font-size`, and asserts the station's `--readout-live-size` is **at least** that. **If the
mockup is ever enlarged, this test says so** rather than letting the readout quietly fall behind it.

**The readout says whether it is live, in words.** "says the reading is not live when the scale has
gone quiet" asserts "Last reading, not live" is on the screen and "Live weight" is not — so a
stale number is never mistaken for a live one by an operator who cannot distinguish the colours.

### The No-Literals Rule Caught This Bolt's Own Strings

Bolt 021's rule walks the source of every file under `api/`, `features/`, `session/` and `text/`,
strips the comments, pulls out every string literal and fails when it finds one that could reach the
operator's eyes.

**It found this bolt's strings**, and every one of them was a technical string: the API's routes, the
API's failure codes (`SCALE_UNAVAILABLE`, `PRINTER_UNAVAILABLE` and the rest), the gate's reasons,
the write-back's and the print's own states, the banner kinds and severities, the CSS classes the new
components carry, the development screen's own sample answers, and the browser's own event name. They
were added to the allow-list with the reason why, in the same shape as bolts 019 and 021's entries.
**None of them is a word the operator reads, and no exception was added for an operator-visible word.**

### The Defects the Tests Found

**The degraded panel listed the wrong things.** `DegradedPanel` built its "still working" list with
`Object.keys(STILL_WORKING.scaleUnavailable)`, which is the list of the **banner kinds**, not the list
of the **parts of the station** — so the panel would have said "you can still: scaleUnavailable,
calibrationBlocked". The panel now has its own `STATION_PARTS` list, and the tests assert the parts by
name ("weigh", "work through the batch queue", "scan labels", "print tickets").

**The reduced-motion hook set its state inside the effect body.** `react-hooks/set-state-in-effect`
refused it, and the rule was right: the first answer is read when the state is built, so there is
nothing to correct afterwards. **The fix moved the subscription into the reader itself** — the reader
now owns `subscribe`, and the hook's effect only ever calls `setState` from inside that callback. The
reader owns the subscription rather than the component, so a test can drive the change.

**The banner stack did not order itself.** The component rendered the banners in the order it was
handed, and relied on the caller to have composed them. The order is the stack's own rule, so the
component now sorts with `composeBanners` — a screen that composes its banners in its own order
still shows the operator the thing that stops the work at the top.

### The Existing Test That Was Asserting an Old Literal

**Bolt 021's `BatchQueueScreen.test.tsx` asserted `min-height: 44px`** on the queue row's button.
Bolt 031 raised that row to the station-wide rule, and the assertion failed on the literal rather than
on the behaviour.

**The assertion was rewritten to check the rule, not the number it used to hold.** It now asserts that
the row takes `max(var(--touch-target-min), var(--touch-target-px))` and that the sheet states
`15mm` and `57px`. **The new rule is strictly larger** — 57 px against 44 px — so the row is still at
least as big as a gloved hand can hit, and the test now fails if the row is ever made **smaller** than
the rule rather than merely different from it.

This is the only change this bolt made to a file another bolt owns, and it was made because the rule
it asserted had been **strengthened**, not weakened.

### The Tests That Were Wrong

**Three assertions were wrong when they were first written**, and all three were corrected against the
data rather than against the code:

- **"raises a banner for every reason the gate names"** expected the banners in a sorted order. The
  gate reports its reasons in the order it found them, and the mapping keeps that order — so the
  expectation was corrected to the order the gate actually names them in.
- **"sorts a banner it does not recognise last rather than dropping it"** used a blocking banner with
  an unknown kind, and expected it last. **The severity decides first**, so a blocking banner comes
  before a pending one whatever its kind. The test was split into two honest halves: an unknown
  **kind** sorts after the kinds the table knows at the same severity, and an unknown **severity**
  sorts last of all.
- **"shows the blocking failures first"** was written against a stack that rendered the banners in the
  order it was handed. The component now sorts, which is the rule the story asks for.

### The Fakes

**No fake was changed.** `src/web/src/test/fakes.ts` already carried everything this bolt needed:
the fake API client answers by path and method, and the fake timer is fired by hand.

**No test waits, and none of them can be flaky.** The timer is injected and fired by hand, and there
is no `sleep` anywhere in the web tests. The poll test asserts the read count after a tick rather
than waiting two seconds.

### Notes

- **Playwright is out of scope.** The story's test expectations call for component tests, and the
  coding standard says Playwright runs always need a separate request. This bolt writes **component
  and unit tests only**.
- **The tests were written test-first**, per the coding standard, and run only after the plan was
  approved.
- **No package was installed, no container was built and no database was touched** by this bolt.
- **`src/api/**` and `src/shared/**` are not modified.** The branch's `git status` shows no change
  under either. The API's routes were **read**, not changed.
- **`memory-bank/**/unit-brief.md` and `requirements.md` are not touched.**
- **The malformed-JSON `500` was not fixed.** It is a known gap in the API's error handler, and it is
  the API's business. **The UI handles a `500` gracefully** — the generic fallback banner — and the
  test "keeps the gate as it was when the attempt itself fails" exercises exactly that path.

### The Open Points

**The failure states are built and tested, but the weighing screen does not yet show them.** The hook,
the stack, the degraded panel and the retry key are all in place and proved; bolts 028 and 030 wire
them into their own layouts. A banner that no screen renders would be a banner nobody has ever seen
in anger — which is why the development screen exists and puts every banner up at once.

**The confirmation-gate GET is asked without a weighing context.** The API's route reads the context
from the query string, and the `ApiClient` has no query-parameter support — adding one would have
widened a shared module bolt 021 owns. **Without a context the gate still reports the scale's own
reasons** (`READING_NOT_STABLE`, `SCALE_UNAVAILABLE`, `SCALE_OUT_OF_CALIBRATION`); only
`READING_NOT_ACCEPTABLE`, which depends on the classification, is absent from the polled gate. The
**attempt** route carries the context in its body and reports the full verdict.

**The touch target cannot survive a zoom below 100 %.** A browser zoomed below 100 %, an OS display
scaling below 1.0, or a display whose density the CSS pixel does not match would all make the
physical target smaller than 15 mm. **No CSS-only rule survives those**, and fixing them would need a
JavaScript measurement of the screen's physical size, which a kiosk terminal cannot be relied on to
report. **The station is expected to run at 100 % zoom** — a configuration fact about the terminal
rather than a rule the UI can enforce. It is written down in the implementation walkthrough for that
reason.
