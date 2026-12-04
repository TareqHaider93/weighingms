---
stage: test
bolt: 022-weighing-session
created: 2026-12-04T10:40:00Z
---

## Test Report: weighing-session (bolt 022: identity, lot, container, automatic scale, confirm gate)

This report records what was tested, how it was tested and what the results were. It closes stage 5
of the bolt.

## What was built

Bolt 022 extends bolt 020's weighing-session aggregate rather than building a parallel one:

- The aggregate gained the three preconditions (`identity`, `lot`, `container`) and the three
  operations that establish them.
- A new pure gate, `weighing-session-gate.ts`, judges a confirmation attempt and names every
  condition that is missing.
- The service gained five use cases: `verifyIdentity`, `confirmLot`, `confirmContainer`,
  `getGate`, `confirmWeighing`.
- The routes gained five endpoints. No endpoint sets the scale of a component — there is none, and
  a test asserts that the module's route table contains no path with "scale" in it.

## Test strategy

Tests were written before the implementation, in the order the layers sit: the aggregate's rules
first, then the gate's rules, then the service's orchestration, then the HTTP surface.

The scale of the test doubles follows the shape of the code under test:

| Layer | What is real | What is stubbed | Why |
|-------|---------------|-----------------|-----|
| Aggregate | The rules | Nothing | The rules are pure, so nothing has to be faked to exercise them. |
| Gate | The rules, the shared kernel's `classify` | The facts of the session | The gate is a function of facts, so the facts are supplied directly. |
| Service | The aggregate, the repository | OrgaTEX, the queue, the container master, the scale unit, the configuration | Those are the other units' ports. Faking them keeps the test about this bolt. |
| Routes | The Express app, the real auth service | The repository and the other units' ports | The HTTP contract is what the browser sees, so it is tested as HTTP. |

No test waits for a clock to tick. Time is injected (`clock: { now: () => … }`), and the scale's
own timer is not used by the confirmation path, so the tests are immediate and deterministic.

## Test counts

| File | Tests | Covers |
|------|-------|--------|
| `weighing-session-preconditions.test.ts` | 24 | The aggregate's precondition rules |
| `weighing-session-gate.test.ts` | 20 | The gate's rules |
| `weighing-session-preconditions-service.test.ts` | 31 | The service's use cases |
| `weighing-session-preconditions-routes.test.ts` | 33 | The HTTP surface |
| **New in this bolt** | **108** | |
| `weighing-session.test.ts` | 32 | Bolt 020's aggregate rules (2 assertions extended) |
| `weighing-session-service.test.ts` | 24 | Bolt 020's service rules (1 assertion extended) |
| `weighing-session-routes.test.ts` | 20 | Bolt 020's routes |
| `testing/in-memory-weighing-session-repository.test.ts` | 8 | The in-memory repository |
| **Module total** | **192** | |

Whole workspace: **128 test files, 1910 tests, all passing.**

Two of bolt 020's assertions were extended rather than replaced: the aggregate's "gives every
component the target and tolerance of the recipe" and the service's "builds the components from the
recipe" now also state the preconditions every component starts with. The rule they were checking
— the target and tolerance come from the recipe — is unchanged; the expected object grew a field
because the component grew a field.

## Acceptance criteria, one by one

### Story 003 — verify dyestuff identity (FR-08)

| Criterion | Test |
|-----------|------|
| The active component's own barcode makes the identity VERIFIED | aggregate: "is verified when the active component's own barcode is scanned"; service: "is verified when the component's own barcode is scanned"; route: 200 with `identity.state === "VERIFIED"` |
| A different chemical is refused and the identity stays unverified | aggregate: "is refused when a different chemical is scanned" and "leaves the identity unverified after a mismatch" and "names the chemical that was expected and the one that was scanned" (`IDENTITY_MISMATCH`, 422, `expectedChemicalId`, `scannedCode`); service: "is refused for a different chemical and changes nothing"; route: 422 |
| An unverified identity refuses the confirmation | gate: "is refused while the identity is unverified"; service and route: the confirmation is refused naming `IDENTITY_UNVERIFIED` |

Also covered: the case and the surrounding spaces of the scanned code are ignored; a component that
is not the active one is refused with `COMPONENT_NOT_ACTIVE`; a component that is not in the recipe
is refused with `COMPONENT_NOT_FOUND`; the verification resets when the operator switches to
another component and is still reset when the operator comes back (the story's edge case, resolved
as the per-attempt reading — ADR-3).

