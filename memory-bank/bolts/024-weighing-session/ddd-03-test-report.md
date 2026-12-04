---
stage: test
bolt: 024-weighing-session
created: 2026-12-04T12:40:00Z
---

## Test Report: weighing-session (bolt 024: supervisor override)

This report records what was tested, how it was tested and what the results were. It closes stage 5
of the bolt.

## What was built

Bolt 024 extends bolt 020's weighing-session aggregate and bolt 022's confirmation gate rather than
building a parallel pair:

- The aggregate gained the component's `override` field, the `applyOverride` operation and the two
  typed refusals.
- Bolt 022's pure gate module gained `evaluateOverrideVerdict`: the confirmation verdict with
  exactly one reason removed (`WEIGHT_OUT_OF_TOLERANCE`) and one of its own added
  (`OVERRIDE_NOT_ALLOWED`).
- The service gained one use case, `overrideWeighing`, which judges the gate, checks the reason,
  calls the supervisor authoriser, applies the override, saves the session, writes the audit event
  and answers.
- The routes gained one endpoint.
- Bolt 004's supervisor authoriser — which existed but was deliberately not wired — is now **called
  and wired**.
- The `OVERRIDE` audit event type **already existed** in bolt 004's vocabulary. **No new audit
  event type was added.**

## Test strategy

Tests were written before the implementation, in the order the layers sit: the aggregate's rules
first, then the gate's rules, then the service's orchestration, then the HTTP surface.

The scale of the test doubles follows the shape of the code under test:

| Layer | What is real | What is stubbed | Why |
|-------|---------------|-----------------|-----|
| Aggregate | The rules | Nothing | The rules are pure, so nothing has to be faked to exercise them. |
| Gate | The rules, the shared kernel's `classify` | The facts of the session | The gate is a function of facts, so the facts are supplied directly. |
| Service | The aggregate, the repository | OrgaTEX, the queue, the container master, the scale unit, the configuration, the supervisor authoriser, the audit service | Those are the other units' ports. Faking them keeps the test about this bolt. |
| Routes | The Express app, the real auth service, the **real** supervisor authoriser and the real PIN hasher | The repository and the other units' ports | The HTTP contract is what the browser sees, so it is tested as HTTP. |

No test waits for a clock to tick. Time is injected (`clock: { now: () → … }` and
`TestClock`), so the tests are immediate and deterministic.

**The route test uses the real supervisor authoriser**, not a fake. That is deliberate: the story's
first criterion is "an operator PIN is refused", and the refusal is the authoriser's rule, not
this bolt's. Testing it against the real authoriser with real PIN hashes proves that an operator's
badge and PIN really do land on the same 403 as a wrong PIN.

## Test counts

| File | Tests | Covers |
|------|-------|--------|
| `weighing-session-override.test.ts` | 13 | The aggregate's override rules |
| `weighing-session-override-gate.test.ts` | 20 | The override gate's rules |
| `weighing-session-override-service.test.ts` | 21 | The service's use case and the audit event |
| `weighing-session-override-routes.test.ts` | 23 | The HTTP surface |
| **New in this bolt** | **77** | |
| `weighing-session.test.ts` | 32 | Bolt 020's aggregate rules (1 assertion extended) |
| `weighing-session-service.test.ts` | 24 | Bolt 020's service rules (1 assertion extended) |
| `weighing-session-gate.test.ts` | 20 | Bolt 022's gate rules (1 fixture extended) |
| `weighing-session-preconditions.test.ts` | 24 | Bolt 022's precondition rules |
| `weighing-session-preconditions-service.test.ts` | 31 | Bolt 022's precondition services |
| `weighing-session-preconditions-routes.test.ts` | 33 | Bolt 022's precondition routes |
| `weighing-session-routes.test.ts` | 20 | Bolt 020's routes |
| `testing/in-memory-weighing-session-repository.test.ts` | 8 | The in-memory repository |
| **Module total** | **269** | |

