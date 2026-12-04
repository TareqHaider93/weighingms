---
stage: test
bolt: 019-weighingms-weighing-station-ui
created: 2026-12-04T15:10:00Z
---

## Test Walkthrough: weighing-station-ui (bolt 019: the app shell, the status strip and the sign-in screen)

### Summary

The web package goes from **zero test files to fifteen**: **147 tests, all passing**. The repository's whole
suite is **112 files and 1621 tests**, all passing. The type check, the lint and the format check are clean
across `shared`, `api` and `web`.

Every acceptance criterion in the plan is covered by a named test, and the criterion that is hardest to
check honestly — *"every visible text comes from a text table, not literals in logic"* — is proved by a test
that **reads the source of every component and every piece of logic** and fails when it finds a string that
could reach the operator's eyes. It is not a check that the table covers the words it knows about; it is a
check of the other direction, and it is the one that would actually catch a literal.

Two defects were found by the tests during this stage, and both are fixed:

- **A stale closure in the badge-scan poll** that made a badge scanned during PIN entry replace the badge
  and discard the PIN being typed. This was in the interrupted draft's code.
- **A test that depended on the working directory**, which passed when the suite was run from `src/web` and
  failed when it was run from the repository root. The root `pnpm test` runs the workspace from the root, so
  this was a real failure of the whole-suite command, not a hypothetical one.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The web package's suite | `pnpm --filter @weighingms/web test` | 15 files, 147 tests, all passing |
| The whole repository's suite | `pnpm test` | 112 files, 1621 tests, all passing |
| Coverage | `pnpm --filter @weighingms/web exec vitest run --coverage` | all files 91.66% statements / 87.57% branches / 90.56% functions / 92.07% lines, against a threshold of 80% |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5; `dot` is used throughout, as the
repository's own instructions call out. The web package's own `test` script is `vitest run --reporter=dot`.

