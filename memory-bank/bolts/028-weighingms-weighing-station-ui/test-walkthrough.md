---
stage: test
bolt: 028-weighingms-weighing-station-ui
created: 2026-12-04T16:15:00Z
---

## Test Walkthrough: weighing-station-ui (bolt 028: the recipe rail, the live readout with its band bar, and the status messages)

### Summary

The web package goes from **fifteen test files and 157 tests to twenty-seven files and 309 tests**, all
passing. The repository's whole suite is **131 files and 1939 tests**, all passing. The type check, the lint
and the format check are clean across `shared`, `api` and `web`.

The web package's coverage is **94.47% statements / 92.39% branches / 93.52% functions / 94.95% lines**.
Every module this bolt added is at **100%**, apart from one branch of `status-message.ts` that was removed
rather than left uncovered (see the defects below).

**The scenario is the mockup's own.** Every test is written against B-24187 — the mockup's five components,
with Yellow RGB (94 g on the precision scale) being weighed — so a test that is wrong about a milligram is
wrong about a weight. The scenario lives in one file, `src/test/weighing-fixtures.ts`, because every test
that needs a batch needs the same one.

**The greyscale check is a test, not a claim.** `WeighingStage.test.tsx` has a `describe` block of its own
that asserts each of the three component states and each of the three verdicts is told apart by a **word**,
a **glyph** and a **shape** — never by hue. If a colour were ever removed from the CSS, these tests would
still pass; if a word or a glyph were removed, they would fail.

**No test waits.** The live-weight reader is injected and the poll runs on an injected timer, so a test
decides exactly when the screen asks the station again. There is no `sleep` and no `Date.now()` anywhere in
the web tests.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The web package's suite | `pnpm --filter @weighingms/web test` | 27 files, 309 tests, all passing |
| The whole repository's suite | `pnpm test` | 131 files, 1939 tests, all passing |
| Coverage | `pnpm --filter @weighingms/web exec vitest run --coverage` | all files 94.47% statements / 92.39% branches / 93.52% functions / 94.95% lines |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5; `dot` is used throughout, as the
repository's own instructions call out.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/features/weighing/readout-model.test.ts` | 36 | The rail's rows, the readout's cells, the bar's geometry, the status situations. |
| `src/api/live-weight.test.ts` | 19 | The port: the query, the verdict, the polled reader, the unreachable one. |
| `src/features/weighing/RecipeRail.test.tsx` | 15 | The rail's head, the five rows, the three states, the glyphs, the selection. |
| `src/features/weighing/StatusLine.test.tsx` | 14 | The four situations, the three verdicts, the glyphs, the hints. |
| `src/features/weighing/use-live-weight.test.tsx` | 12 | The hook: the reading, the verdict, the failed read, the guards. |
| `src/features/weighing/WeighingReadout.test.tsx` | 11 | The three cells, the unit, the dash before the first reading, the zone. |
| `src/features/weighing/BandBar.test.tsx` | 10 | The progress bar, the band's position and width, the target line, the caption. |
| `src/features/weighing/status-message.test.ts` | 10 | The wording: which sentence belongs to which situation. |
| `src/features/weighing/WeighingStage.test.tsx` | 9 | The stage as a whole, and **the greyscale check**. |
| `src/api/weighing-session.test.ts` | 7 | The session routes: start, read, select, and the station's refusal. |
| `src/api/configuration.test.ts` | 4 | The configuration route and the scale-selection rule built from it. |
| `src/api/scales.test.ts` | 3 | The scale list and the scale with a given id. |
| **Total (new)** | **150** | |

The web package's own fifteen files and 159 tests are unchanged, so the package now holds 27 files and 309
tests.

### The Scenario Fixtures

`src/test/weighing-fixtures.ts` holds the mockup's own numbers, and nothing else:

- **`PRECISION_SCALE`** (3 kg, 100 mg resolution, four decimals) and **`HEAVY_DUTY_SCALE`** (32 kg, 1 g
  resolution, three decimals) — the two scales the station has.
- **`SCALE_RULE`** — the scale-selection rule: 3 kg on the precision scale, above it on the heavy-duty one.
- **`B_24187_COMPONENTS`** — the five components in recipe order, with an `actualMg` on the two that were
  weighed.