Whole workspace: **137 test files, 2051 tests, all passing**. Before this bolt the workspace was
128 files and 1910 tests; the bolt adds 4 files and 77 tests, and the remaining 5 files and 64 tests
came from bolt 021, which landed on `main` while this bolt was in flight and was merged in before
the final run.

Two of bolt 020's assertions were extended rather than replaced: the aggregate's "gives every
component the target and tolerance of the recipe" and the service's "builds the components from the
recipe, with the recipe's quantities" now also state the `override: null` every component starts
with. The rule they were checking — the target and tolerance come from the recipe — is unchanged;
the expected object grew a field because the component grew a field. Bolt 022's gate fixture gained
the same field for the same reason.

## Acceptance criteria, one by one

### Story 008 — supervisor override (FR-26)

| Criterion | Test |
|-----------|------|
| An operator PIN is refused | service: "is refused for an operator's PIN and changes nothing"; route: "answers 403 for an operator's PIN" — 403 with `SUPERVISOR_AUTHORIZATION_REFUSED` |
| An empty reason is refused | aggregate: "is refused for an empty reason" and "is refused for a blank reason" (`OVERRIDE_REASON_MISSING`, 400); service: "is refused for an empty reason and changes nothing"; route: "answers 400 for a body that names no reason" and "answers 400 for a blank reason" |
| A valid supervisor PIN and a reason confirm the weighing with the result OVERRIDDEN, the supervisor, reason and time | aggregate: "puts the component in the state OVERRIDDEN" and "stores the supervisor, the reason, the time and the reading"; service: "is accepted for a valid supervisor PIN and a reason", "puts the component in the state OVERRIDDEN" and "stores the supervisor, the reason, the time and the reading"; route: "answers 200 with the result OVERRIDDEN" and "carries the supervisor, the reason, the time and the reading" |
| An OVERRIDE audit event is stored | service: "is written when the override is accepted", "names the supervisor as the actor", "carries the session", "carries the chemical, the reading, the reason and the time" and "never carries the PIN"; route: "writes an OVERRIDE audit event" |
| An unsuccessful attempt is never recorded as ACCEPTABLE | service: "is refused for an operator's PIN and changes nothing", "is not written for a refused attempt", "is not written for a refused gate"; route: "leaves the component untouched when the attempt is refused", "writes no audit event for a refused attempt" and "never records a refused attempt as acceptable" |

Also covered: a wrong PIN and an unknown badge are refused with the same 403; the band edges
(93 500 mg and 94 500 mg) cannot be overridden because a weighing inside the tolerance does not
need an override; a component that is already `WEIGHED` or `OVERRIDDEN` cannot be overridden a
second time (`OVERRIDE_NOT_PENDING`, 409); a component that is not the active one is refused
(`COMPONENT_NOT_ACTIVE`, 409); a component that is not in the recipe is refused
(`COMPONENT_NOT_FOUND`, 404); another operator's session is refused with 404, so its existence is
not disclosed; a station with no authoriser refuses the override with 503 rather than accepting it
quietly; a failed audit write fails the override.

### The edge case — override of an UNDER weight

| Scenario | Test |
|----------|------|
| Override of an UNDER weight: allowed, shown as such | gate: "accepts a reading under the band" — `canOverride` is true and the classification stays `UNDER`; service: "reports the classification of the authorised reading" — `UNDER`; the gate's own test "accepts a reading over the band" pins the other side |

The story's edge case is met by two things together: the override gate removes **only**
`WEIGHT_OUT_OF_TOLERANCE`, so an `UNDER` reading is overridable exactly as an `OVER` reading is;
and the outcome carries the **real** classification of the authorised reading, so the record and
the screen can show that the material was short rather than long. The result of the weighing is
`OVERRIDDEN` and never `ACCEPTABLE`.

## Notes on the decisions the tests pin down

