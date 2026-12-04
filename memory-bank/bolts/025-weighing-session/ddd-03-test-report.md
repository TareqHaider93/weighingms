---
stage: test
bolt: 025-weighing-session
created: 2026-12-04T16:25:00Z
---

## Test Report: weighing-session (bolt 025: block overshoot and report surplus)

This report records what was tested, how it was tested and what the results were. It closes stage 5
of the bolt.

## What was built

Bolt 025 adds the overshoot block and the surplus report to the weighing session that bolt 020
built and bolt 022 extended:

- A new pure module, `weighing-session-overshoot.ts`, turns a judged reading into the
  `OvershootState` and the `SurplusReport` the browser reads.
- The gate module gained the one shared reading judgement, `judgeReading`, which the gate and the
  report both call, and the gate's verdict gained the `surplus` field.
- The service gained one use case, `getOvershoot`, and one exported conversion,
  `approachingPercentFromBasisPoints`.
- The routes gained one endpoint, `GET /weighing-session/sessions/:sessionId/overshoot`.
- **No state was added.** The aggregate, the Prisma repository and the database schema are
  untouched. The surplus is derived from the live reading every time it is asked for.

## Test strategy

Tests were written before the implementation, in the order the layers sit: the pure module's rules
first, then the service's use case and the boundary conversion, then the HTTP surface. The gate's
existing test file was extended rather than replaced, because the shared judgement lives there.

The scale of the test doubles follows the shape of the code under test:

| Layer | What is real | What is stubbed | Why |
|-------|---------------|-----------------|-----|
| Overshoot module | The rules, the shared kernel's `classify` and `acceptableRange` | The facts of the session | The module is a function of facts, so the facts are supplied directly. |
| Service | The aggregate, the repository, the kernel | OrgaTEX, the queue, the container master, the scale unit, the configuration | Those are the other units' ports. Faking them keeps the test about this bolt. |
| Routes | The Express app, the real auth service | The repository and the other units' ports | The HTTP contract is what the browser sees, so it is tested as HTTP. |

No test waits for a clock to tick. Time is injected (`clock: { now: () => … }`), and no part of the
overshoot path uses a timer, so the tests are immediate and deterministic.

## Test counts

| File | Tests | Covers |
|------|-------|--------|
| `weighing-session-overshoot.test.ts` | 21 | The pure module's rules: the surplus, the classification, the message, the band, the scale |
| `weighing-session-overshoot-service.test.ts` | 18 | The service's use case, the basis-point conversion, and the fact that the report writes nothing |
| `weighing-session-overshoot-routes.test.ts` | 13 | The HTTP surface, including the route table's silence about targets |
| **New in this bolt** | **52** | |
| `weighing-session-gate.test.ts` | 24 | Bolt 022's gate rules (20) + 4 for the shared judgement and the surplus (this bolt) |
| `weighing-session.test.ts` | 32 | Bolt 020's aggregate rules |
| `weighing-session-service.test.ts` | 24 | Bolt 020's service rules |
| `weighing-session-routes.test.ts` | 20 | Bolt 020's routes |
| `weighing-session-preconditions.test.ts` | 24 | Bolt 022's aggregate precondition rules |
| `weighing-session-preconditions-service.test.ts` | 31 | Bolt 022's service precondition rules |
| `weighing-session-preconditions-routes.test.ts` | 33 | Bolt 022's HTTP surface |
| `testing/in-memory-weighing-session-repository.test.ts` | 8 | The in-memory repository |
| **Module total** | **248** | |

Whole workspace: **131 test files, 1966 tests, all passing.** The baseline before this bolt was 128
files and 1910 tests, so the bolt added 3 files and 56 tests.

Four of bolt 022's gate assertions were extended rather than replaced: the gate's test file grew
from 20 tests to 24 because the shared judgement and the verdict's new `surplus` field needed
tests of their own. The rules bolt 022 wrote are unchanged; the expected objects grew a field
because the verdict grew a field.

## Acceptance criteria, one by one

### Story 010 — block overshoot and report surplus (FR-28)

| Criterion | Test |
|-----------|------|
| A reading of 96.4 g against a 94.0 g target is reported as a surplus of +2.4 g (+2.55 %) | module: "reports the surplus of 96.4 g for a 94.0 g target"; service: "reports the surplus of 96.4 g for a 94.0 g target"; route: "reports the surplus of 96.4 g for a 94.0 g target" — `surplus` is `{ amountMg: 2400, percentOfTarget: 2.55 }` |
| The confirmation is unavailable while the weight is over the band | service: the confirmation is refused with `WEIGHT_OUT_OF_TOLERANCE`; the gate module: "is overshooting when the reading is over the band" |
| The surplus is computed from the live weight, never from fixed text | module: "names the reading it was computed from" (`netMg` and `targetMg` travel with the answer); the surplus is the kernel's own `Surplus`, not a formatted string; route: the response carries the numbers |
| An overshoot changes no other component's target | service: "changes no other component's target"; route: "changes no other component's target"; route: "has no route that changes a component's target" — the module's whole route table is walked and asserted to contain no path with "target", "recalculate" or "compensate" in it |
| The edge case: the weight returns into range after removal and the result returns to `ACCEPTABLE` | module: "returns to ACCEPTABLE when the weight comes back into range"; service and route: the same case |

