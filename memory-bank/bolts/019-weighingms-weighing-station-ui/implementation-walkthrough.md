---
stage: implement
bolt: 019-weighingms-weighing-station-ui
created: 2026-12-04T15:05:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 019: the app shell, the status strip and the sign-in screen)

### Summary

Bolt 019 is the **first UI bolt** of the WeighingMS project. `src/web` was an empty package: a placeholder
`App.tsx`, a `main.tsx` and a `package.json` that already declared React 19 and Vite, with no source and no
tests. This bolt gives that package a real application — a frame for the station, a status strip that says
whether the hardware is working, and the way in.

Two stories, two jobs:

1. **001-app-shell-and-status-strip** — the header (batch, station, operator) and the status strip (two
   scales, scanner, printer, OrgaTEX link, language, clock).
2. **002-operator-sign-in-screen** — the badge scan prompt and the large-touch PIN keypad, with the guard
   that sends a signed-out operator to sign-in.

The bolt adds 22 source files and 15 test files to `src/web`, and joins the web package to the repository's
Vitest workspace. **No API change, no shared-type change, no database.** Every route the UI calls already
existed and was read from the route files rather than guessed.

The two things worth a reviewer's attention are the **badge-scan port** (the API's scan routes are behind
the session guard, and the sign-in screen is shown when there is no session — see *The Scan Route Is Behind
the Session Guard* below) and the **stale-closure bug in the badge poll**, which the previous agent's
implementation carried and this bolt fixed (see *What Changed From the Interrupted Draft*).

### The Layout

| File | What it holds |
|---|---|
| `src/text/locales/en.ts` | The English text table: every visible string in the app. |
| `src/text/locales/index.ts` | The locale map and the current-locale accessor. |
| `src/text/text-table.ts` | The **type** of a text table, derived from the English table; the path reader and the placeholder filler. |
| `src/text/use-text.ts` | The hook components use to read the table. |
| `src/api/api-client.ts` | The typed client. The **only** module that knows the API's URLs and the bearer token. |
| `src/api/auth.ts` | The sign-in, sign-out and session-check calls. |
| `src/api/device-status.ts` | The types of `GET /devices/status` and the mapping onto the text table's states. |
| `src/api/scanner.ts` | The scan calls and the badge-code filter. |
| `src/api/badge-scan.ts` | **The badge-scan port.** The one way the sign-in screen hears about a scan. |
| `src/session/session-store.ts` | The session: the token, the operator and the selected batch. Held outside React. |
| `src/session/session-context.tsx` | React's view of the store. |
| `src/features/app-shell/AppShell.tsx` | The frame: header, routed screen, status strip. |
| `src/features/app-shell/Header.tsx` | The header (mockup element E1). |
| `src/features/app-shell/StatusStrip.tsx` | The status strip (mockup element E15). |
| `src/features/app-shell/use-device-status.ts` | The strip's poll loop, with the injected timer. |
| `src/features/app-shell/format-clock.ts` | The clock's formatting, and the unknown value. |
| `src/features/app-shell/timer.ts` | The timer port, and the real timer. |
| `src/features/sign-in/SignInScreen.tsx` | The sign-in screen. |
| `src/features/sign-in/PinKeypad.tsx` | The large-touch keypad. |
| `src/features/sign-in/use-sign-in.ts` | The sign-in flow's logic, kept out of the component. |
| `src/App.tsx` | The guard, the routes and the shell. |
| `src/styles/app.css` | The device palette, the monospace figures, the header, the strip and the keypad. |
| `src/test/setup.ts`, `src/test/fakes.ts` | The test setup and the fakes: the fake timer, the fake clock, the fake client. |

### The API Calls, and What Each One Is For

Every route below was read from the API's own route file. Nothing was guessed.

