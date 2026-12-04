# Bolt 029 — Implementation plan

**Bolt:** `029-weighingms-weighing-station-ui`
**Unit:** `011-weighingms-weighing-station-ui`
**Stories:** `005-weighing-header-and-preconditions`, `008-weighing-action-keys`, `009-overshoot-panel-and-override-form`
**Type:** simple-construction-bolt — plan → implement → test

---

## 1. What the three stories ask for, and what will be built

### Story 005 — weighing header and preconditions

| Acceptance criterion | What will satisfy it |
|---|---|
| Given Yellow RGB is active, when the header is shown, then the Precision Scale badge shows "automatic" with no way to change it | A `WeighHeader` component carrying the chemical name, the meta line (code, lot, container, tare) and a scale badge whose mode word is `automatic`. The badge is a `<span>`, not a `<button>` — there is no handler and nothing to change it with. The scale it names is the **derived** scale: `view.selectedScale` from the API (the rule selects it), never a choice the operator makes (FR-11, FR-14). |
| Given identity, lot or container are unconfirmed, when the screen is shown, then each shows what is missing | A `PreconditionPanel` with one row per precondition. Each row shows the precondition's name, its state (a word + a glyph, so it is readable in greyscale), and **what is missing** — e.g. identity unverified says the barcode has not been scanned; lot unconfirmed says the lot is not confirmed and names the *proposed* lot as the thing to confirm; container unconfirmed says no container has been confirmed. The state comes from `component.preconditions`, which the session view carries. |
| Given a wrong dyestuff is scanned, when it is checked, then a clear mismatch message is shown | The identity check calls `POST .../identity`. The API answers `422` with code `IDENTITY_MISMATCH`. The screen catches that `ApiError` and shows a dedicated mismatch message in the precondition panel and in the alert region — it does **not** show the generic failure text. The mismatch text is a text-table entry, so it can be translated. |

**The badge is not a control.** FR-14 says there is no manual scale choice and the API has no route that sets the scale, so the UI offers none.

### Story 008 — weighing action keys

