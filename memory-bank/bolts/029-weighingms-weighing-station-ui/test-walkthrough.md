---
stage: test
bolt: 029-weighingms-weighing-station-ui
created: 2026-12-04T20:15:00Z
---

## Test Walkthrough: weighing-station-ui (bolt 029: the weighing header, the precondition panel, the action keys, the surplus panel, the quit confirmation, the override form and the refused-confirmation panel)

### Summary

The web package goes from **48 test files and 677 tests to 62 files and 858 tests**, all passing. The
repository's whole suite goes from **186 files and 2954 tests to 200 files and 3150 tests**, all passing. The
type check, the lint and the format check are clean across `shared`, `api` and `web`.

The web package's coverage is **92.34% statements / 87.60% branches / 91.25% functions / 92.42% lines**; the
`features/weighing` folder is at **91.73 / 90.48 / 89.55 / 91.66**. Nine of the fourteen components this bolt
added are at **100%** on all four measures.

**The scenario is the mockup's own.** Every test is written against B-24187 — the mockup's five components,
with Yellow RGB (94 g on the precision scale) being weighed — so a test that is wrong about a milligram is
wrong about a weight. The scenario lives in `src/test/weighing-fixtures.ts`, beside bolt 028's.

**The screen decides nothing about the work.** Every rule a test asserts is the **station's** rule, read over
the wire: the confirmation gate, the overshoot report, the refusal's reasons. The UI asks and shows. The
tests are written so that a UI-side re-derivation would fail them.

**No test waits.** The station answers at once and the live-weight reader is injected, so a test decides
exactly when the screen asks the station again. There is no `sleep` and no real timer anywhere in the web
tests.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The web package's suite | `pnpm --filter @weighingms/web test` | 62 files, 858 tests, all passing |
| The whole repository's suite | `pnpm test` | 200 files, 3150 tests, all passing |
| Coverage | `pnpm --filter @weighingms/web exec vitest run --coverage` | all files 92.34% statements / 87.60% branches / 91.25% functions / 92.42% lines |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5; `dot` is used throughout.

### The Test Files

Fourteen new test files, **181 new test cases**:

| File | Tests | What it covers |
|---|---|---|
| `src/features/weighing/action-model.test.ts` | 28 | Which key may be pressed, why it is disabled, and how a refusal is read off the wire. |
| `src/features/weighing/use-weighing-actions.test.tsx` | 22 | The flow: the first read, a refused confirmation, the double press, the quit, the tare, the override, the precondition calls. |
| `src/api/weighing-session-bolt029.test.ts` | 19 | The session routes the screen calls, read defensively off the wire. |
| `src/features/weighing/WeighingScreen.test.tsx` | 15 | The screen as a whole: the parts, the wiring, the refusal, the rail. |
| `src/features/weighing/override-model.test.ts` | 14 | The override draft, what is missing, and what is sent. |
| `src/features/weighing/precondition-model.test.ts` | 12 | The three checks, their wording, and the wrong-dyestuff message. |
| `src/features/weighing/OverrideForm.test.tsx` | 12 | The form's fields, the disabled submit key, and the PIN's own field. |
| `src/features/weighing/WeighHeader.test.tsx` | 11 | The header's name, meta line, and the badge that is not a control. |
| `src/features/weighing/PreconditionPanel.test.tsx` | 11 | The three rows, the glyphs, the mismatch, and the keys. |
| `src/features/weighing/ActionKeys.test.tsx` | 9 | The four keys, the function-key labels, and the disabled reasons. |
| `src/features/weighing/ConfirmRefusalPanel.test.tsx` | 8 | The refusal panel: the reasons, one per line, and the unknown reason. |
| `src/features/weighing/surplus-model.test.ts` | 9 | The surplus panel's visibility and its two numbers. |
| `src/features/weighing/SurplusPanel.test.tsx` | 6 | The panel as it is rendered, and its absence. |
| `src/features/weighing/QuitConfirm.test.tsx` | 5 | The quit confirmation: shown, named, confirmed, cancelled. |

**Bolted on the pre-existing files.** `src/features/weighing/readout-model.test.ts` (36),
`RecipeRail.test.tsx` (15), `StatusLine.test.tsx` (14), `use-live-weight.test.tsx` (12),
`WeighingReadout.test.tsx` (11), `status-message.test.ts` (10), `BandBar.test.tsx` (10),
`WeighingStage.test.tsx` (9) and `src/api/live-weight.test.ts` are bolt 028's and are unchanged.

### The Acceptance Criteria, One by One

**Story 005 — the header shows the chemical, its code, its lot, its container and the scale, and the scale is
chosen by the rule.**

Met. "names the chemical being weighed" asserts the name; "names the code, the lot, the container and the
tare in its meta line" asserts all four at once; "names the scale the rule selected" and "says the scale was
chosen automatically, in words" assert the badge. "carries no control for the scale, because there is no
manual choice" asserts the badge is a `<span>` and not a button — FR-14's rule, tested as markup.

