---
stage: plan
bolt: 028-weighingms-weighing-station-ui
created: 2026-12-04T16:05:00Z
---

## Implementation Plan: weighing-station-ui (bolt 028: the recipe rail, the live readout with its band bar, and the status messages)

### Objective

Bolt 019 built the frame: the header, the status strip and the sign-in screen. This bolt builds the
**inside of the weighing screen** — the three things the operator looks at while pouring:

1. **004-recipe-rail** — the ordered list of what must be weighed for the current batch, with the
   current item highlighted, the finished ones showing their actual, and the next one marked.
2. **006-live-readout-and-band-bar** — the live weight, the still-to-weigh, the target, and the
   progress bar with the tolerance band and the target marker drawn on it.
3. **007-status-messages-and-indicators** — the status line and the hints ("approaching", "target
   achieved", "settling", "scale unavailable"), so the screen can never contradict the API.

The rule that shapes everything: **the screen never classifies a reading itself.** The shared
kernel (`src/shared/src/weighing-rules/`) is the single classifier, the API uses it, and this UI
uses the *same* kernel on the *same* numbers. A classification the UI invents would be a second
opinion the operator can see next to the server's, and the two would eventually disagree. So the
UI calls `classify()` from `@weighingms/shared` — it does not re-derive tolerance arithmetic, does
not compute a band, and does not decide "under" by comparing numbers of its own.

**No API change.** Every route this bolt needs already exists and was read from the route files.

### Stories in Scope

- **004-recipe-rail** (Must), FR-06, FR-29, FR-07: the five B-24187 components each with name, code,
  target in kg, selected scale and status; the heading reads "n of N components weighed" and rises
  on each confirmation; PENDING, ACTIVE and WEIGHED are visually distinct and OVERRIDDEN is marked.
- **006-live-readout-and-band-bar** (Must), FR-15, FR-17: three readout cells (weighed now, still
  to weigh, target); the target and the acceptable range shown as distinct values; the bar marks
  both the band and the target.
- **007-status-messages-and-indicators** (Must), FR-16, FR-21, FR-22, FR-23: one message per
  three-state result, the surplus on OVER, the hints, and a state that is legible **in greyscale**.

### What the API Already Gives Us

Every route below was read from the API's own route file, not guessed.

| Route | Method | Purpose |
|---|---|---|
| `/weighing-session/sessions` | POST | `{ batchId }` → `{ session, active, suggested }` — opens the session for a batch |
| `/weighing-session/sessions/:sessionId` | GET | → `{ session, active, suggested }` — the session with its components |
| `/weighing-session/sessions/:sessionId/components/:chemicalId/select` | POST | → the new view — makes a component active |
| `/scales` | GET | → `{ scales: ScaleSummary[] }` — the scales, with capacity, resolution and decimals |
| `/config` | GET | → the scales, the scale-selection rule and the default tolerances |
| `/scales/:scaleId/weight` | GET | → one reading, classified, when the query carries a target |
| `/scales/:scaleId/stream` | GET | server-sent events: one `data:` per reading, and an `event: error` on a failure |
| `/scales/:scaleId/status` | GET | → `{ isConnected, isAvailable, isStable, ... }` |

**The shapes that matter.**

`WeighingSessionView` is `{ session, active, suggested }`. `session.components` is a list of
`SessionComponent`: `{ chemicalId, name, kind, sequence, targetMg, toleranceMg, proposedLot, state }`
where `state` is one of `PENDING`, `ACTIVE`, `WEIGHED`, `OVERRIDDEN`. `active` is the component the
operator is on (or null); `suggested` is the first pending one in recipe order (or null).

The **stream** writes `data: { scaleId, grossMg, netMg, tareMg, isStable, readAt, lagMs }`, and
adds `classification`, `hints` and `surplus` **when the request carried a weighing context** (a
target and a tolerance in the query string). On a device failure it writes `event: error` with
`{ code }`.

The **scale list** is `{ scales: [{ scaleId, name, capacityMg, resolutionMg, displayDecimals, isConnected }] }`.

**Two things the API does *not* give us, and what is done instead.**

- **The API has no route that lists "the recipe of the open batch with its scale".** The
  `SessionComponent` carries the target, the tolerance and the state, but not the *selected scale*.
  The scale is chosen by FR-11's rule — the target against the scale-selection threshold — and that
  rule is the station's configuration, read from `GET /config`. This UI therefore reads the
  station's own configuration and computes the selected scale **with the shared kernel**
  (`selectScale`), from the rule the station keeps. That is the same kernel the API uses, not a
  UI rule.
- **The API does not return the actual weight of a weighed component.** `SessionComponent` has
  `targetMg` but no `actualMg` — the weighed record is unit 009's (bolt 020's successor), and it has
  not landed. So the rail shows the actual for a `WEIGHED` row **when the session view carries one**
  and shows the target otherwise. The rail's "actual" cell is written so that it takes the field
  when it appears, rather than inventing one.