Also covered: the surplus is absent — never a surplus of zero — for a reading inside the band, below
the band, and at the upper edge of the band (94 500 mg); a surplus appears just past that edge
(94 600 mg → 600 mg); the report is `null` when there is no reading at all, and it still states the
session's own facts (the target, the tolerance, the band, the scale); the report says nothing about
a session with no active component; the band comes from the kernel's own `acceptableRange` and is
inclusive at both ends; the report names the scale the rule selects, on both the Precision Scale
and the Heavy-Duty Scale; the message names the surplus in the operator's own units and says what
to do about it; the report writes nothing to the session — the stored session is byte-for-byte the
same before and after the read; the report is refused for another operator's session and for an
unknown session.

### The confirmation gate and the report agree (FR-24 and FR-28 together)

| Criterion | Test |
|-----------|------|
| The gate and the surplus report never disagree about a reading | module: "judges the reading the same way for the gate and for the report" — the classification and the surplus are compared against the shared judgement's own |
| A reading the gate considers acceptable has no surplus | module: "has no surplus for a reading inside the band"; gate: the verdict's `surplus` is `null` |

### The percent / basis-point boundary (ADR-4)

| Criterion | Test |
|-----------|------|
| 1000 basis points is 10 % | service: "is converted from basis points to the kernel's whole percent" |
| A whole percent is converted exactly | service: "is converted exactly when it is a whole number of percent" — 2000 → 20 and 100 → 1 |
| A value that is not a whole percent is refused, never rounded | service: "is refused when it is not a whole number of percent" — 1250 basis points (12.5 %) and 50 basis points (0.5 %) both throw |
| The refusal names the value that cannot be run | service: "names the value that cannot be run" — the code is `INVALID_APPROACHING_PERCENT` and the details carry `approachingPercentageBasisPoints: 1250` |
| A configuration the kernel cannot run refuses the report | service: "is refused when the configuration holds a percentage the kernel cannot run" |
| A broken configuration does not disable the gate's own refusal | service: "does not stop the confirmation gate from refusing an overshoot" — the gate names `WEIGHT_OUT_OF_TOLERANCE` whatever the hint threshold is |
| The configured percentage is used for the report's hints | service: "is used for the report's hints" — 84 600 mg is 90 % of the target, and the hint appears at or above it |

### The HTTP surface

| Criterion | Test |
|-----------|------|
| The report is answered for a signed-in operator | route: 200 with the surplus and the band |
| The report is not cached | route: "is not cached" — `cache-control: no-store` |
| A reading that is not a whole number of milligrams is refused | route: 400 with `INVALID_WEIGHT` — for `"96.4"` and for `-1` |
| No reading at all is answered with the session's own facts | route: 200 with `classification: null` and the target and the band present |
| The route is behind the session guard | route: "answers 401 without a signed-in user" |
| An unknown session answers 404 | route: "answers 404 for an unknown session" |
| Another operator's session answers 404 | route: "answers 404 for another operator's session" |

## Notes on three decisions the tests pin down

**The surplus is derived, and the "back into range" case proves it.** The report is recomputed from
the reading on every request and nothing is stored, so the operator removing material and the next
reading landing inside the band produces `ACCEPTABLE` with no surplus — there is no stored flag to
clear. The service test "writes nothing to the session" is the other half of the same claim: the
stored session is identical before and after the read. Had the surplus been stored, one of the two
tests would have had to change.

**The gate and the report share one judgement.** The browser must never be shown a surplus for a
reading the gate considers acceptable, so both call the same `judgeReading`, and a test compares the
two answers directly rather than asserting each against a hand-written expectation. The gate passes
an approaching percentage of zero, because it asks about conditions and not about hints, and the
kernel guarantees structurally that the hints never change the classification.

**A configured percentage that is not a whole percent is refused, not rounded.** The kernel's
`classify` takes a whole percent and throws on anything else, so the conversion has to produce one.
Rounding 12.5 % to 13 % would run a threshold the supervisor did not configure, and rounding down to
12 % would run a different one. The report refuses instead, and says which value cannot be run. The
tolerance's default percentage never crosses in this bolt at all, because the recipe always carries
the tolerance and the kernel's `resolveTolerance` is never reached in the API's production path —
only the approaching percentage crosses, and only at the API's edge (ADR-4).

## How the suite was run

```text
pnpm -r typecheck     clean (shared, api, web)
pnpm lint             clean
pnpm format:check     clean
pnpm exec vitest run --reporter=dot
  Test Files  131 passed (131)
  Tests       1966 passed (1966)
```

## Open points a human still has to decide

The points in the design artifact that no test can settle are unchanged and still open: whether the
browser should poll the report or receive it from a stream; whether the report's message should name
the three ways out (remove, quit, override) before those ways exist in the station — the message
names them, but only Re-tare (bolt 015), Quit (bolt 023) and the supervisor override (bolt 024)
implement them; whether an overshoot should leave a record in the audit trail; and whether the
report should be cached by the browser between polls — the route says `no-store`, but a browser-side
cache is not the route's to decide.

**The D-13 recovery policy remains open and is deliberately not decided here.** This bolt blocks the
confirmation and reports the surplus. It implements no recovery policy: no recalculation, no
proportional adjustment of any other component's target, and no record. The workbook's Step 24
decision (D-13) is still the place where that policy is to be decided, and the UI analysis (§13)
still reads "show the surplus only until Step 24".