**Story 005 — the precondition panel shows the three checks and what each one is missing.**

Met. "names what is missing on each of the three checks" asserts the identity, the lot and the container
messages; "names the proposed lot, so the operator knows which lot to confirm" asserts the lot number is in
the row; "gives a met check and an unmet check different glyphs, without any colour" asserts the two shapes
differ; "says nothing is missing when every check is met" asserts every `missing` is empty. The panel
decides only the wording: "reads a session that carries no preconditions as three unmet checks" pins the
fallback, so a station that reports no preconditions cannot show three met checks by accident.

**Story 008 — the OK key is disabled until the station would accept the confirmation, and the reason is
shown.**

Met. `action-model.test.ts` holds twenty-eight cases over `canConfirmNow` and `disabledReasons`. The key
needs **three** facts, and the tests prove each is necessary on its own: the three checks met, the reading's
classification `ACCEPTABLE`, and the gate's verdict `canConfirm`. "the OK key is disabled when the gate has
not answered" is the case that was a defect (see below). "lists every reason the key is disabled, not only
the first" is the criterion's own wording: an operator can only fix one condition at a time, so the list
saves a round of pressing a key to discover the next problem.

**Story 008 — a double press of OK makes one record.**

Met. "makes one call, so one weighing is one record" holds the first `confirm` in flight with a latch and
presses again while it travels; the client is asked for `${SESSION}/confirm` **once**. The screen's own
in-flight guard is the first line of defence; the station's `WEIGHING_RECORD_EXISTS` refusal is the second,
and the flow reads both.

**Story 008 — the screen shows the station's refusal, with every reason.**

Met, three times over, because the criterion says three things. "leaves the screen's state unchanged"
compares the active component's `chemicalId`, `state` and `preconditions` before and after, and the view's
own `active`; "shows no success, and says the confirmation was refused" asserts `failure === "confirmRefused"`
**and** `confirmOutcome` is null, so nothing on the screen says the weighing was recorded; "surfaces every
reason the station gave, one per line" asserts `refusalReasons` equals
`["LOT_UNCONFIRMED", "CONTAINER_UNCONFIRMED"]` — the station's own order, both of them. The same is proved
through the DOM in `WeighingScreen.test.tsx`: "shows the refusal on screen, with every reason" reads the
panel's list items.

**Story 008 — a reason the text table does not know is shown as the station wrote it.**

Met. `ConfirmRefusalPanel.test.tsx` has a case for it, and `WeighingScreen.test.tsx` has one at the screen
level: "shows a reason the text table does not know as the station wrote it" asserts the literal string
`A_CONDITION_THIS_BUILD_DOES_NOT_KNOW` is on screen. The refusal is **never reduced to nothing** — a
condition this build cannot word must still be visible.

**Story 009 — the surplus panel appears only for an `OVER` reading, and shows the surplus.**

Met. "shows no surplus panel when the weighing is inside the band" asserts the region is **absent** (not
zero), and "shows the surplus panel when the station reports a surplus" asserts it is there. The panel's two
numbers are the kernel's: `surplus-model.test.ts` asserts the amount is formatted with the scale's own
decimals and that the percent is the station's own.

**Story 009 — the override form asks for the badge, the PIN and a reason, and the PIN is kept out of
everything else.**

Met. "disables the submit key while the form is empty" and "disables the submit key while the reason is
missing" assert the key's state; "keeps the PIN in a password field, so it is not read over a shoulder"
asserts the field's type; "never shows the PIN anywhere but its own field" asserts the rendered text of the
screen carries no PIN; "forgets the PIN as soon as the attempt finishes" and "forgets the PIN when the attempt
is refused too" assert the draft is cleared in both directions.

**Story 009 — the override carries the supervisor's decision, and the record's own measurement is left
alone.**

Met. "sends the badge, the PIN, the reason and the reading" asserts the request body exactly; "keeps the
measurement's own classification, and does not overwrite it" asserts `overrideOutcome.classification` is
`OVER` — ADR-1's rule, tested at the boundary.

**Whole bolt — the API is not modified.**

Met by inspection: `git status` on the branch shows no change under `src/api/src/`.

**Whole bolt — no visible string is a literal in a component or in logic.**

Met by bolt 019's own source-scanning rule, `src/text/no-literals.test.ts`, which walks every file under
`api/`, `features/`, `session/` and `text/`, strips the comments and fails on a string that could reach the
operator's eyes. This bolt's strings were added to the allow-list as **technical strings** — CSS class names,
`data-` attribute values, the HTML ids that bind the override form's labels, the input types, the ARIA roles
— each with a reason. **Every word the operator reads is in the table**: the `weigh`, `preconditions`,
`actions`, `surplus`, `quit`, `override` and `confirm-refusal` groups were added to
`src/text/locales/en.ts`, and the components ask for them by key.