| Method | Path | What it does | Called by |
|---|---|---|---|
| POST | `/auth/sign-in` | `{ badgeId, pin }` → `{ token, expiresAt, operator }`; `401 INVALID_CREDENTIALS` on a wrong badge or PIN | `use-sign-in.ts` |
| GET | `/auth/me` | → `{ operatorId, name, role }`; `401` when the token is no good | `App.tsx` (the guard, on start-up) |
| POST | `/auth/sign-out` | Revokes the session; answers `204` with no body | `App.tsx` (the guard, when the check fails) |
| GET | `/devices/status` | → `{ devices, orgatexLinkAt, readAt }` | `use-device-status.ts` (the strip's poll) |
| GET | `/scanner/scans` | → `{ scans, failures }` | `api/badge-scan.ts` (the scan port) |

**`POST /auth/sign-in` is the only unauthenticated operator-facing route in the whole API.** Everything else
is behind `requireSession`, and that one fact shapes the design of the badge scan — see the next section.

### The Scan Route Is Behind the Session Guard

This is the bolt's central finding, and it is a genuine contradiction in the specifications rather than a
gap in the implementation.

**The story** says: "Given the scanner delivers my badge, when the PIN keypad is shown, then I can enter my
PIN with large touch keys", with the edge case "Scanner unavailable → Badge id can be keyed in".

**The API** guards all three scan routes (`GET /scanner/scans`, `GET /scanner/scans/stream`,
`GET /scanner/last`) with `requireSession`.

**The sign-in screen is shown exactly when there is no session.** So the route the sign-in screen needs is the
one route the sign-in screen cannot call.

The plan's ambiguity 2 assumed the device-status aggregate could answer "is the scanner working" for the
sign-in screen. It cannot: `GET /devices/status` is behind the guard too, for the same reason.

**The resolution, in three parts:**

1. **The API is not changed.** An acceptance criterion of this bolt is that the API is not modified, and
   adding an unauthenticated scan route would weaken a guard that exists on purpose. The badge number is
   printed on the badge and is not a secret — but the API cannot tell "a badge is being scanned" from "an
   operator is reading the scan queue", and it protects the second with a session.
2. **The scan feed goes behind a port.** `api/badge-scan.ts` defines `BadgeScanReader`:
   ```ts
   export interface BadgeScanReader {
     readonly read: () => Promise<BadgeScanReading>;
   }
   export interface BadgeScanReading {
     readonly badgeIds: readonly string[];
     readonly isReachable: boolean;
   }
   ```
   The sign-in screen depends on the **port**, never on the route. The default implementation polls
   `GET /scanner/scans` and reports `isReachable: false` when the API refuses. A later bolt that adds an
   unauthenticated badge-scan route supplies a different reader **in one factory** — the screen does not
   change, and neither does its test.
3. **The story's edge case is what happens meanwhile.** While there is no session the reader cannot read, so
   the screen says the badge reader is not working and offers the manual badge field. That is the story's own
   edge case, handled honestly, rather than a screen that silently pretends no badge will ever arrive.

**This needs a human decision.** The right fix is a small widening of the API's scan boundary — an
unauthenticated route that reports **only** `OPERATOR_BADGE` codes, and nothing else — and it belongs to
bolt 015 (device integration), which owns the scanner. Until then the badge prompt is honest about not
working. This is the one open point in the bolt.

### The Text Table

**Every piece of visible text comes from a text table**, and the rule is proved by a test rather than by
inspection (see the test walkthrough). The organisation:

- **One frozen object per locale**, in `text/locales/`. `en.ts` is the only one in this bolt; `index.ts` maps
  a locale code to a table and names the default.
- **Nested groups**, not a flat bag, because the strings recur in the same shapes: `common.*` (the words that
  appear alone), `header.*`, `strip.*`, `signIn.*`, `keypad.*` and `errors.*`.
- **`TextTable` is derived from the English table** (`typeof import("./locales/en").en`), so a second language
  is checked against the first **at compile time**. A missing key in a French table is a build error, not a
  blank on the shop floor.
- **A missing key throws with its path.** `readText` raises `The text table has no key "signIn.nothing"` —
  a development error, caught in the test, never shown to an operator.
- **`deepFreeze`** freezes the table all the way down, not only at the top. A table whose nested groups can
  still be written to is a table where one screen's word can be changed under another screen's feet. The
  helper keeps the literal types, which `Object.freeze` would widen.
- **`useText()` is the only way a component reads a word.** Components never import a table directly.

The **placeholders** are written `{name}` rather than `%s`, so a translator sees a whole sentence and can move
the parts around.

Two details that are easy to miss and were worth fixing:

- **The API's device `label` is deliberately not rendered.** The API sends a label ("Scale 3 kg", "Scanner")
  with each device. The UI maps the device **id** onto the text table's own label instead, because a label
  that comes from the server is a string that cannot be translated: a French station would show "Scale 3 kg"
  in English while the rest of the strip was French. The id is the stable contract; the label is
  presentation. The API's label is still received — the UI does not lose information — it is just not shown.
- **The `ApiError`'s messages also come from the table.** They are developer-facing (they go to a log, not to
  the screen), but keeping them in the table means the "no literals" rule needs no exception for them.

### The Five-Second Rule, and How It Is Provable Without Waiting

The story: "Given devices change state, when 5 seconds pass, then the strip shows the change".

The API's device-status service already refreshes the five devices **every second**
(`DEVICE_STATUS_REFRESH_MS = 1_000`) and ages a state out after five seconds. So the API sees a device go
down within about a second of it going down.

**The UI's job is to notice that the API's answer has changed.** The strip polls `GET /devices/status` every
**two seconds** (`DEVICE_STATUS_POLL_MS`), so the worst case between a device changing state and the strip
showing it is the API's one-second refresh plus the UI's two-second poll — **about three seconds**,
comfortably inside the story's five.

