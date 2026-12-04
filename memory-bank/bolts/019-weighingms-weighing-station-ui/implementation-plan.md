---
stage: plan
bolt: 019-weighingms-weighing-station-ui
created: 2026-12-04T08:12:00Z
---

## Implementation Plan: weighing-station-ui (bolt 019: the app shell, the status strip and the sign-in screen)

### Objective

This is the **first UI bolt** of the WeighingMS project. `src/web` is an empty package today: a
placeholder `App.tsx`, a `main.tsx`, a `package.json` that already declares React 19 and Vite, and
no source and no tests. Bolt 019 gives that package a real application.

Two stories, two jobs:

1. **001-app-shell-and-status-strip** — the frame every weighing screen sits in: a header that says
   which batch, which station and who is signed in, and a status strip that says whether the two
   scales, the scanner, the printer and the OrgaTEX link are working. The strip must show a device's
   change **within five seconds**.
2. **002-operator-sign-in-screen** — the way in: a badge scan prompt and a large-touch PIN keypad. A
   wrong PIN shows an error and leaves the operator signed out. A signed-out operator who opens any
   weighing screen is sent to sign-in.

Two rules shape everything below.

- **Every piece of visible text comes from a text table.** No string literal appears in a component
  or in logic (NFR-13: "UI text is English only but externalised for later translation", acceptance
  "No string literals in logic"). The text table is designed so a later bolt can add a language
  without touching a component.
- **Nothing in the UI decides anything.** The station's rules are the server's rules. The UI asks the
  API what is true and shows what it is told. The one thing the UI *does* decide is when to ask
  again — the strip's five-second refresh — and that is a display cadence, not a business rule.

### Stories in Scope

- **001-app-shell-and-status-strip** (Must), FR-04, FR-40, NFR-13: a header that matches the
  selected batch and the signed-in operator; a status strip whose five indicators change within
  five seconds of a device changing state; every visible string from a text table.
- **002-operator-sign-in-screen** (Must), FR-41: a badge scan prompt and a large-touch PIN keypad; a
  wrong PIN is refused and the operator stays signed out; a signed-out operator is sent to sign-in
  from any weighing screen.

### What the API Already Gives Us

Both stories read existing routes. **No API change is needed, and none is planned.** The exact
routes and shapes were read from the route files, not guessed:

| Route | Method | Purpose | Used by |
|---|---|---|---|
| `/auth/sign-in` | POST | `{ badgeId, pin }` → `{ token, expiresAt, operator: { operatorId, name, role } }` | sign-in |
| `/auth/me` | GET | → `{ operatorId, name, role }` | session check on start-up |
| `/auth/sign-out` | POST | revokes the session, 204 | sign-out |
| `/devices/status` | GET | → `{ devices: DeviceStatus[], orgatexLinkAt, readAt }` | the status strip |
| `/scanner/scans` | GET | → `{ scans: [...], failures: [...] }` | the badge scan |
| `/scanner/scans/stream` | GET | server-sent events, one `data:` per scan | the badge scan (live) |
| `/scanner/last` | GET | → `{ scan: ScanEvent \| null }` | the last badge scan |
| `/batches` | GET | → `{ batches: BatchQueueEntry[] }` | the header's batch context |

`DeviceStatus` is `{ deviceId, label, state, lastSeenAt, checkedAt }` where `deviceId` is one of
`precision`, `heavy-duty`, `scanner`, `printer`, `orgatex` and `state` is one of `READY`,
`UNAVAILABLE`, `UNKNOWN`.

`ScanEvent` is `{ eventId, type, code, scannedAt }` where `type` is one of `BATCH_CARD`,
`DYESTUFF_BARCODE`, `OPERATOR_BADGE`, `CONTAINER_TAG`. The sign-in screen cares about
`OPERATOR_BADGE`.

### The Ambiguities, and How They Are Read

Four things in the stories and the mockup are not fully pinned down. Each is decided here, once,
and the reasoning is recorded so a reviewer can overrule it deliberately rather than discover it.

**1. Which scanner endpoint does the sign-in screen read?**