**The scale-side conditions are not overridable.** The gate's tests "keeps an unstable reading as
a reason", "keeps an unavailable scale as a reason", "keeps an uncalibrated scale as a reason" and
"keeps a wrong scale as a reason" all hold. A supervisor judges the **weight**, not the instrument:
the whole point of the confirm gate is that the station does not record a number it cannot trust.
The service's test "is refused when the scale is not answering" reaches the same conclusion
through the service.

**The override gate reuses the confirmation gate.** The gate's test "names every missing condition
at once" asserts the exact order of the reasons — `NO_ACTIVE_COMPONENT`, `READING_NOT_STABLE`,
`SCALE_UNAVAILABLE` — and `WEIGHT_OUT_OF_TOLERANCE` is absent from it even though the reading is
far outside the band. That is the reuse made visible: there is one set of precondition rules, not
two.

**A reading within the tolerance cannot be overridden.** The gate's tests "refuses a reading within
the tolerance", "refuses a reading on the lower band edge" and "refuses a reading on the upper band
edge" hold, and the route's "answers 422 for a reading within the tolerance" reaches the same
conclusion over HTTP. An override on such a record would say something false.

**A refused override leaves no audit event.** This is the answer to the question bolt 022's report
left open for a human. The vocabulary has no type for a refusal, and an `OVERRIDE` event that
describes an override that did not happen would be a lie. The refusal is in the response, and the
supervisor authoriser's own log records the refused attempt with its reason and without the PIN.
The service's tests "is not written for a refused attempt" and "is not written for a refused gate"
and the route's "writes no audit event for a refused attempt" pin it down.

**The override lives on the component, per attempt.** `selectComponent` resets it beside the
preconditions and the live measurement, exactly as ADR-3's reasoning requires for the
preconditions. The aggregate's test "a component without an override carries `override: null`" and
the service's tests "puts the component in the state OVERRIDDEN" and "stores the supervisor, the
reason, the time and the reading" pin the shape of the authorisation.

**The weighing record is not written by this bolt.** Bolt 023 owns the immutable weighing record
and is not merged. This bolt records the override on the **session**: the component's state
becomes `OVERRIDDEN` and its authorisation is stored on the component. Bolt 023 reads those two and
writes them into the record; nothing in this bolt has to change when it lands.

## How the suite was run

```text
pnpm -r typecheck     clean (shared, api, web)
pnpm lint             clean
pnpm format:check     clean
pnpm vitest run --reporter=dot
  Test Files  137 passed (137)
  Tests       2051 passed (2051)
```

## Open points a human still has to decide

1. **Should a refused override leave a record in the audit trail?** This bolt's answer is **no**,
   for the reason given above, and it is recorded in the domain model, the design and this report.
   If the product wants every refused attempt in the audit trail, the audit vocabulary has to grow
   first — a type such as `OVERRIDE_REFUSED` is a shared decision and this bolt does not take it on
   its own. The supervisor authoriser's log is where a refused attempt is visible today.
2. **The summary and the ticket.** The story says "the override appears in the summary and ticket".
   The ticket side already knows about an override — `TicketSummary.override`, `TicketOverride` and
   `statusLineFor` exist in `src/api/src/tickets/ticket-types.ts` and
   `ticket-status-line.ts`. Filling them in from the session's overridden component is bolt 026's
   job (batch completion and the summary read model), so this bolt deliberately leaves the ticket
   module untouched.
3. **The weighing record's `result` field.** Bolt 023 owns it. This bolt's outcome reports
   `result: "OVERRIDDEN"` and the component carries the state `OVERRIDDEN`, so the record has
   everything it needs; the record's own shape is bolt 023's decision.
4. **Whether a supervisor may override their own session's weighing.** Nothing in the story or in
   FR-26 says that a supervisor signed in at the station may not authorise their own weighing, and
   the authoriser of bolt 004 does not distinguish the two. The story's emphasis is on *who
   authorised* the exception, which the record and the audit event both carry. If the product wants
   the signed-in operator and the authorising supervisor to be different people, that is a rule to
   add — and it belongs in the authoriser, not in this bolt.