### The Defects the Tests Found

**1. The OK key was enabled when the gate had not answered.**

`canConfirmNow` returned `true` for `verdict: null` and for `classification: null`, which contradicted its
own comment ("A gate that has not answered yet cannot enable the key"). A screen that enabled the key before
the station had spoken would let the operator press OK on a weighing the station was about to refuse — the
exact failure FR-24 exists to prevent. **Fixed**: the key now needs all three facts, and two new reasons
(`NO_READING`, `GATE_UNKNOWN`) say which one is missing.

**2. The refusal panel would have shown no reasons at all.**

`confirmRefusal` read the refusal's reasons from `details.verdict.reasons`. The station's 422 refusal puts
them **flat** in `details` (`details.reasons`, `details.message`); the nested shape is the *accepted*
answer's. The panel would have shown a refusal with an empty list — every condition missing, none named.
**Fixed**: the flat shape is read first and the nested one is the fallback, and the flow's catch block now
goes through the same reader.

**3. The screen re-read the surplus report on every render.**

The effect depended on the hook's whole result, which is a fresh object on every render — and each answer is
itself a render. The debug run showed **seventeen** overshoot requests for one reading. **Fixed**: the effect
depends on `readReport`, which is a `useCallback`, so it changes only when the client or the session does.
"reads the overshoot once per reading, not once per render" now pins it at exactly one.

**4. `fail()` threw away the specific failure it had been given.**

The tare set `"tareFailed"` and then `fail(cause)` reset it to the generic `"failed"`; the override did the
same with `"overrideRefused"`. The operator's next action differs between the two. **Fixed**: `fail` takes
the specific case and keeps it, and only an unreachable station overrides it.

**5. The override form's reason field was announced with its hint as part of its name.**

The labels wrapped their fields, so the label's whole text content became the field's accessible name: the
reason field was "Reason, the reason is recorded with the weighing". **Fixed**: the labels are bound by
`htmlFor` and the hint by `aria-describedby`, so the field's name is the label alone and the hint is advice
beside it.

**6. Three text-table keys were never read.**

`surplus.amount` was never used, and `errors.confirmRefused`, `errors.overrideRefused` and
`errors.tareFailed` were never used either — the last of them duplicated bolt 031's `confirmationBlocked`.
**Fixed**: `surplus.amount` is now the panel's amount line, and the three dead keys are gone.

### A Design Gap, Reported Rather Than Papered Over

**The session view carries no `actualMg` on the component the rail shows as active, and the API has no route
that returns a session view with the preconditions the screen needs.** Both are worked around in the tests
by building a local fixture (`READY_VIEW`) whose active component carries `preconditions`. The fixture is the
**station's** shape — `SessionComponent.preconditions` is already declared optional in
`src/api/weighing-session.ts`, and `preconditionsOf` falls back to three unmet checks when the field is
absent — so nothing is invented here. What is missing is a station that *sends* it: the API's
`weighing-session-routes.ts` does not currently populate `preconditions` on the component it returns.

This is a real gap between the UI and the API, and it is **not** patched over: no enum value, field or route
shape was invented to close it. It belongs to the session unit (bolt 020/022/023/024/025/026/027), not to this
bolt, and it is recorded here so the next bolt that owns the session routes can decide what the station
sends.

### The Merge with `origin/main`

`origin/main` was merged into the branch before the final verification (commit `9f73584`). The merge was
resolved by hand, never with `--ours`, `--theirs` or `-X ours`. Two files needed a union:

- **`src/web/src/text/locales/en.ts`** — every key path from `origin/main` **and** every key path from the
  branch. Verified by walking both sides' leaf paths: **195 keys on the base, 0 missing, 0 duplicate paths,
  0 value conflicts**; the branch adds **73** keys.
- **`src/web/src/styles/app.css`** — every rule from `origin/main` **and** every rule from the branch, counted
  rather than merely parsed. Verified: **213 rules on the base, 0 missing, 0 rule bodies changed on a shared
  selector**; the branch adds **44**. One duplicate `.readout` rule exists inside two `@media (max-width:
  700px)` blocks — it is **pre-existing on `origin/main`**, not introduced by this branch.

Two auto-merged files were checked semantically as well: **`WeighingStage.tsx`** is widened purely
additively — every prop that existed before keeps its meaning and its default, and the four new props
(`header`, `preconditions`, `surplus`, `actions`) are optional, so a stage rendered with none of them is the
stage that was rendered before. **`no-literals.test.ts`**'s allow-list is a **strict superset** of main's:
390 entries on main, 519 on the branch, **0 missing**.

### The Three Stage Artifacts

`implementation-plan.md`, the implementation walkthrough and this file exist and describe what was built.