**The suite is run from both places.** The web package can be run on its own (`pnpm --filter @weighingms/web
test`, from the package's own directory) and the whole repository runs it as part of `pnpm test` from the
root. Both were checked, and one test was fixed because it only held in the first.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/text/no-literals.test.ts` | 2 | The proof that no visible text is a literal in the code. |
| `src/text/text-table.test.ts` | 11 | Reading a path, filling a placeholder, freezing. |
| `src/text/use-text.test.ts` | 9 | The locales, the reader, the missing-key failure. |
| `src/api/api-client.test.ts` | 11 | The URLs, the bearer token, the error body, the unreachable station, the 204. |
| `src/api/auth.ts` (test) | 6 | The three auth routes and telling a refused credential from any other failure. |
| `src/api/scanner.test.ts` | 8 | The scan types, reading the scans, picking out the badge codes. |
| `src/api/badge-scan.test.ts` | 4 | The scan port: the badge numbers, and saying the station could not be read. |
| `src/api/device-status.test.ts` | 9 | The five devices, the three states, turning the snapshot into the strip. |
| `src/session/session-store.test.ts` | 9 | The token, the operator, the batch, the listeners, no storage at all. |
| `src/features/app-shell/Header.test.tsx` | 7 | The header's fields, the station-only case, and that every word comes from the table. |
| `src/features/app-shell/StatusStrip.test.tsx` | 11 | The five indicators, the language, the clock, the greyscale shapes, the failed read. |
| `src/features/app-shell/use-device-status.test.tsx` | 7 | The poll, and the five-second rule with no waiting. |
| `src/features/sign-in/PinKeypad.test.tsx` | 11 | The keys, the masking, the keyboard, the touch targets. |
| `src/features/sign-in/SignInScreen.test.tsx` | 17 | The whole sign-in flow: the badge, the PIN, the errors, the session. |
| `src/App.test.tsx` | 5 | The guard. |
| **Total** | **147** | |

### The No-Literals Rule, and How It Is Proved

This is the acceptance criterion that cannot honestly be checked by reading the table, so it is checked by
reading the **code** instead.

`src/text/no-literals.test.ts` walks the source of every file under `api/`, `features/`, `session/` and
`text/`, **strips the comments**, pulls out every string literal, and fails when it finds one that could
reach the operator's eyes and is not a table lookup.

Three kinds of string are not the rule's business, and each exclusion is deliberate:

- **A string in a comment.** Comments explain why, and they are written in words. A word in a comment never
  reaches the screen.
- **A module path.** `"./api-client"` is not shown to anybody.
- **A path into the text table.** `"signIn.title"` is the rule's own goal: a component asking the table for
  a word is doing the right thing. A path is checked against the **English table itself**, so it stays true
  when a second language is added. A path with an interpolation (`"strip.devices.${deviceId}"`) is checked on
  its static parts: the group it names has to be a group of the table.

Everything else on the allow-list is a **technical string**: an API route, a storage key, an error code, a
device state, a CSS class, a keypad key identifier, or the shape of the clock. **None of them is a word the
operator reads.**

The rule caught three things during this stage, all of which were fixed by moving the word into the table
rather than by adding an exception:

- The API client's "the station could not be reached" and "the station answered {status}" messages, which
  became `errors.stationUnreachable` and `errors.unexpected` in the table.
- The separator "·" between the strip's items, which became `common.separator`.
- The keypad's digits, the mask "•" and the backspace glyph "⌫", which became the `keypad.*` group.

**The `locales` folder is excluded**, and only that folder: the table is where the words are *supposed* to
be, so checking it against itself would prove nothing.

### Acceptance Criteria, One by One

**Story 001 — the header shows the batch, the station and the signed-in operator.**

Met. "shows the batch, the order, the machine and the shade when a batch is open" asserts all four fields
plus the station and the operator. "shows the station only when no batch is selected" is the story's own edge
case, and "leaves out the batch fields the session does not know" covers the partial case, so a field the
session does not hold is left out rather than shown empty.

**Story 001 — the strip carries five indicators, the language and the clock.**

Met. "carries both scales, the scanner, the printer and the OrgaTEX link" asserts all five by name, and
"carries the language and the clock" asserts the other two. "shows the OrgaTEX indicator once, and not twice"
guards the one bug this bolt actually had: the OrgaTEX entry was rendered both in the indicators list and by
its own component.

**Story 001 — within five seconds of a device changing state, the strip shows the change.**

Met, and proved **without any waiting**. The test fires the injected timer by hand:

```
state.snapshot = snapshotOf({ printer: "UNAVAILABLE" });
timer.tick();   // two seconds
timer.tick();   // four seconds
expect(screen.getByText(/Printer · Unavailable/)).toBeInTheDocument();
```

Four seconds of UI poll, plus the API's own one-second refresh, is inside the story's five. A second test
pins the cadence itself: `expect(DEVICE_STATUS_POLL_MS).toBeLessThanOrEqual(4_000)`. **No `sleep` appears
anywhere in the web tests**, and none of them can be flaky because of how fast the machine is.

**Story 001 — every piece of visible text comes from the text table, not literals in logic.**

Met, by the source-scanning rule described above. The header also has its own check ("takes every word from
the text table"), and the API's device `label` is deliberately not rendered — the id is the contract and the
label is presentation, which is why the strip's words are the table's own.

**Story 002 — the scanner's badge scan fills the badge field and moves the screen to the PIN step.**

Met. "moves to the PIN step when a badge is scanned" and "puts the scanned badge in the badge field" both
fire the poll by hand and assert the result.

**Story 002 — the PIN keypad has large touch targets and is fully keyboard-operable.**

Met. "has large touch targets on every key" asserts the rendered height and width of every key against the
mockup's 62 px and NFR-07's 15 mm. "is fully keyboard-operable: every key is a real button" and "can be
reached and pressed with the keyboard alone" walk to the keypad with the keyboard and press Enter.

**Story 002 — a wrong PIN shows an error and the operator stays signed out.**

Met. "shows an error and stays signed out when the PIN is wrong" asserts the error text **and** that the
session holds no token and no operator. "clears the PIN after a wrong one" and "keeps the badge after a wrong
PIN" cover the two halves of the deliberate decision: the PIN is cleared so the next attempt starts from
nothing, and the badge stays so the operator does not scan again for their own typo.

**Story 002 — a signed-out operator who opens any weighing screen is sent to sign-in.**

Met, in `App.test.tsx`: "sends a signed-out operator to the sign-in screen", "does not show a weighing screen
to a signed-out operator", "sends the operator to sign-in when the held token is no good", and "does not show
a weighing screen before it knows whether there is a session".

**Story 002 — when the scanner is unavailable, the badge id can be keyed in by hand.**

Met. "offers the manual entry when the badge reader is not working" and "does not offer the manual entry when
the badge reader is working" cover both sides. "lets the operator key the badge number in by hand" proves the
field works. This is also the behaviour that the session-guarded scan route produces in practice, so the
story's edge case is the *real* behaviour here and not a corner — see the open point below.

**The whole bolt — the API is not modified.**

Met by inspection: `git status` on the branch shows no change under `src/api/`.

**The whole bolt — `src/web` goes from zero test files to a non-zero count.**

Met: fifteen files, 147 tests.

### The Two Defects the Tests Found

**1. The stale closure in the badge-scan poll.**

The interrupted draft started the poll in the component, once, with
`eslint-disable react-hooks/exhaustive-deps`, and it captured an `onScan` whose `step` was frozen at
`"badge"`. A badge scanned while the operator was typing their PIN therefore **replaced the badge and threw
away the PIN**.

The test "does not take a badge that is scanned while the PIN is being typed" failed against that code and
passes now. The fix moves the poll loop into `useSignIn` and reads the live step through a ref, which is
written in an effect rather than during the render.

This is worth calling out because it is the kind of bug that only appears on a shop floor under load, and
because the fix is in the *logic*, not in the test.

**2. A test that depended on the working directory.**

The no-literals rule found its sources with `join(process.cwd(), "src")`. That is right when the suite runs
from `src/web` and wrong when it runs from the repository root — which is what `pnpm test` does. The rule
now finds the sources from the test file's own location, so it holds in both places. A rule that only holds
in one of the two is a rule that is quietly broken half the time.

### The Tests That Were Wrong

Two tests were wrong when they were first written, and both were corrected against the plan rather than
against the code:

- **"shows nothing at all until it knows whether there is a session"** asserted that the sign-in screen was
  absent before the session check finished. But `useEffect` runs before `render` returns, so the check has
  already started by the time the test can look. The test now asserts what actually matters: that no
  **weighing** screen is shown before the check finishes.
- **"never shows the PIN in clear"** read the whole container's text, which contains the digit key labels
  concatenated — "1234" is the keypad's own labels, not the PIN. The test now reads the masked preview only,
  which is where the PIN would actually appear.

### The Fakes

`src/web/src/test/fakes.ts` holds three:

- **`createFakeTimer()`** — `start`, `stop`, `tick`, `isRunning`. The scan poll and the status poll both run
  on it, so a test decides exactly when the app asks the station again.
- **`createFakeClock()`** — a `now()` the tests move by hand.
- **`createFakeApiClient()`** — answers routes by path and method, records every call, and throws a **real
  `ApiError`** so that a test which needs `INVALID_CREDENTIALS` gets the same type the production client
  throws. A test that threw a plain `Error` with a `code` property would have passed while the production
  code path failed: `toSignInError` checks `error instanceof ApiError`.

### Notes

- **Playwright is out of scope.** The story's test expectations say "Playwright (when approved)", and the
  coding standard says Playwright runs always need a separate request. This bolt writes **component tests
  only**. The end-to-end flow lands with the weighing screens, and the Playwright suite should be written
  then, when there is a whole flow to drive.
- **The tests were written test-first**, per the coding standard, and run only after the plan was approved.
- **No package was installed, no container was built and no database was touched** by this bolt. The only
  dependency change is the web package's devDependencies for the test libraries, and `pnpm-lock.yaml`.
- **The API's routes were read, not guessed.** The route files under `src/api/src/auth/`,
  `src/api/src/devices/` and `src/api/src/scanner/` were read before the calls were written, and the client's
  own tests assert the exact paths.
- **The machine's timezone is UTC+6**, so the clock test builds a **local** date rather than a UTC one. A UTC
  instant would have made the test wrong by six hours on this machine and right on a machine in UTC.
- **The scan port's limitation is a test, not a hope.** "says the station could not be read when the read is
  refused" covers the case that the sign-in screen actually meets today, because the scan route is behind the
  session guard — see the open point below.

### The One Open Point

**The badge scan cannot arrive over the API while the operator is signed out.** All three of the API's scan
routes are behind `requireSession`, and the sign-in screen is shown exactly when there is no session. The
screen therefore shows the manual badge field and says the reader is not working — which is the story's own
edge case, and is honest rather than a silent failure — until the API grows an unauthenticated route that
reports only `OPERATOR_BADGE` codes.

This is a decision for a human, and it is recorded in the implementation walkthrough. The port
(`api/badge-scan.ts`) is where the change would land, and it would be a change of one factory rather than a
change of the screen.
