---
stage: implement
bolt: 024-weighing-session
created: 2026-12-04T12:10:00Z
---

## Implementation Walkthrough: weighing-session (bolt 024: supervisor override)

### Summary

An out-of-tolerance weighing can now be confirmed only by a supervisor. The operator's PIN is
refused, a blank reason is refused, and a valid supervisor PIN with a reason confirms the weighing
with the result `OVERRIDDEN`, records the supervisor, the reason and the time on the component, and
writes an `OVERRIDE` audit event before the answer is sent. The work was written test-first: the
four test files were written before the code they test, and the whole suite passes.

### Structure Overview

- The **aggregate** gains one field and one operation. `SessionComponent.override` holds the
  authorisation, `applyOverride` writes it, and `selectComponent` resets it beside the
  preconditions and the live measurement — the same per-attempt rule ADR-3 states for the
  preconditions.
- The **gate** — bolt 022's pure module — gains `evaluateOverrideVerdict`. It is the confirmation
  verdict with exactly one reason removed (`WEIGHT_OUT_OF_TOLERANCE`) and one of its own added
  (`OVERRIDE_NOT_ALLOWED`). There is no second gate and no second copy of the precondition rules.
- The **service** gains `overrideWeighing`. It judges the gate, then checks the reason, then calls
  the supervisor authoriser, then applies the override, saves the session, writes the audit event
  and answers.
- The **routes** gain one endpoint: `POST /weighing-session/sessions/:sessionId/components/:chemicalId/override`.
- The **supervisor authoriser** of bolt 004 — which existed but was not wired — is now **called**
  by the service and **wired** into the app in `main.ts`.
- The **audit event** uses the `OVERRIDE` type that bolt 004's vocabulary already had. **No new
  audit event type was added.**

### Completed Work

- [x] `src/api/src/weighing-session/weighing-session.ts` — `OverrideAuthorisation`,
  `OverrideRefusalReason`, the component's `override` field, `applyOverride`,
  `overrideReasonMissing`, `overrideNotPending`; `startSession` gives every component
  `override: null` and `selectComponent` resets it.
- [x] `src/api/src/weighing-session/weighing-session-gate.ts` — `OverrideBlockReason`,
  `OverrideVerdict`, `evaluateOverrideVerdict`, the override's messages and its reason order.
- [x] `src/api/src/weighing-session/weighing-session-service.ts` — `OverrideRequest`,
  `OverrideOutcome`, `overrideWeighing`, `overrideRefused`, the `supervisorAuthorizer` and `audit`
  dependencies.
- [x] `src/api/src/weighing-session/weighing-session-routes.ts` — the override route and the
  body's reader.
- [x] `src/api/src/weighing-session/prisma-weighing-session-repository.ts` — reads and writes the
  override; a stored override it cannot read is refused.
- [x] `src/api/src/weighing-session/testing/in-memory-weighing-session-repository.ts` — copies the
  override.
- [x] `src/api/src/main.ts` — the supervisor authoriser is created and wired into the weighing
  session service, together with the audit service.
- [x] `src/api/src/weighing-session/weighing-session-override.test.ts` (13 tests) — the aggregate's
  override rules.
- [x] `src/api/src/weighing-session/weighing-session-override-gate.test.ts` (20 tests) — the
  override gate's rules.
- [x] `src/api/src/weighing-session/weighing-session-override-service.test.ts` (21 tests) — the
  service's orchestration and the audit event.
- [x] `src/api/src/weighing-session/weighing-session-override-routes.test.ts` (23 tests) — the
  HTTP surface.
- [x] `src/api/src/weighing-session/weighing-session.test.ts`,
  `weighing-session-service.test.ts` — two existing assertions extended with the new field.

### Key Decisions

- **The override gate reuses bolt 022's gate.** `evaluateOverrideVerdict` calls
  `evaluateConfirmationVerdict` and removes exactly one reason. A second, parallel gate would have
  two places that know the preconditions, and they could disagree about when a weighing is ready.