### Story 004 — confirm lot and container (FR-09, FR-10)

| Criterion | Test |
|-----------|------|
| The lot is confirmed | aggregate: "is confirmed with the lot the operator confirmed"; service and route: 200 with `lot.state === "CONFIRMED"` |
| A component with no proposed lot is refused | aggregate: "is refused for a component that has no proposed lot" (`LOT_UNAVAILABLE`, 409); service: the same refusal |
| The container is confirmed with its tare | aggregate: "is confirmed with the container that was confirmed and its tare"; service and route: 200 with `container.tareMg === 214000` |
| The container may be named by its id or by its tag | route: "confirms the container with its tare" and "accepts the container's tag" |
| A container the master refuses is refused as the master refuses it | service: the container service's own refusal is passed on unchanged |

Also covered: the tare of the container that replaced the previous one is the tare that applies
from now on; the preconditions reset when the operator switches to another component; a body that
names no container is refused at the boundary with 400.

### Story 005 — enforce automatic scale (FR-14)

| Criterion | Test |
|-----------|------|
| The scale is derived from the target and the configured threshold | service: "chooses the Precision Scale for a small target" and "chooses the Heavy-Duty Scale for a large target"; route: "is the Precision Scale for Yellow RGB" |
| The operator cannot choose the scale | route: "is chosen by the rule and cannot be changed by a request" — the module's whole route table is walked and asserted to contain no path with "scale" in it; the aggregate has no operation that sets a scale |
| A threshold change applies on the next selection of the component | service: "changes with the threshold on the next selection of the component" |
| A request naming a different scale is refused | gate: "is refused when the request names another scale" (`WRONG_SCALE`); service and route: the confirmation is refused |

### Story 006 — gate confirmation (FR-24)

| Criterion | Test |
|-----------|------|
| UNDER or OVER is refused with `WEIGHT_OUT_OF_TOLERANCE` | gate: "refuses a reading under the band" and "refuses a reading over the band"; service: the refusal's code is `WEIGHT_OUT_OF_TOLERANCE` |
| A direct API confirmation of 94.6 g for Yellow RGB is refused | route: "refuses 94.6 g for Yellow RGB" — 422 with `WEIGHT_OUT_OF_TOLERANCE`; gate: "refuses the 94.6 g of the yellow RGB" |
| Every missing condition is named | gate: "names every reason at once" and "names the reasons in the order the operator can act on them"; service and route: the reasons reach the browser |
| All conditions satisfied means the confirmation is accepted | gate: "accepts a reading inside the band"; service and route: `accepted === true` |

Also covered: the band boundaries (93,500 mg and 94,500 mg) are accepted; the reading judged is the
one submitted and not the scale's held reading; the scale's own `READING_NOT_ACCEPTABLE` is not
used, because this gate names the out-of-tolerance case itself; the scale-side reasons
(`READING_NOT_STABLE`, `SCALE_UNAVAILABLE`, `SCALE_OUT_OF_CALIBRATION`) are carried through from the
scale unit's gate unchanged; with no scale selected there is no classification at all.

## Notes on two decisions the tests pin down

**The reading judged is the submitted one.** The scale unit's gate judges the reading the scale
holds. This bolt's gate judges the reading in the request. The two are different questions — the
first asks "is the scale steady right now?", the second asks "is this number the right number?" —
and the acceptance criteria are about the second. The scale is consulted only for stability,
availability and calibration. The gate test "judges the submitted reading and not the held reading"
holds the two apart.

**A refused confirmation is not an audit event.** The project's audit vocabulary is `OVERRIDE`,
`ABANDON`, `REPRINT` and `CALIBRATION_BLOCK`; there is no type for "a confirmation was refused",
and a refusal is not a change to anything. The scale unit already writes `CALIBRATION_BLOCK` when
it refuses on an uncalibrated scale, so that record is still made.

## How the suite was run

```text
pnpm -r typecheck     clean (shared, api, web)
pnpm lint             clean
pnpm format:check     clean
pnpm vitest run --reporter=dot
  Test Files  128 passed (128)
  Tests       1910 passed (1910)
```

## Open points a human still has to decide

The four points in the design artifact that no test can settle are unchanged and still open:
whether the preconditions should survive a page reload of the browser (they survive in the stored
session, so they do), whether the identity scan should also be pushed from the scanner device into
the session rather than only offered as a route, whether a refused confirmation should leave a
record in the audit trail, and whether the gate's report should be cached on the browser between
polls.