The API offers both a poll (`GET /scanner/scans`) and a live stream (`GET /scanner/scans/stream`).
**This bolt polls `GET /scanner/scans`.** Why: the stream needs `EventSource`, which cannot carry an
`Authorization` header, and every operator-facing route in the station requires a bearer token —
so the stream would 401 in the browser unless the API grew a cookie or a query-token convention,
which is an API change this bolt must not make. The poll carries the bearer token in a normal
header and works today. The polling cadence is the same cadence the strip uses, so one timer drives
both. **The stream remains available for a later bolt** that may widen the auth boundary; the UI's
scanner reading sits behind one small module so that swap is a one-file change.

**2. What does "the scanner is unavailable" mean on the sign-in screen?**

The story's edge case says: "Scanner unavailable → Badge id can be keyed in". The device status
aggregate already answers "is the scanner working" — `devices` contains `scanner` with a state of
`READY`, `UNAVAILABLE` or `UNKNOWN`. **This bolt reads that state** and shows the manual badge field
when the scanner is not `READY`. The manual field is always present but only *offered* (and
highlighted) when the scanner is not ready; with a working scanner the operator is expected to scan.
Nothing is disabled by the scanner's state: a keyed badge id is always acceptable, because refusing
to accept a correct badge id would be a worse failure than letting a fast operator type one.

**3. Where does the batch context in the header come from?**

FR-04 says the header shows batch id, order, machine, shade and the signed-in operator. This bolt
builds the header, but the **batch queue screen is bolt 021's**, so there is no "selected batch" yet.
**The header reads the batch context from the app's own session state**: the selected batch id and
its order number, machine and shade, which the session holds once a batch has been chosen. With no
batch selected, the header shows the **station only** — the story's own edge case. The header
component takes the batch context as a prop, so bolt 021 only has to put the selection into the
session; the header does not change.

**4. What does "sent to sign-in" mean concretely?**

Story 002 says: "Given I am signed out, when I open any weighing screen, then I am sent to
sign-in". **This bolt implements it as a guard around the routed screens**, not as a redirect to a
URL: the app holds a session, and when there is no valid session the sign-in screen is what the app
renders. The sign-in screen is not a modal over the weighing screen; it *is* the screen, so a
signed-out operator can never see a weighing screen at all. When the session expires while the
operator is on a weighing screen, the next guard check returns them to sign-in. The station's API
already enforces the same rule server-side (`requireSession`), so this is the friendly half of a
rule the API already keeps.

### The Five-Second Refresh — and Why It Is Testable Without Waiting

The story's acceptance criterion is: "Given devices change state, when 5 seconds pass, then the
strip shows the change."

The API's device status service already refreshes the five devices **every second**
(`DEVICE_STATUS_REFRESH_MS`) and ages a state out after **five seconds**
(`DEVICE_STATUS_STALE_MS`). So the API sees a device go down within about a second of it going
down.

**The UI's job is to notice that the API's answer has changed.** Two things follow:

- The strip reads `GET /devices/status` on a timer. **The poll interval is 2 seconds**, so the
  worst case between a device changing state and the strip showing it is the API's one-second
  refresh plus the UI's two-second poll — **about three seconds**, comfortably inside the
  story's five.
- **The clock is injected.** The strip's poll loop takes a `now()` function and a timer, exactly as
  `DeviceStatusService` takes a `StatusClock` and a `StatusTimer`. The test drives the timer by
  hand: it moves the clock, fires the callback, and asserts that the strip now shows the new state.
  **No `sleep`, no real waiting, no flake** — the same pattern bolt 015 used for the staleness rule.

The strip also shows the **clock** and the **language**, which the mockup's strip carries (E15). The
clock reads the same injected `now()`, so the test can assert an exact time rather than "roughly
now".

### The Text Table

The text table is a **module of nested, frozen objects**, one per locale, with the English table as
the only one in this bolt. It is designed so that adding a language is adding one object and nothing
else.

The shape is driven by the mockup's own vocabulary, not by a flat key/value bag, because the strings
recur in the same shapes:

- `common.*` — the words that appear alone: "WeighingMS", "Station", "Batch", "Order", "Machine",
  "Operator", "Language", "Clock".