- **`B_24187_VIEW`** — the session view, with Yellow RGB active and Sodium Sulphate suggested.
- **`readingOf`**, **`railOf`**, **`readoutOf`**, **`barOf`**, **`statusOf`** — the scenario, built into each
  of the four models.

The fixtures live beside the tests rather than in the test doubles, because they are the *scenario* rather
than a boundary: they are the mockup's own numbers, and every test that needs a batch needs the same one.

### Acceptance Criteria, One by One

**Story 004 — the five B-24187 components are listed, each with name, code, target in kg, selected scale
and status.**

Met. "lists all five components of the recipe" names all five; "shows each component's name, code, target,
scale and state" asserts the code, the target, the scale and the state of one row; and "shows the target of
a component in kilograms, with the decimals of its scale" asserts both scales' decimals at once —
`0.0940 kg` for the 94 g Yellow RGB on the precision scale, `24.000 kg` for the 24 kg Sodium Sulphate on the
heavy-duty one. The scale is chosen by the shared kernel's own `selectScale` against the station's rule, and
"chooses the scale by the target, using the shared kernel's rule" pins the rule itself.

**Story 004 — a confirmed component's row shows WEIGHED and its actual, and the count rises.**

Met. "shows a weighed component's actual" asserts the actual (`Actual 1.2415 kg`) on Blue RSPL's row, and
"shows the batch and how far the recipe has got" asserts `2 of 5 components weighed` — the two weighed
components of the scenario. "counts an overridden component in the progress" covers the third state: an
`OVERRIDDEN` component was weighed by exception, so it counts towards the progress and the count reads
`3 of 5`. The count is asserted against the text table's own sentence, so a wording change is visible.

**Story 004 — PENDING, ACTIVE and WEIGHED are visually distinct, and OVERRIDDEN is marked.**

Met, three times over, because the criterion says *visually distinct*. "shows the three states apart by their
state word" asserts the word; "gives each state a different glyph, so they are apart without colour" asserts
the shape (`○` pending, `▸` active, `✓` weighed); and "marks an overridden component as overridden" asserts
both the word `OVERRIDDEN` and the `≠` glyph. The rows also carry `data-state`, so the CSS can shape them
apart without a colour.

**Story 006 — for Yellow RGB the screen shows target 0.0940 kg and the range 0.0935 to 0.0945 kg.**

Met. "shows the target with the decimals of its own scale" asserts `0.0940` in the target cell, and "states
the band's real numbers in the caption, whatever the drawing does" asserts the tolerance (`±0.0005 kg`) and
the range (`0.0935 kg – 0.0945 kg`) in the bar's caption. The range is not re-derived in the UI: it comes
from `createWeighingTarget`, and "derives the target's range from the tolerance, using the shared kernel"
proves the UI's numbers are the kernel's.

**Story 006 — when the target is exceeded, the still-to-weigh reads 0.**

Met. "shows zero still to weigh once the target is exceeded" asserts `0.0000 kg` and `0` milligrams, and
"never shows a negative still-to-weigh" pins the clamp at three points around the target. FR-17's rule — the
value is never negative — is a rule of the code, not of the drawing.

**Story 006 — the bar marks both the band and the target, and both are visible.**

Met. "draws the band and the target, and both are always there" asserts both marks are in the DOM whatever
the weight is; "puts the band where the tolerance says it is" asserts `left: 3.12%` (93 500 mg on a
3 000 000 mg scale); "puts the target line at the target's own position" asserts `left: 3.13%`; and "draws a
band that is thinner than a pixel at its minimum visible width" asserts the band is drawn at the model's
2% floor rather than at its real 0.033%. The caption always states the real numbers, so the floor never
misleads.

**Story 007 — UNDER says more chemical is required and how much remains.**

Met. "says that more chemical is required when the reading is under" asserts the sentence, and "names how
much is still to weigh when the reading is under" asserts the remaining weight is in the sentence.

**Story 007 — ACCEPTABLE says the requirement is satisfied and prompts a confirm.**

Met. "says that the requirement is satisfied when the reading is acceptable" asserts the sentence, which
carries the prompt to press OK.

**Story 007 — OVER warns that the quantity is excessive and states the surplus.**

Met. "says that the quantity is excessive when the reading is over" and "names the surplus in the message
when the reading is over" assert both halves, the second with the surplus's own number.

**Story 007 — all three states are distinguishable in greyscale.**