**The timer is injected.** The poll runs on a `Timer` port (`features/app-shell/timer.ts`) with a real
implementation and a fake one for the tests. The test fires the poll by hand. **No `sleep`, no real waiting,
no flake** — the same pattern bolt 015 used for the staleness rule. The test asserts the change is visible
after two ticks (four seconds of UI poll, plus the API's own refresh) and separately asserts that
`DEVICE_STATUS_POLL_MS <= 4_000`, so the rule is checked as well as the behaviour.

### The Session Token Is Kept in `sessionStorage`

A station terminal is a shared device. Closing the tab should end the session, so the token is kept in
`sessionStorage`, not `localStorage` — otherwise the next operator's shift would be signed in as the
previous one. The token is never written to the URL and never logged.

The store keeps the token **in memory as well**, so a caller that hands the store no storage at all (a test,
or a browser with storage disabled) still has a working session. This is the *widen, don't repurpose* rule
applied to the store: `getToken()` answers the same thing as before, it just no longer depends on storage
being present.

### Accessibility, and the Shop Floor

- **The keypad's keys are at least 78 px high and 96 px wide**, above the mockup's 62 px action keys and
  comfortably above NFR-07's 15 mm minimum.
- **The digits are monospace with tabular numerals**, so the operator can read them at 1.5 m (NFR-08).
- **The PIN is never shown in clear.** The preview shows masked dots, and the digits on the keys are the
  keypad's own labels — a test reads the preview only, because the concatenated key labels legitimately
  contain the digits.
- **Every device state carries a word as well as a dot**, and the dot's **shape** differs per state (filled
  circle, hollow circle, square), so the strip is readable in greyscale — which the unit brief's success
  criteria demand.
- **The keys are real `<button>` elements**, so tabbing and pressing Enter work. A test walks to the keypad
  and presses Enter, rather than simulating a click.
- **`role="status"`** on the scanner-unavailable notice and **`role="alert"`** on the sign-in error, so a
  screen reader says them.
- **`prefers-reduced-motion`** turns the scanning beam's animation off.

### The Guard

The story: "Given I am signed out, when I open any weighing screen, then I am sent to sign-in".

**It is a guard around the routed screens, not a redirect to a URL.** The app holds a session; when there is
no valid session, the sign-in screen **is** the screen. It is not a modal over the weighing screen, so a
signed-out operator can never see a weighing screen at all. When the session expires while the operator is on
a weighing screen, the next guard check returns them to sign-in.

The station's API enforces the same rule server-side (`requireSession`), so this is the friendly half of a
rule the API already keeps. The guard asks `GET /auth/me` on start-up: it succeeds, the operator is signed in;
it fails (no token, expired token, revoked token), the session is cleared and the sign-in screen is shown.

### What Changed From the Interrupted Draft

The previous agent was interrupted partway through the implement stage. Its code was a good starting point —
the API client, the text table, the shell, the strip and the keypad were all there — but four things were
finished or corrected:

1. **The badge-scan poll had a stale-closure bug.** The poll was started once, in the component, with
   `eslint-disable react-hooks/exhaustive-deps`, and it captured an `onScan` whose `step` was frozen at
   `"badge"`. A badge scanned while the operator was typing their PIN therefore **replaced the badge and
   discarded the PIN being typed** — the worst possible failure on a shop floor, and exactly the kind that
   only shows up under load.

   The fix moves the poll loop **into `useSignIn`** and reads the live step through a ref. The ref is
   written in an effect rather than during the render, because a render must not change what a ref holds.
   `onScan` now has no dependencies at all.

   This was found by a test, not by reading: "does not take a badge that is scanned while the PIN is being
   typed" failed against the interrupted draft and passes now.

2. **The PIN moved into the flow.** `useSignIn` owns the PIN, so the wrong-PIN case clears it in one place.
   A PIN held by the component would have to be cleared by the component, and the component would then have
   to know about the failure.

3. **The "Clear" key was separated from the backspace.** "⌫" removes one digit; "Clear" removes them all.
   They are different actions and an operator with a gloved hand needs both.

4. **The screen title became "Operator sign-in".** It was "Sign in", which is also the submit button's label,
   so the page had two elements with the same accessible name.

Two smaller corrections: the **session token** was read only from storage, which made a store built without
storage answer "no token" after a successful sign-in; and the **`SessionProvider` wrote its mirror inside the
effect's body**, which the React 19 lint rules rightly reject as a cascading render. The mirror is now seeded
from the store at mount and written only in the subscription callback.

### What Was Not Built

Deliberately out of scope, per the plan:

- **The batch queue screen, the recipe rail, the live readout, the band bar, the action keys, the overshoot
  panel, the completion and ticket screens, the supervisor screens and the degraded states** — bolts 021,
  028, 029, 030, 031 and 033.
- **A route table with real screens in it.** Only the sign-in screen and a placeholder weighing screen exist.
  The guard and the shell are built so those bolts add a route and nothing else.
- **Playwright end-to-end tests.** They need the operator's approval and the whole flow, which lands later.
- **The mockup's prototype chrome** — the screen switcher, the simulate buttons and the page theme. The
  device screen's dark palette is kept; the page around it is not built.

### The Boundary Kept

- **`src/api/**` is not touched.** No route was added, widened or changed. The UI only reads.
- **`src/shared/**` is not touched.** The API's shapes are used at the client boundary; the UI's own types
  live beside the UI.
- **`memory-bank/**/unit-brief.md` and `requirements.md` are not touched.** They are shared with the other
  bolts in the unit and are written after the merge.
- **The UI decides nothing.** The only thing it decides is when to ask again, which is a display cadence
  rather than a business rule. The station's rules are the server's rules.