- `header.*` — the header's own labels.
- `strip.*` — the strip: the device labels, the three device states, "Linked", the unknown-link
  wording.
- `signIn.*` — the sign-in screen: the prompt, the keypad labels, the errors.
- `errors.*` — the messages the API's error codes are mapped onto.

The **device labels are the interesting case**. The API sends a `label` with each device
("Scale 3 kg", "Scale 32 kg", "Scanner", "Printer", "OrgaTEX"), and the mockup's strip shows the
same five names. **This bolt does not show the API's label.** It maps the device id onto the text
table's own label. The reason is NFR-13: a label that comes from the server is a string that cannot
be translated, so a French station would show "Scale 3 kg" in English while the rest of the strip
was French. The device **id** is the stable contract; the **label** is presentation and belongs in
the text table. The API's label is still received and kept (the UI does not lose information), but
it is not rendered. This is recorded as a deviation from the API's own `label` field.

**How the table is used.** Components never import a table directly. They import a `useText()` hook
(or the `text` accessor) that returns the table for the current locale. A missing key is a
**development error**, not a silent empty string: the accessor throws with the key's path, so a
half-translated table fails loudly in the test rather than showing a blank on the shop floor.

**How a language is added later.** `locales/en.ts` is one object; `locales/index.ts` maps a locale
code to a table. A later bolt adds `locales/fr.ts` with the same shape and one entry in the map.
The strip's language indicator reads the locale code from that same place, so the switcher and the
table can never disagree about which language is showing.

### The Sign-In Flow, Step by Step

1. The app starts. If a token is held, it calls `GET /auth/me`. If that succeeds, the operator is
   signed in and the routed screen renders. If it fails (no token, expired token, revoked token),
   the operator is **not** signed in.
2. The sign-in screen shows the **badge prompt** and the **PIN keypad**.
3. The badge arrives: either from a scan the API delivered (`OPERATOR_BADGE`) or from the manual
   field. The screen moves to the PIN step.
4. The operator enters the PIN on the keypad and submits.
5. The app calls `POST /auth/sign-in` with `{ badgeId, pin }`.
   - **Success**: the token is kept, the operator's name is known, and the app moves to the routed
     screen.
   - **Failure**: the API answers `401 INVALID_CREDENTIALS`. The screen shows the error from the
     text table and **the operator stays signed out**. The PIN field is cleared, so the next attempt
     starts from nothing.
   - **The API is unreachable**: the screen shows a "cannot reach the station" error from the text
     table and stays signed out. It does **not** report "wrong PIN", because the API never said so.

**The badge id is kept after a wrong PIN.** The operator has already proved they hold the badge by
scanning it; the PIN was the wrong part. Clearing the badge too would make the operator scan again
for their own typo, which on a shop floor is a slow, error-prone loop.

**The keypad is a keypad, not a number field.** It shows a masked preview of the digits entered and
a clear key, and it is fully keyboard-operable (the digits and Backspace are real buttons, so
tabbing and pressing Enter work). **The PIN is never logged, never stored, and never shown in
clear.**

### The Large-Touch Requirement

NFR-07 says touch targets are at least 15 mm, and the mockup's action keys are at least 62 px high.
This bolt's keypad keys are **at least 64 px high and 96 px wide** in CSS pixels, which is above
the mockup's key height and comfortably above the 15 mm minimum on the terminal's density. The
mockup's palette and monospace figures are used for the numbers, so the operator can read them at
1.5 m (NFR-08).

**States are not colour-only.** Every device state carries a text word as well as a colour dot, and
the dot has a shape that differs per state, so the strip is readable in greyscale — which the unit
brief's success criteria demand ("All three results are distinguishable in greyscale").

### The Session Token Is Kept Where It Belongs

The token is kept in **`sessionStorage`**, not `localStorage`. A station terminal is a shared device:
closing the tab should end the session, and `localStorage` would keep the next operator's shift
signed in as the previous one. The token is never written to the URL and never logged.

### Package and Tooling Changes

`src/web` needs a test setup, which it does not have. The additions are the standard, well-known
set for React component testing and are devDependencies only:

- `@testing-library/react` — renders components into a DOM for the tests.
- `@testing-library/user-event` — realistic touch and keyboard interaction, which the keypad tests
  need.