Met, in `WeighingStage.test.tsx`'s greyscale block, and it is the criterion the whole bolt is judged on. The
three verdicts are told apart by their glyph (`▼` `●` `▲`), by the shape of the line's border (the
`data-zone` attribute that the CSS turns into a dashed, solid or doubled border) and by their word. The
three component states are told apart by their word, their glyph and their `data-state`. The band and the
target are told apart by shape — a hatched block and a vertical line — not by hue. **No assertion in the
whole suite looks at a colour**, because a colour is not a state.

**Whole bolt — the API is not modified.**

Met by inspection: `git status` on the branch shows no change under `src/api/`.

**Whole bolt — no visible string is a literal in a component or in logic.**

Met by bolt 019's own source-scanning rule, `src/text/no-literals.test.ts`, which walks every file under
`api/`, `features/`, `session/` and `text/`, strips the comments and fails on a string that could reach the
operator's eyes. This bolt's strings were added to the allow-list as **technical strings** — CSS class names,
`data-` attribute values, the component states, the verdict names, the situation names, ARIA roles, `kg` and
`--` — each with a reason. **Every word the operator reads is in the table**: the `rail`, `readout`, `bar` and
`status` groups were added to `src/text/locales/en.ts`, and the components ask for them by key.

**Whole bolt — the three stage artifacts exist and describe what was built.**

Met: `implementation-plan.md`, `implementation-walkthrough.md` and this file.

### The Greyscale Check, in Detail

The mockup's visual source of truth is `docs/customize-weighing-station.html`, and the rule is that the whole
UI must work with no colour. The check lives in one place — a `describe` block in `WeighingStage.test.tsx` —
because it is a property of the screen as a whole rather than of any one part. It has six tests:

1. **The three component states are apart by their word.** `PENDING` (twice — two of the five components are
   pending), `WEIGHING` and `WEIGHED` (twice).
2. **The three component states are apart by their glyph.** The rail carries `○`, `▸` and `✓`.
3. **The three verdicts are apart by their glyph.** `▼`, `●` and `▲`.
4. **The three verdicts are apart by the shape of the line's border.** The `data-zone` attribute is `under`,
   `ok` or `over`, and the CSS turns each into a different border.
5. **The band's edges are apart by shape.** The band is a block and the target is a line.
6. **The active component and the suggestion are marked by their own attributes.** `data-active` and
   `data-suggested`.

A test that rendered the screen twice had to `cleanup()` in between, or the queries found two of everything.
The cleanup is called out in the file so the next test does not rediscover it.

### The Defects the Tests Found

**1. The readout showed the unit twice.**

`formatKilograms` writes the unit into the string — `"0.0940 kg"` — and `WeighingReadout` then rendered the
model's text *and* a separate `<span class="u">kg</span>`. The cell read `0.0940 kg kg`. The test "shows the
unit beside every number that has one" failed on the count, and the fix splits the written weight into its
number and its unit rather than appending a second one. **This was a defect in the component, not in the
test** — the test asserted the right thing and the component was wrong.

**2. A null actual crashed the rail.**

`railModel` decided whether a component had an actual with `component.actualMg !== undefined`, then read
`component.actualMg` again without a null check. A session view that carried `actualMg: null` — the field is
optional, so a null is a legitimate shape of "not weighed" — reached `quantityFromMilligrams(null)` and threw.
The test "shows no actual when the session view carries an empty one" found it. The fix reads the actual once,
and `SessionComponent.actualMg` now says `number | null`.

**3. Two dead exports and an unreachable branch.**

The coverage report found `profileOf` and `SCREEN_UNIT` in `readout-model.ts` exported and never used, and
`resultOf` and `targetOfComponent` in the fixtures likewise. The coding standard says no unused exports, so
they were removed. The `default:` branch of `status-message.ts`'s switch was unreachable — `StatusSituation`
is a closed union and every case was handled — so it was removed too, and the switch is now exhaustive over
the union: a situation added later will not compile until it has a sentence of its own.

### The Tests That Were Wrong

Four tests were wrong when they were first written, and all four were corrected against the plan rather than
against the code:

- **"shows the target with the decimals of its own scale"** asserted `1.2400 kg` for Yellow RGB. The code
  produced `0.0940 kg`. **The code was right and the test was wrong**: 94 g is 0.0940 kg, and 1.2400 kg is
  Blue RSPL's target. This is exactly the mistake the whole-milligram scenario exists to catch.