- **The scale-side conditions are not overridable.** A supervisor judges the **weight**, not the
  instrument. A scale that is not answering, a reading that has not settled and a scale that is out
  of calibration block the override exactly as they block the ordinary confirmation.
- **A reading within the tolerance cannot be overridden.** The gate refuses with
  `OVERRIDE_NOT_ALLOWED`. An override on the record says "this weighing was out of tolerance and a
  supervisor said so"; on a weighing that was within tolerance that would be false, and it would
  put a second, contradictory authorisation on a component that was already fine.
- **The gate is judged before the PIN is checked**, so the caller learns whether the weighing even
  needs an override before a supervisor is asked for their PIN.
- **The reason is checked before the PIN as well.** An empty reason is the operator's own mistake
  and is worth saying so about without asking a supervisor for their PIN. The reason is trimmed
  once, in the aggregate, so the rule lives in one place.
- **The audit event's actor is the supervisor**, not the operator: the supervisor is the one who
  authorised the exception. The detail carries the chemical id, the reading, the reason, the time
  and the supervisor's name — and never the PIN.
- **A failed audit write fails the override.** The audit service raises 503; an override that
  happened but was not recorded is the worst outcome there is.
- **A refused override leaves no audit event.** This answers the question bolt 022's report left
  open for a human. The vocabulary has no type for a refusal, and an `OVERRIDE` event describing an
  override that did not happen would be a lie. The refusal is in the response, and the supervisor
  authoriser's own log records the refused attempt with its reason and without the PIN.
- **The weighing record is not written by this bolt.** Bolt 023 owns it and is not merged, so the
  override is recorded on the **session**: the component's state becomes `OVERRIDDEN` and its
  authorisation is stored on the component. Bolt 023 reads those two and writes them into the
  record; nothing in this bolt has to change when it lands.
- **No new audit event type.** `OVERRIDE` already existed in bolt 004's vocabulary; it was simply
  never written by anything.

### Deviations from Plan

- The plan named `app.ts` as a file to extend. It was **not** extended: the authoriser belongs to
  the weighing-session module, so it is handed to the module's service factory in `main.ts`. An
  `AppDependencies` field that nothing reads would be dead weight and would fail the project's
  "no unused exports" rule.
- The plan's `SUPERVISOR_AUTHORIZATION_UNAVAILABLE` (503) is implemented as a refusal when the
  station has no authoriser or no audit service. The plan listed it as an error code but did not
  say which layer raises it; the service raises it, because the service is what would have to
  pretend to accept the override.
- Two of bolt 020's existing assertions were **extended** rather than replaced: the aggregate's
  "gives every component the target and tolerance of the recipe" and the service's "builds the
  components from the recipe, with the recipe's quantities" now also state the `override: null`
  every component starts with. The rule they check is unchanged; the expected object grew a field
  because the component grew a field. This is the same treatment bolt 022 gave its own new field.

### Dependencies Added

- None. The supervisor authoriser, the PIN hasher and the audit service all existed in bolt 004;
  this bolt calls them and wires the authoriser in.

### Developer Notes

- **The story's edge case** — "override of an UNDER weight: allowed, shown as such" — is met by
  two things: the gate removes only `WEIGHT_OUT_OF_TOLERANCE`, so an `UNDER` reading is overridable
  exactly as an `OVER` reading is; and the outcome carries the real classification, so the record
  can show that the material was short. The test "accepts a reading under the band" pins it.
- **The ticket and the summary** already know about an override: `TicketSummary.override` and
  `TicketOverride` exist in `src/api/src/tickets/ticket-types.ts`, and `statusLineFor` builds the
  status line from them. Bolt 026 builds the summary and fills that field from the session's
  overridden component; this bolt does not touch the ticket module.
- **The `OVERRIDE` result** is reported in the route's response body as `result: "OVERRIDDEN"`. It
  is never `ACCEPTABLE`, and the refused attempts never produce a result at all.
- The whole workspace suite passes: 137 files, 2051 tests. This bolt adds 4 files and 77 tests to
  the 128 files and 1910 tests it started from; bolt 021, which landed on `main` while this bolt
  was in flight, accounts for the rest.