- `@testing-library/jest-dom` — the DOM matchers (`toBeInTheDocument`), so the tests read as
  behaviour rather than as attribute plumbing.
- `jsdom` — the DOM Vitest runs in.
- `vitest` and `@vitest/coverage-v8` — already at the workspace root; the web package gets its own
  `vitest.config.ts` and joins the root `vitest.config.ts` project list.

The **root `vitest.config.ts` gains the `web` project**, and the root `package.json`'s `test` script
gains `--project web`, so `pnpm test` runs everything. The web package's own `package.json` gains a
`test` script so it can be run on its own.

**Vitest 5 note:** the `basic` reporter does not exist in Vitest 5; `dot` is used. This is recorded
because the repo's own instructions call it out.

**Playwright is out of scope.** The story's test expectations say "Playwright (when approved)", and
the coding standard says Playwright runs always need a separate request. This bolt writes
**component tests only**, and says so in the test walkthrough.

### Deliverables

**`src/web/src/text/locales/en.ts`** (new) — the English text table: every visible string in the
app.

**`src/web/src/text/locales/index.ts`** (new) — the locale map and the current-locale accessor.

**`src/web/src/text/text-table.ts`** (new) — the **type** of a text table, derived from the English
table, so a second language is checked against it.

**`src/web/src/text/use-text.ts`** (new) — the hook components use to read the table. A missing key
throws with the key's path.

**`src/web/src/api/api-client.ts`** (new) — the typed client. The **only** module that knows the
API's URLs and the bearer token. Every method returns a typed result or throws a typed
`ApiError` carrying the API's `error.code`.

**`src/web/src/api/device-status.ts`** (new) — the types of `GET /devices/status`, and the
mapping from the API's device states onto the text table's states.

**`src/web/src/api/auth.ts`** (new) — the sign-in, sign-out and session-check calls.

**`src/web/src/api/scanner.ts`** (new) — the badge scan calls.

**`src/web/src/session/session-store.ts`** (new) — the session: the token, the signed-in operator and
the selected batch context. Held outside React so the API client and the session agree on one
token.

**`src/web/src/session/session-context.tsx`** (new) — React's view of the session store.

**`src/web/src/features/app-shell/AppShell.tsx`** (new) — the frame: header, routed screen, status
strip.

**`src/web/src/features/app-shell/Header.tsx`** (new) — the header (E1).

**`src/web/src/features/app-shell/StatusStrip.tsx`** (new) — the status strip (E15).

**`src/web/src/features/app-shell/use-device-status.ts`** (new) — the strip's poll loop, with the
injected clock and timer.

**`src/web/src/features/sign-in/SignInScreen.tsx`** (new) — the sign-in screen.

**`src/web/src/features/sign-in/PinKeypad.tsx`** (new) — the large-touch keypad.

**`src/web/src/features/sign-in/use-sign-in.ts`** (new) — the sign-in flow's logic, kept out of the
component so it can be tested without a DOM.

**`src/web/src/App.tsx`** (modified) — the real app: the guard, the routes, the shell.

**`src/web/src/main.tsx`** (modified) — mounts the real app.

**`src/web/src/styles/app.css`** (new) — the device palette, the monospace figures, the strip, the
header and the keypad, taken from the mockup's tokens.

**`src/web/vitest.config.ts`** (new), **`src/web/src/test/setup.ts`** (new) — the test setup.

**`vitest.config.ts`** (root, modified) and **`package.json`** (root, modified) — the `web` project.

**`src/web/package.json`** (modified) — the test dependencies and the test script.

### Files That Are Not Touched

- **`src/api/**`** — no API change. Every route this bolt needs already exists.
- **`src/shared/**`** — no shared type is needed. The API's shapes are used at the client boundary
  and the UI's own types live beside the UI.
- **`memory-bank/**/unit-brief.md`** and **`requirements.md`** — shared with other bolts; they are
  written after the merge.
- **The mockup's prototype chrome** — the screen switcher, the simulate buttons, the question pins
  and the page theme (`ui-analysis.md` section 0). The device screen's dark palette is kept; the
  page around it is not built.