- **"knows the three verdicts apart from anything else"** asserted that the bare string `"UNDER"` is not a
  verdict. It is: the enum's values *are* the strings `"UNDER"`, `"ACCEPTABLE"` and `"OVER"`, so the wire and
  the kernel agree by construction. The assertion now uses a verdict the UI does not know.
- **"shows the band's real numbers in the caption"** expected `0.0935 – 0.0945 kg`. The caption reads
  `0.0935 kg – 0.0945 kg`, because each end carries its own unit. The code is clearer than the test expected.
- **"names how much is still to weigh when the reading is under"** expected `0.0440 kg` in the sentence, but
  the fixture supplied `0.0000 kg`. The test's own input was wrong.

### The Fakes

`src/web/src/test/fakes.ts` is bolt 019's, and this bolt used it as it stands:

- **`createFakeTimer()`** — the polled reader runs on it, so a test decides exactly when the screen asks the
  station again. "hands each reading to the callback as it polls" fires it by hand and asserts the second
  poll.
- **`createFakeApiClient()`** — answers routes by path and method, records every call, and throws a real
  `ApiError`. The session tests assert the **exact** paths, so a wrong route fails rather than hanging.
- **`createFakeClock()`** — not needed by this bolt, because no rule here depends on the time.

The live-weight reader itself has its own double in `use-live-weight.test.tsx`: a hand-driven reader whose
`emit` and `fail` the test calls directly, so no test waits for a reading.

### Notes

- **The API's routes were read, not guessed.** `weighing-session-routes.ts`, `scale-routes.ts` and
  `configuration-routes.ts` were read before the calls were written, and the tests assert the exact paths and
  the exact query names (`target`, `tolerance`, `capacity`, `resolution`, `displayDecimals`).
- **The verdict is the API's own.** `weightResultOf` reads the classification, the hints and the surplus off
  the reading, and returns null when the API sent none — so the screen and the station cannot come to
  different conclusions about one reading. "does not trust a verdict the UI does not know" covers the case
  where the wire carries something the UI has never heard of.
- **The stream cannot carry the bearer token.** The polled reader is the default, and "says it cannot watch
  the stream, because the browser cannot carry the token" pins that fact rather than leaving it as a hope.
  This is the same open point bolt 019 raised, and it is recorded in the implementation walkthrough.
- **The bar's full scale is the scale's capacity**, which is the API's own fact about the scale rather than a
  number the mockup made up. The consequence — a 0.033% band on a 3 kg bar — is answered by the story's own
  edge case, and the caption always states the band's real numbers.
- **No package was installed, no container was built and no database was touched** by this bolt.
- **Playwright is out of scope**, for the same reason as in bolt 019: it needs a separate request, and the
  end-to-end flow lands with the weighing screens.
- **One pre-existing flaky test, not this bolt's.** On one run of the whole suite,
  `src/api/src/auth/auth-routes.test.ts`'s "never writes the PIN or the token to the logs" failed. That file
  was last changed in bolt 007 and is untouched by this bolt — `git diff de659b9..HEAD -- src/api/` is empty.
  The test drops the top-level request id before checking, but the request id is a random UUID that can
  contain the PIN's four digits by chance, so the false positive survives that filter. The test passed on
  three consecutive re-runs and on the next full-suite run. **It is the known flaky auth log test, and its
  fix has to be merged forward to every branch** — it is recorded here rather than fixed here, because
  fixing it would change a file another bolt owns.

### The Open Points, Carried Forward

These are not defects of this bolt; they are gaps in the units this bolt depends on, and they are the same
ones recorded in the implementation walkthrough:

- **The API does not yet return the actual weight of a weighed component.** The rail's "actual" cell is
  written to take the field when the session view carries it, and the test asserts it against a fixture that
  carries it. Until unit 009's aggregate grows the field, a `WEIGHED` row shows its state without an actual.
- **The scale-selection rule lives in the station's configuration**, not in the shared kernel, and this bolt
  found that out during the implementation stage rather than in the plan. `GET /config` names the threshold
  and the two scales; `scaleSelectionRuleOf` turns them into the kernel's own `ScaleSelectionRule` so the UI
  cannot build a rule the kernel would refuse. The plan and the implementation walkthrough were both amended.
- **The stream's auth boundary.** The polled reader works and the live update is real, but the 200 ms push
  bound is only reached when the API widens the stream's boundary. A later bolt replaces one factory.