| Acceptance criterion | What will satisfy it |
|---|---|
| Given the result is not ACCEPTABLE or a precondition is missing, when the screen is shown, then OK is disabled | The OK key's enabled state is computed by a pure function `canConfirmNow(...)` over: the live reading's classification (`ACCEPTABLE`), the three precondition states, and the server's own gate verdict when the API has given one. **The gate is the server's answer**, read from `GET .../gate`; the UI does not re-derive the rule. |
| Given I press Re-tare, when it completes, then the weight reads zero | The Re-tare key calls `POST /scales/:scaleId/tare` with the weighing context. The answer carries the new reading, and the screen shows it: the tare is the gross weight the scale now treats as zero. The screen asks for a fresh reading after the tare so the readout shows the zeroed weight. |
| Given I press Quit, when I confirm, then the component returns to pending | The Quit key asks for a confirmation (an in-app confirmation panel, not the browser's `confirm()`), then calls `POST .../components/:chemicalId/quit`. The API returns the session with the component back at `PENDING` and the preconditions cleared; the screen shows that answer. |
| Given the server refuses a confirmation, when OK was pressed, then its reason is shown | The OK key calls `POST .../confirm` with the live reading. A refusal is a `422` whose `details.reasons` names **every** missing condition and whose `details.message` is the server's own sentence. The screen shows the server's reasons, one per line, in the blocked-confirmation panel that bolt 031 already built (`features/errors/`). The reason is the API's, not the UI's. |

**Double press on OK** (the story's edge case) produces one record: the confirm action is guarded by an in-flight flag, and the API itself refuses a second confirmation with `WEIGHING_RECORD_EXISTS`. Both are covered.

### Story 009 — overshoot panel and override form

| Acceptance criterion | What will satisfy it |
|---|---|
| Given the result is OVER, when the screen is shown, then the surplus panel shows the surplus and no recalculated targets | A `SurplusPanel` showing the surplus **amount and percent only** — the shared kernel's own `Surplus` (amount in mg, percent of target), formatted with the scale profile. **No recalculated targets**: the mockup's recalculation table is not adopted (D-13), and the API deliberately has no route that changes a component's target. The panel is shown only when the result is `OVER`; otherwise it is not rendered at all. |
| Given Supervisor override is pressed, when the form opens, then it requires a supervisor PIN and a reason | An `OverrideForm` with a badge field, a PIN field and a reason field. The submit key stays **disabled** until the badge, the PIN and a non-blank reason are all present — the form says what is missing rather than letting the server refuse it. The form sends the credentials to the API and the **server** decides authorisation (FR-26). |
| Given an override succeeds, when it completes, then the component shows as OVERRIDDEN | The success path sets the component's state to `OVERRIDDEN`. The override call returns the accepted outcome and the record; the session is then re-read so the component shows the server's own state. The measurement's own classification (`OVER` / `UNDER`) is kept in the record's `result` field and is **not** overwritten with `OVERRIDDEN` — the ADR-1 shape. |

**The PIN never reaches an audit detail**: the UI sends it once, in the override request body, and keeps no copy of it afterwards.

---

## 2. The components and their files

All under `src/web/src/features/weighing/` (the existing weighing feature folder), except the API client additions which go in `src/web/src/api/`.

### New API client modules (thin ports over the existing routes)

| File | What it holds |
|---|---|
| `src/web/src/api/weighing-session.ts` **(widened — additive only)** | The precondition calls (`verifyIdentity`, `confirmLot`, `confirmContainer`), the gate read, the overshoot read, the confirm, the quit and the override. The existing `startSession` / `readSession` / `selectComponent` stay exactly as they are, and the existing `SessionComponent` gains the optional `preconditions` and `override` fields the API already sends. |
| `src/web/src/api/weighing-session-gate.ts` **(new)** | The types of the gate's verdict: `ConfirmationVerdict` and its `ConfirmationBlockReason`s, mirrored from `src/api/src/weighing-session/weighing-session-gate.ts`. |
| `src/web/src/api/weighing-session-overshoot.ts` **(new)** | The types of the surplus report: `SurplusReport`, `OvershootState`, mirrored from `src/api/src/weighing-session/weighing-session-overshoot.ts`. |
| `src/web/src/api/scales.ts` **(widened — additive only)** | `tareScale(client, scaleId, context)`, over `POST /scales/:scaleId/tare`. |

### New feature modules

| File | What it holds |
|---|---|
| `features/weighing/precondition-model.ts` | The **pure logic** of story 005: `preconditionModel(component)` → the three rows with their state, their missing message and their glyph; `identityMismatch(error)` → whether an error is a mismatch. |
| `features/weighing/WeighHeader.tsx` | The header (mockup element E6): the chemical name, the meta line and the automatic scale badge. |
| `features/weighing/PreconditionPanel.tsx` | The three precondition rows, each with what is missing. |
| `features/weighing/action-model.ts` | The **pure logic** of story 008: `actionModel(...)` → which keys are enabled and why; `confirmRefusal(error)` → the server's reasons. |
| `features/weighing/ActionKeys.tsx` | The four action keys (mockup element E11): OK (F1), Re-tare (F2), Quit (F4), Supervisor override. |
| `features/weighing/QuitConfirm.tsx` | The in-app confirmation for Quit. |
| `features/weighing/surplus-model.ts` | The **pure logic** of story 009: `surplusModel(report, scale)` → the amount and the percent, or null when there is no surplus. |
| `features/weighing/SurplusPanel.tsx` | The surplus panel (mockup element E10): the amount and the percent, and nothing else. |
| `features/weighing/override-model.ts` | The **pure logic** of story 009: `overrideFormState(...)` → whether the form may be submitted, and which fields are missing. |
| `features/weighing/OverrideForm.tsx` | The supervisor override form: badge, PIN, reason. |
| `features/weighing/use-weighing-actions.ts` | The **flow** of stories 005, 008 and 009: the calls, the in-flight flags, the failures. All the I/O, none of the rendering. |
| `features/weighing/WeighingScreen.tsx` | The screen that puts it together, using the **existing** `WeighingStage` (bolt 028) as its body, extended with the header, the preconditions, the surplus panel and the action keys. |

### Widened, not replaced

| File | How it is widened |
|---|---|
| `features/weighing/WeighingStage.tsx` | **Additive**: new optional props `header`, `preconditions`, `surplus`, `actions`. Every existing prop keeps its meaning and its default, so bolt 028's tests keep passing untouched. The stage renders the header above the readout and the surplus panel and the action keys below it. |
| `App.tsx` | **Not touched by this bolt.** The screen is registered by whichever bolt wires the route table; this bolt exports `WEIGHING_SCREEN` and the screen component, and the route table entry is one line in the app's wiring. The app's `useScreenSwitcher` / `useStationClient` are used **as they are**. |
| `text/locales/en.ts` | New groups only (see §5). |

**No duplication.** The screen does not re-implement the rail, the readout, the band bar or the status line — it uses bolt 028's `WeighingStage` and bolt 031's `FailureBanners` / `BlockedConfirmation` where they fit.

---

## 3. The API calls each screen makes

### The weighing screen (all through `useWeighingActions`)

| When | Call | Method and path |
|---|---|---|
| The screen opens | Read the session | `GET /weighing-session/sessions/:sessionId` |
| The screen opens | Read the gate | `GET /weighing-session/sessions/:sessionId/gate` |
| The screen opens, and on every live reading | Read the overshoot | `GET /weighing-session/sessions/:sessionId/overshoot?netMg=<reading>` |
| The operator scans / types a dyestuff code | Verify the identity | `POST /weighing-session/sessions/:sessionId/components/:chemicalId/identity` — body `{ code }` |
| The operator confirms the lot | Confirm the lot | `POST .../components/:chemicalId/lot` — body `{ lot }` |
| The operator scans / types a container tag | Confirm the container | `POST .../components/:chemicalId/container` — body `{ containerId }` or `{ tag }` |
| The operator presses OK | Confirm the weighing | `POST /weighing-session/sessions/:sessionId/confirm` — body `{ netMg }` |
| The operator presses Re-tare | Tare the scale | `POST /scales/:scaleId/tare` — body: the weighing context |
| The operator confirms Quit | Abandon the component | `POST .../components/:chemicalId/quit` |
| The operator submits the override | Authorise the exception | `POST .../components/:chemicalId/override` — body `{ badgeId, pin, reason, netMg }` |

### Working around the known API gaps

1. **Badge scan cannot reach a signed-out client.** The dyestuff and container scans are read through the **existing** `BadgeScanReader` port at `src/web/src/api/badge-scan.ts`. The screen does **not** fetch `/scanner/*` directly, and it does not add a route. The reader reports `isReachable`, and when the scanner cannot be read the panel offers the manual code field — the same honest fallback the sign-in screen uses.
2. **The API does not return a weighed component's `actual`.** The header and the preconditions never show an actual for a finished component; the rail (bolt 028) already handles the null `actual`, and this bolt does not change that.
3. **The live-weight stream cannot carry the bearer token.** The live reading comes from the **existing** `LiveWeightReader` port at `src/web/src/api/live-weight.ts` through the **existing** `useLiveWeight` hook. No new port is written.
4. **The scale is derived, never set.** The header names the scale the API derived (`view.selectedScale`). No route is called to change it, because none exists (FR-14).

---

## 4. How the shell is extended rather than duplicated

- The screen is a **route-table entry**, not a new app shell. It reads the API client through the existing `useStationClient()` hook and asks for another screen through the existing `useScreenSwitcher()` hook.
- The screen's body is bolt 028's `WeighingStage`, widened additively. The header goes **above** the readout (the mockup's own order: header, then readout, then bar, then status, then surplus, then keys).
- The error and degraded surfaces are bolt 031's: `FailureBanners` for a failure and `BlockedConfirmation` for the server's refusal reasons.
- The touch-target rule is the station's: `min-height: max(var(--touch-target-min), var(--touch-target-px))` on every new key and every new interactive element.

---

## 5. The text-table keys that will be added

All under `src/web/src/text/locales/en.ts`. The table's type is derived from it, so a second language is checked against these.

```
weigh.header.title            — the header's own accessible name
weigh.header.meta             — "{code} · {lot} · {container} · {tare}"
weigh.header.scaleAutomatic   — "Scale selected"
weigh.header.scaleMode        — "automatic"
weigh.header.noScale          — "No scale selected"
weigh.header.tare             — "Tare {tare}"
weigh.header.lot              — "Lot {lot}"
weigh.header.container        — "Container {container}"

preconditions.title           — "Preconditions"
preconditions.identity        — "Dyestuff identity"
preconditions.lot             — "Lot"
preconditions.container       — "Container"
preconditions.states.VERIFIED / UNVERIFIED / CONFIRMED / UNCONFIRMED
preconditions.missing.identity / .lot / .container
preconditions.action.verify   — "Verify identity"
preconditions.action.confirmLot — "Confirm lot"
preconditions.action.confirmContainer — "Confirm container"
preconditions.codeLabel       — "Dyestuff code"
preconditions.containerLabel  — "Container id or tag"
preconditions.mismatch        — the wrong-dyestuff message
preconditions.scanUnavailable — "The scanner is not working. Type the code instead."
preconditions.working         — "Checking..."

actions.ok / actions.retare / actions.quit / actions.override
actions.fnF1 / actions.fnF2 / actions.fnF4
actions.disabledReason        — "OK is disabled: {reasons}"
actions.working               — "Working..."

quit.title / quit.body / quit.confirm / quit.cancel

surplus.title                 — "Over target"
surplus.amount                — "Surplus {amount}"
surplus.percent               — "+{percent}% of target"
surplus.none                  — "No surplus"

override.title                — "Supervisor override"
override.badgeLabel / override.pinLabel / override.reasonLabel
override.reasonHint
override.submit / override.cancel
override.missing              — "The form needs: {fields}"
override.working
override.refused              — the refusal message for an operator's PIN
override.succeeded            — "The override was authorised by {supervisor}."

errors.identityMismatch / errors.confirmRefused / errors.overrideRefused / errors.tareFailed
```

---

## 6. The test approach

**Logic first, in pure modules.** Every rule that decides what the screen shows lives in a pure function with its own unit test — no DOM, no API:

| Module | What is tested |
|---|---|
| `precondition-model.test.ts` | Each precondition's state, its missing message, the identity-mismatch detection, the proposed-lot wording. |
| `action-model.test.ts` | OK is disabled when the result is not `ACCEPTABLE`; OK is disabled when a precondition is missing; OK is enabled only when both hold; the confirmation refusal's reasons are read from the API's `details.reasons`; the server's `message` is preferred when present. |
| `surplus-model.test.ts` | The panel is present only for `OVER`; the amount and the percent come from the shared kernel's `Surplus`; no recalculated targets are produced; `UNDER` and `ACCEPTABLE` produce no panel. |
| `override-model.test.ts` | The form is not submittable until the badge, the PIN and a non-blank reason are all present; a blank reason is refused; the PIN is not kept after a submission. |
| `api/weighing-session.test.ts` | Each new call hits the right path with the right body; the gate's and the report's types are read defensively. |

**Component tests** with Testing Library, against the existing fixtures (`src/web/src/test/weighing-fixtures.ts` — the mockup's B-24187 scenario):

- `WeighHeader.test.tsx` — the badge says "automatic" and carries no control; the meta line names the code, the lot, the container and the tare.
- `PreconditionPanel.test.tsx` — each unmet precondition says what is missing; the mismatch message is shown when the API refuses the identity.
- `ActionKeys.test.tsx` — OK is disabled when it must be; Re-tare, Quit and Override are reachable; the function-key labels F1, F2 and F4 are on the keys.
- `SurplusPanel.test.tsx` — the amount and the percent are shown; no target table is rendered.
- `OverrideForm.test.tsx` — the submit key is disabled until the form is complete; the PIN and the reason are sent to the API.
- `use-weighing-actions.test.tsx` — the flow's calls and its failures: a refused confirmation shows the server's reasons; a successful override shows the component as `OVERRIDDEN`; a double press on OK makes one call.

**The text table stays the single source.** Every new string is added to `en.ts`; `no-literals.test.ts` is the build-time guard.

**No `sleep` anywhere.** The timers are injected (`Timer` from `features/app-shell/timer.ts`), as bolt 021 does.

---

## 7. Risks

| Risk | How it is handled |
|---|---|
| **The gate verdict and the live reading can disagree.** The gate is read with no reading (`netMg` absent), so its answer is about the *conditions*, not the weight; the weight is judged by the shared kernel on the reading. The UI combines them: the gate's reasons plus the reading's classification. The UI never re-derives the tolerance rule. |
| **The gate is read once and goes stale.** A precondition can change under the operator's hands. The gate is re-read after every precondition action and after every confirm refusal, and the OK key is **also** gated on the live reading, so a stale gate cannot enable a confirmation the server would refuse. |
| **The confirm's reading and the displayed reading can differ.** The reading submitted is the reading the screen is showing at the moment of the press. The server judges the **submitted** reading (ADR of bolt 026), and the answer says what it judged. The screen shows the server's reasons, so a refusal is never silent. |
| **The override form keeps the PIN in memory.** The PIN is held in the form's own state while the form is open and is cleared as soon as the attempt finishes — success or failure. It is never written to the session store, never logged and never sent anywhere but the override route. |
| **`IDENTITY_MISMATCH` is a 422, like other refusals.** The mismatch is told apart by the error's **code**, not by its status, so a mismatch never shows the generic refusal text. |
| **The API gap on the badge scan.** The reader port reports `isReachable`; the panel falls back to a manual code field. The gap is reported, not worked around by fetching a protected route. |
| **`OVERRIDDEN` as a measurement value.** The record's `result` stays the **classification** (`OVER` / `UNDER`). The supervisor's decision is a separate `override` field. The UI never invents a fourth measurement value, and the screen shows the component's `OVERRIDDEN` **state** (which the API's component state genuinely is) beside the measurement's own classification. |
| **The screen does not exist in the route table yet.** The bolt exports the screen and the route name; the wiring into the app's route table is the app's own work, exactly as bolt 021 did it. The screen is testable on its own. |

---

## 8. Stage plan

1. **plan** — this document. → **checkpoint**
2. **implement** — the API ports, the pure models, the components, the screen, the styles, the text table. → **checkpoint**
3. **test** — the unit tests, the component tests and the flow tests. → **checkpoint**

Then the bookkeeping: `bolt.md` → `status: complete`, the three stage checkboxes ticked, `stages_completed: [plan, implement, test]`, `started:`, `completed:`; and each of the three story files → `status: complete`, `implemented: true`.