### Dependencies

- **003-operator-and-audit** — the operator and audit unit. Its `/auth` routes are what the sign-in
  screen calls. Required by the bolt's frontmatter and satisfied.
- **015-device-integration** — the device status aggregate and the scanner adapter. Its
  `/devices/status` and `/scanner/scans` routes are what the strip and the badge prompt read.
  Required by the bolt's frontmatter and satisfied.
- **No new unit.** The new packages are devDependencies of the web package only.

### Acceptance Criteria

Story 001 — app shell and status strip:

- [ ] The header shows the batch, the station and the signed-in operator when a batch is open
- [ ] With no batch selected, the header shows the station only
- [ ] The strip carries five indicators: both scales, the scanner, the printer and the OrgaTEX link
- [ ] The strip also carries the language and the clock
- [ ] Within five seconds of a device changing state, the strip shows the change — proved with an
      injected clock, never a sleep
- [ ] Every piece of visible text comes from the text table; no string literal appears in a component
      or in logic — proved by a test that scans the source for literals

Story 002 — operator sign-in screen:

- [ ] The scanner's badge scan fills the badge field and moves the screen to the PIN step
- [ ] The PIN keypad has large touch targets and is fully keyboard-operable
- [ ] A wrong PIN shows an error from the text table and the operator stays signed out
- [ ] A signed-out operator who opens any weighing screen is sent to sign-in
- [ ] When the scanner is unavailable, the badge id can be keyed in by hand

Whole bolt:

- [ ] Type check, lint and format check clean
- [ ] The whole repository's test suite passes; `src/web` goes from zero test files to a non-zero
      count
- [ ] The API is not modified
- [ ] The three stage artifacts exist and describe what was built

### Technical Approach

- **Test-first**, per the coding standard: the business logic (the text accessor, the session store,
  the sign-in flow, the device-status mapping, the poll loop) gets its tests before its code.
- **The API client is the only place that knows the URLs.** The components deal in typed values.
- **The clock is injected everywhere a time is read**, so no test waits and no rule depends on
  `Date.now()`.
- **No floating point and no weights** in this bolt — the strip and the header carry instants,
  names and states.
- **Widening rule respected:** no existing API method is repurposed and no existing field is
  renamed. The UI only reads.
- **Escape all text from the API.** React escapes by default; the UI uses no `dangerouslySetInnerHTML`
  anywhere, and the lint rule for that is added so it cannot creep in.
- **Accessibility:** labelled controls, keyboard operation, focus rings, `aria-live` on the sign-in
  error and on the scanner-unavailable notice, and states that are not colour-only.

### Commands That Need Approval

1 - **Vitest unit and component tests**: covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **A dependency install** (`pnpm install` in `src/web` for the test libraries) — this is needed to
   write the tests at all, and it changes `pnpm-lock.yaml`.

### Risks and Open Points

- **The scanner poll and the strip poll are two timers.** They could share one, but they are
  different concerns (a scan arrives rarely, the strip is watched continuously), so they stay
  separate and each is individually injectable. A later bolt may merge them.
- **The device `label` from the API is deliberately not rendered.** This is a deliberate deviation
  from the API's own field, made for NFR-13. It is called out here and in the implementation
  walkthrough so it is a decision and not an oversight.
- **The batch context is a prop, not a fetch.** The header does not call `/batches` itself: the
  queue screen (bolt 021) owns the selection, and the header reads the selection from the session.
  Until bolt 021 lands, the header shows the station only, which is the story's own edge case.
- **The route table is thin.** Only the sign-in screen and a placeholder "weighing" screen exist in
  this bolt, because the weighing screens are bolts 021, 028, 029 and 030. The guard and the shell
  are built so those bolts add a route and nothing else.

### Out of Scope

The batch queue screen (bolt 021), the recipe rail, the live readout, the band bar, the status
messages, the action keys, the overshoot panel, the completion and ticket screens, the supervisor
screens (bolts 021, 028, 029, 030, 033), the error and degraded states (bolt 031), the
accessibility pass as a separate story (bolt 031), and Playwright end-to-end tests (needs the
operator's approval and the whole flow, which lands later).