### The Ambiguities, and How They Are Read

Four things are not pinned down. Each is decided here, once.

**1. What is the bar's full-scale value?** (ui-analysis section 12, question 9 — "Needs a rule".)

The mockup used a hand-set number per component (1600, 520, 125, 32, 14 g), which is prototype
data and cannot live in the product. **This bolt uses the selected scale's capacity** as the bar's
full scale. The capacity is real data the API gives (`GET /scales`), it is the same for every
component weighed on that scale, and it makes the bar mean something absolute: the fill is the
weight as a fraction of what the scale can hold. The band and the target are then at fixed
positions for a given target, and a thin band is thin on the bar because the tolerance really is
small against the scale's capacity — which is the truth, not a rendering trick.

**The consequence is stated plainly**: on the 32 kg scale a 0.5 % band is sub-pixel wide. The
story's edge case answers it: **the band is drawn at a minimum visible width** (2 % of the bar),
and the caption always states the band's real numbers. The minimum width is a *drawing* floor, not a
change to the numbers.

**2. Where does the live weight come from — the stream or a poll?**

**The stream.** `GET /scales/:scaleId/stream` is the route the API built for exactly this screen:
it pushes each reading as it arrives, so the displayed weight stays inside NFR-01's 200 ms bound.
A poll would be a second, weaker way to read the same thing.

**But the stream needs a bearer token, and `EventSource` cannot send a header.** Every operator
route in the API is behind `requireSession`. This is the same wall bolt 019 hit with the badge
scan. The resolution is the same shape: **a port.** `api/live-weight.ts` defines
`LiveWeightReader`, and the default implementation uses `EventSource` with the token passed as a
query parameter — which the API does not read today — so the default implementation **falls back
to the polled weight route** (`GET /scales/:scaleId/weight`), which does carry the header.

**The port is the seam.** A bolt that widens the API's stream boundary (a query token, a cookie, or
a ticket) replaces one factory, and neither the components nor their tests change. The behaviour
the stories need — a live weight that updates, a band bar that follows it — is delivered either
way.

**The weight the UI shows is the one the API classified.** The stream's payload carries
`classification`, `hints` and `surplus` when the request carried a target; the polled weight route
carries them too. **The UI prefers the API's own verdict and falls back to the shared kernel's
`classify()` when the API sent no verdict** (the stream was opened without a context, or the
reading is negative, which the API deliberately leaves unclassified). It never re-derives a
verdict the API has already given.

**3. What is "the status line" when there is no reading yet?**

The status line has one line per situation, and the situations are decided in this order:

1. **The scale is unavailable** (the API's `isAvailable` is false, or the stream reported an
   error) — the line says the scale is unavailable, and **the live weight is not shown as a live
   reading**. This is the station's own promise: from the last good reading, at most two seconds may
   pass before the number is replaced by "Scale unavailable" (the API's own availability rule).
2. **There is no active component** — the line says the operator must pick a component.
3. **The reading is not settled** — the line says the weight is settling. Shown "regardless of
   result" (the story's edge case), so it takes precedence over the three-state message but not over
   "the scale is unavailable".
4. **Otherwise the three-state message**: UNDER says more chemical is required and how much
   remains; ACCEPTABLE says the requirement is satisfied and prompts a confirm; OVER warns that the
   quantity is excessive and states the surplus.

**4. What is the "still to weigh"?**

`max(0, target − net)`, exactly as FR-17 says ("never negative"). A reading past the target reads
**0**, which is the story's second acceptance criterion for story 006. This is the one place the
UI does arithmetic on a weight, and it is a subtraction of two numbers the API gave — not a
classification and not a tolerance computation.

### The Screen, in One Layout

The mockup's weighing screen (E4, E5, E7, E8, E9) is a two-column stage: the rail on the left, the
weighing panel on the right. This bolt builds **the rail and the weighing panel's readout, bar and
status line** — the weighing *header* (chemical name, lot, container, tare, scale badge) and the
*action keys* are stories 005 and 008, which are bolt 029's. The panel is therefore laid out with
the readout, the bar and the status line, and the space above them is left for bolt 029's header.

The components this bolt owns:

- `RecipeRail` — the rail head (batch, "n of N components weighed") and the component rows.
- `WeighingReadout` — the three cells.
- `BandBar` — the bar with the fill, the band and the target marker, plus the caption.
- `StatusLine` — the status line and the hints.

### The Greyscale Rule

FR-23: "UNDER, ACCEPTABLE and OVER are shown with clearly different colours **and** text labels or
icons, so colour is never the only cue." The unit brief's success criteria: "All three results are
distinguishable in greyscale."

So every state is carried by **three** things, never by hue alone:

- a **word** — "Under", "Acceptable", "Over" (from the text table),
- a **glyph** — a distinct shape per state: `▼` for under, `●` for acceptable, `▲` for over,
- a **shape and a border** on the bar fill and the status line (dashed, solid, double) so the
  states differ in a greyscale print as well as on screen.

The glyphs are **characters in the text table**, not literals in a component, because a language may
want a different glyph and because the no-literals rule (bolt 019's) would refuse them otherwise.

### The Text Table

Every visible string is added to `src/web/src/text/locales/en.ts` and referenced by key, as bolt
019 established. The `TextTable` type is derived from the English table, so a second language is
checked against it at compile time — a new key here is a new key a translator must fill.

The new groups are:

- `rail.*` — the rail head, the component states, the column labels.
- `readout.*` — the three cell labels.
- `bar.*` — the caption (tolerance, range, full scale), the bar's accessible label.
- `status.*` — the four status lines and the three hint words.

### The Numeric Format

D-1: **always kilograms**, with the decimals of the scale (the precision scale has 4 decimals, the
heavy-duty scale 3). The shared kernel has `formatKilograms(quantity, profile)`, which does the
arithmetic on whole milligrams with BigInt and never rounds away a milligram. **This UI uses it**,
so the display rule is the server's rule.

The mockup's mixed grams and kilograms are gone: Yellow RGB is `0.0940 kg`, not `94.0 g`.

### The Recipe Rail's Selection

FR-07 ("select a chemical") is **not** this bolt's story — it is story 004's requirement, and
story 004's own acceptance criteria are about *showing* the list and its states. The selection
itself is the API's `POST /weighing-session/sessions/:sessionId/components/:chemicalId/select`.

**This bolt renders the rail and does not select.** The rows are **buttons** with a `onSelect`
callback, so the rail is complete and the wiring is one prop away — but the call itself belongs to
the screen that owns the session (bolt 029, which has the weighing header and the action keys and
therefore the whole weighing screen). Rendering a rail whose rows cannot be pressed would be a
half-feature; rendering one that presses rows without a caller would be a bolt that owns a rule it
does not have.

A row that is `WEIGHED` or `OVERRIDDEN` is shown as **not selectable** (`aria-disabled`, and the
button is disabled), because the API refuses those anyway (`COMPONENT_NOT_SELECTABLE`).

### The Progress Count

"n of N components weighed" counts the components whose state is `WEIGHED` or `OVERRIDDEN` — the
two finished states — against the total. An `OVERRIDDEN` component *was* weighed, by exception, so
it counts. This is the mockup's rule (L715 counts the "done" components) and FR-29's "n of N".

### Deliverables

**`src/web/src/api/live-weight.ts`** (new) — the **live-weight port**: the types of the reading, the
stream payload and the scale list; the reader the weighing panel depends on.

**`src/web/src/api/weighing-session.ts`** (new) — the types of the session view and the calls to
the three weighing-session routes.

**`src/web/src/api/scales.ts`** (new) — the types of the scale list and the weight route, and the
call to `GET /scales`.

**`src/web/src/api/configuration.ts`** (new) — the station's rule configuration, and the
scale-selection rule it names, turned into the shared kernel's own rule.

**`src/web/src/features/weighing/recipe-rail.tsx`** (new) — the rail: the head and the rows.

**`src/web/src/features/weighing/weighing-readout.tsx`** (new) — the three readout cells.

**`src/web/src/features/weighing/band-bar.tsx`** (new) — the bar, the band, the target marker and
the caption.

**`src/web/src/features/weighing/status-line.tsx`** (new) — the status line and the hints.

**`src/web/src/features/weighing/readout-model.ts`** (new) — **the logic**, kept out of the JSX:
the rail's rows and counts, the readout's three values, the bar's geometry, and the status line's
situation. This is where the unit tests live.

**`src/web/src/features/weighing/use-live-weight.ts`** (new) — the hook that keeps the live weight
fresh, with the injected timer.

**`src/web/src/text/locales/en.ts`** (modified) — the new groups: `rail`, `readout`, `bar`,
`status`.

**`src/web/src/styles/app.css`** (modified) — the rail, the readout, the bar and the status line,
in the mockup's visual language.

### Files That Are Not Touched

- **`src/api/**` — no API change. Every route this bolt needs already exists.
- **`src/shared/**` — no shared change.** The kernel already has `classify`, `createWeighingTarget`,
  `formatKilograms` and `selectScale`; this bolt uses them.
- **`memory-bank/**/unit-brief.md` and `requirements.md`** — shared with the other bolts.
- **The weighing header, the action keys, the overshoot panel** — stories 005, 008 and 009, which
  are bolt 029's.

### Dependencies

- **001-weighing-rules** — the shared kernel: `classify`, `createWeighingTarget`, `formatKilograms`,
  `selectScale`. Required by the bolt's frontmatter and satisfied.
- **002-weighing-rules** — the tolerance rule and the acceptable range. Required and satisfied.
- **013-device-integration**, **014-device-integration** — the scale list, the weight route, the
  stream and the stability flag. Required and satisfied.
- **020-weighing-session** — the session, its components and their states. Required and satisfied.
- **No new unit, no new dependency.** The web package's devDependencies are unchanged.

### Acceptance Criteria

Story 004 — the recipe rail:

- [ ] The five B-24187 components are listed, each with name, code, target in kg, selected scale
      and status
- [ ] A confirmed component's row shows WEIGHED and its actual, and the count rises
- [ ] PENDING, ACTIVE and WEIGHED are visually distinct, and OVERRIDDEN is marked

Story 006 — the live readout and the band bar:

- [ ] For Yellow RGB the screen shows target 0.0940 kg and the range 0.0935 to 0.0945 kg
- [ ] When the target is exceeded, the still-to-weigh reads 0
- [ ] The bar marks both the band and the target, and both are visible

Story 007 — the status messages and the indicators:

- [ ] UNDER says more chemical is required and how much remains
- [ ] ACCEPTABLE says the requirement is satisfied and prompts a confirm
- [ ] OVER warns that the quantity is excessive and states the surplus
- [ ] All three states are distinguishable **in greyscale**

Whole bolt:

- [ ] Type check, lint and format check clean
- [ ] The whole repository's test suite passes
- [ ] The API is not modified
- [ ] No visible string is a literal in a component or in logic
- [ ] The three stage artifacts exist and describe what was built

### Technical Approach

- **Test-first**, per the coding standard: the logic in `readout-model.ts` and the port in
  `api/live-weight.ts` get their tests before their code.
- **The UI decides nothing.** The classification comes from the API when the API gives it, and from
  the shared kernel when it does not. The band comes from `createWeighingTarget`. The format comes
  from `formatKilograms`. The selected scale comes from `selectScale`.
- **The clock and the timer are injected**, so no test ever waits and no rule depends on
  `Date.now()`.
- **Integer milligrams everywhere**, with the unit in the name. The display conversion happens at
  the edge, in the text.
- **No `any`, no unused exports, no string literal in a component.**
- **Accessibility:** the rail is a list of buttons with an accessible name per row; the bar is a
  `progressbar` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`; the status line is a
  `role="status"` live region; the three states differ by word, glyph and border as well as by hue.

### Commands That Need Approval

1 - **Vitest unit and component tests**: covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **No dependency install, no build, no container, no database.**

### Risks and Open Points

- **The stream cannot carry the bearer token.** `EventSource` sends no `Authorization` header and
  the API's stream route is behind `requireSession`. The live-weight port falls back to the polled
  weight route, which does carry the header. **The live update still works** — the polled route
  returns the same classified reading — but the 200 ms push bound is only reached when the API
  widens the stream's auth boundary. This is the same open point bolt 019 raised for the badge
  scan, and it is recorded as an open point rather than hidden.
- **The API does not yet return the actual weight of a weighed component.** The rail's "actual"
  cell is written to take the field when the session view carries it; until then a `WEIGHED` row
  shows its state without an actual. This is a real gap in unit 009's aggregate, not in the UI.
- **The bar's full scale is the scale's capacity**, which makes a thin band thin on the bar. The
  story's own edge case answers it (a minimum visible width), and the caption always states the
  band's real numbers, so the operator is never misled by the drawing.
- **The rail does not select.** The rows are buttons with a callback, and the call belongs to the
  screen that owns the session (bolt 029).

### Out of Scope

The weighing header and its preconditions (story 005), the action keys (story 008), the overshoot
panel and the override form (story 009) — all bolt 029. The completion and ticket screens (bolt
030), the error and degraded states (bolt 031), the supervisor screens (bolt 033), and Playwright
end-to-end tests, which need a separate request and a whole flow that lands later.
