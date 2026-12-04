---
stage: design
bolt: 025-weighing-session
created: 2026-12-04T11:45:00Z
---

## Technical Design: weighing-session (bolt 025: overshoot blocked, surplus reported)

This design turns the static model into a concrete extension of bolts 020 and 022's module. It stays
at the level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api` — the same pattern bolts 020
and 022 established, extended rather than replaced.**

The change is *additive*, which is the project's own rule:

- The **domain** file `weighing-session.ts` is **unchanged by this bolt**. The surplus is derived, so
  the aggregate gains no field and no operation. This is a deliberate difference from bolt 022,
  which had to extend the aggregate because the preconditions are state.
- The **application** file `weighing-session-service.ts` gains one use case, `getOvershoot`.
- The **presentation** file `weighing-session-routes.ts` gains one route, a query.
- The **infrastructure** is **untouched**: the Prisma model `WeighingSession` is unchanged, no
  migration is needed, and the repository learns nothing.

Rationale:

- The overshoot is a **fact about a reading**, not a state of the session. Modelling it as state
  would put a value in the database that can stop being true — the operator removes material, the
  weight comes back into range, and the stored surplus is now a lie.
- The rules that already exist must not be re-derived. The confirmation gate already judges a reading
  against the active component's target and tolerance with the shared kernel. The overshoot report
  needs **the same judgement**, so the judgement is extracted into one function that both use. Two
  implementations of the same band would eventually disagree, and the browser would show a surplus
  that the gate does not believe.

### Layer Structure

```text
┌────────────────────────────────────────────────────────┐
│ Presentation: weighing-session-routes.ts                │  HTTP in, HTTP out
├────────────────────────────────────────────────────────┤
│ Application: weighing-session-service.ts                │  the use cases
│               weighing-session-overshoot.ts             │  the overshoot rules
│               weighing-session-gate.ts                  │  the gate rules (bolt 022)
├────────────────────────────────────────────────────────┤
│ Domain: weighing-session.ts                             │  the aggregate (unchanged)
│         session-repository.ts                           │  the persistence contract
├────────────────────────────────────────────────────────┤
│ Infrastructure: prisma-weighing-session-repository.ts  │  MongoDB through Prisma
│                 testing/in-memory-…                    │  the in-memory stand-in
└────────────────────────────────────────────────────────┘
```

New and changed files, inside `src/api/src/weighing-session/`:

- `weighing-session-overshoot.ts` — **new**. The overshoot rules: the evaluation of a live reading
  against the active component, the surplus report and the band. It holds no state and performs no
  I/O.
- `weighing-session-gate.ts` — **extended**. The **reading judgement** is extracted into one shared
  function, `judgeReading`, which the gate and the overshoot module both call, so the two can never
  disagree about a reading. The gate's own reasons and message are unchanged.
- `weighing-session-service.ts` — **extended**. Gains `getOvershoot` and the conversion of the
  configured approaching percentage.
- `weighing-session-routes.ts` — **extended**. Gains one route.
- `weighing-session.ts` — **unchanged**. The aggregate gains nothing.
- `src/api/prisma/schema.prisma` — **unchanged**. No column changed and no model is added.
- `src/api/src/app.ts` — **unchanged**. The router already exists and is mounted.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession`, like every other route of bolts 020 and
022.

- **GET /weighing-session/sessions/:sessionId/overshoot?netMg=96400** — *Response* 200:
  `{ "state": { "isOvershooting": true, "classification": "OVER", "surplus": { "amountMg": 2400, "percentOfTarget": 2.55 }, "targetMg": 94000, "netMg": 96400, "message": "…" }, "targetMg": 94000, "toleranceMg": 500, "minMg": 93500, "maxMg": 94500, "scaleId": "precision", "scaleName": "Precision Scale" }`.
  - *Behaviour*: judges the **submitted** live weight against the **active** component and reports
    the surplus. It writes nothing, so the browser may ask for it on every streamed reading.
    The band (`minMg`, `maxMg`) is the inclusive acceptable range of the active component, so the
    browser draws the same band the server judged against.
  - *Refusals*: 400 (the reading is missing, not a whole number of milligrams of zero or more, or
    not a number), 404 (no such session, or one belonging to another operator), 409 (the session
    belongs to another operator — see the note below).

  **The `netMg` is a query parameter, not a body.** The browser asks this on every streamed reading,
  so it is a read: a `GET` may be cached by a proxy, and a cached surplus would be a stale surplus
  shown to the operator as if it were live. The `Cache-Control: no-store` header is set on the
  response for the same reason. The scale unit's own live route already reads its target and
  tolerance from the query (`readQueryContext`), so this is the house pattern for "judge a number I
  am holding".

  **The reading is optional.** With no `netMg` the route reports the state of the session's own
  facts: the classification and the band, with no surplus and no net weight. That is what the
  browser shows before the first reading arrives. It is **not** an error — a missing reading is a
  missing fact, not a malformed request.

### The wire shape of the overshoot report

```text
{
  "state": {
    "isOvershooting": true,
    "classification": "OVER",
    "surplus": { "amountMg": 2400, "percentOfTarget": 2.55 },
    "targetMg": 94000,
    "netMg": 96400,
    "message": "Over target by 2.4 g (+2.55%). Remove material or ask a supervisor to override."
  },
  "targetMg": 94000,
  "toleranceMg": 500,
  "minMg": 93500,
  "maxMg": 94500,
  "scaleId": "precision",
  "scaleName": "Precision Scale"
}
```

The surplus is the **shared kernel's own `Surplus`**, sent as it is: `amountMg` is a whole number of
milligrams and `percentOfTarget` is a ratio in percent (2.55 means 2.55 %). It is not re-derived,
renamed or rounded again on the way out.

## Key Design Decisions

1. **The aggregate is not extended.**
   - `weighing-session.ts` is byte-for-byte unchanged by this bolt.
   - The surplus is **derived**, so there is no field to add, no stored state to validate on read and
     no migration. The repository is untouched.
   - This is the project's own "widen, don't repurpose" rule applied in its purest form: the
     alternative would have been to write a surplus into the component's document, which would have
     made a fact-that-can-stop-being-true stored beside facts that cannot.

2. **The reading judgement is extracted, not duplicated.**
   - A new exported function in `weighing-session-gate.ts`:
     `judgeReading(component, scale, netMg) → WeightResult | null`.
   - It builds the target with the kernel's `createWeighingTarget` and calls the kernel's `classify`
     with the configured approaching percentage.
   - The gate calls it; the overshoot module calls it. There is exactly **one** place in the API that
     turns a reading and a component into a classification, a hint set and a surplus.
   - *Rationale:* the acceptance criteria demand both "the surplus +2.4 g (+2.55%)" and "confirmation
     is unavailable". Those are two statements about the **same** reading. If the two were computed by
     two code paths, the browser could be shown a surplus for a reading the gate considers
     acceptable. The shared function makes that impossible rather than merely unlikely.

3. **The overshoot report is a query, and it is a separate route from the gate.**
   - The gate answers "may this weighing be confirmed?" — a question about the session's conditions.
     It is asked without a reading most of the time.
   - The overshoot report answers "how much too much is it right now?" — a question about **one
     reading**. It is asked on every streamed reading.
   - They are different questions with different rates and different lifetimes, so they are different
     routes. They share the judgement underneath (decision 2).
   - The report adds **no** route that changes the session. An overshoot offers Re-tare, Quit and
     Supervisor override, and all three of those belong to other bolts (FR-18 / bolt 015,
     story 009 / bolt 023, story 008 / bolt 024). This bolt adds none of them and pretends to none.

4. **The band is stated by the server.**
   - The report carries `targetMg`, `toleranceMg`, `minMg` and `maxMg`, derived by the kernel's
     `acceptableRange`.
   - The browser draws the tolerance band on the progress bar. If the browser derived the band
     itself from the target and the tolerance, it would have to re-implement the clamp at zero and
     the inclusive edges — the two places the kernel's own rules are subtle (ADR-2). The server
     states the band, and the browser draws it.

5. **The surplus is absent, never zero.**
   - `surplus` is `null` for `UNDER` and for `ACCEPTABLE`.
   - "There is no surplus" and "the surplus is nothing" are different statements. A zero surplus on an
     acceptable reading would make a browser that checks `surplus !== null` show a surplus panel with
     "+0.0 g" on a perfectly good weighing.

6. **An overshoot leaves no trace.**
   - Nothing is written when the reading is over, and nothing is written when it comes back into
     range. The report is a value.
   - This is what makes the story's edge case true by construction: "weight returns into range after
     removal → result returns to `ACCEPTABLE`". There is no stored surplus to clear and therefore no
     way to forget to clear it.
   - No audit event is written either. The audit vocabulary is `OVERRIDE`, `ABANDON`, `REPRINT` and
     `CALIBRATION_BLOCK`; a high reading is not an exceptional action, it is a thing the operator is
     about to fix, and adding a type would change a shared decision.
     *Recorded as a review point:* if the product wants every overshoot in the audit trail, the audit
     vocabulary has to grow first.

7. **The percent and basis-point boundary — the conversion is made once, in one direction, at the
   API's edge.**
   - **The mismatch.** The shared kernel's classifier takes the approaching percentage as a **whole
     percent** — `classify(weightMg, target, scale, approachingPercent)` validates
     `Number.isSafeInteger(approachingPercent)` and refuses anything else with
     `INVALID_APPROACHING_PERCENT`. Bolt 002's `ToleranceRule` is the same: `percentage` is a whole
     percent. The station configuration (bolt 005) stores the same quantity in **basis points**:
     `approachingPercentageBasisPoints: 1000` means 10 %.
   - **The direction.** The conversion is made **from the configuration's basis points down to the
     kernel's whole percent**: `approachingPercent = approachingPercentageBasisPoints / 100`.
     Basis points are the finer unit, so dividing down can only lose precision that the kernel
     cannot represent anyway; converting the other way — multiplying a whole percent up to basis
     points — would be lossless but would still land on a whole percent, so it would gain nothing.
   - **The fraction case.** A configuration of 1 250 basis points is 12.5 %, which is **not** a whole
     percent and **cannot** be handed to the kernel at all: `classify` refuses a non-integer. The
     conversion therefore does **not** round — a rounded 12.5 % would be a *different rule* than the
     one the supervisor configured, and the rounding would be invisible. Instead:
     - a configured percentage that is a whole number of percent is converted exactly;
     - a configured percentage that is **not** is refused by the **configuration** (bolt 005's own
       validation), not silently rounded here.
   - **Where the conversion lives.** It lives in the **API's application layer**, in the weighing
     session service, next to the configuration read — not in the shared kernel and not in the
     browser. The shared kernel keeps its whole-percent rule, the configuration keeps its
     basis-points rule, and the API is the place where the two meet. This is the same shape the
     scale unit already uses: `WeighingContext.approachingPercent` is a whole percent, and the
     scale unit's default is `DEFAULT_APPROACHING_PERCENT = 10`.
   - **The conversion is exported and named**, so that the rule is stated once and can be tested
     once: `approachingPercentFromBasisPoints(basisPoints)`.
   - **The default 0.5 % tolerance never crosses this boundary in this bolt.** The active component's
     tolerance is the **recipe's** tolerance, and the recipe always carries one, so the configured
     default tolerance (`percentageBasisPoints`) is never needed to judge an overshoot. This is
     bolt 022's observation, and it holds here: the *tolerance* is a recipe value and the *approaching
     percentage* is a configuration value, and only the latter is a percentage that has to cross.
   - *Recorded as a review point:* the configured default tolerance is currently **never** resolved
     anywhere in the API — `resolveTolerance` is called in the shared kernel's tests but by no
     production code path, because the recipe always carries the tolerance. That is a fact about the
     system as it stands, not something this bolt changes.

8. **The submitted reading is the one judged.**
   - The route takes `netMg` from the query and judges **that** number.
   - The scale is not read for the weight. It is read for the scale-side facts only, and the scale
     the report names is the one the **rule selects** for the active component — derived, never
     stored (bolt 022's invariant).
   - The same rule the confirmation gate follows, so the two agree.

9. **The route answers 404 for another operator's session, not 409.**
   - Bolt 022's session routes answer 404 for another operator's session, so its existence is not
     disclosed to a stranger. The confirm route answers 409 with `SESSION_OWNED_BY_ANOTHER_OPERATOR`
     because the operator needs to know whose session it is.
   - The overshoot report is a **read**, so it follows the read rule: 404. The route is a query about
     a session the caller may not even know exists.

## Data Persistence

- **Table** `WeighingSession` (MongoDB through Prisma): **unchanged**. No column changed, no model
  added, no migration.
  - The reason is the derived surplus: there is nothing to store.
- **Validation on read**: unchanged. The repository refuses a malformed record exactly as bolt 022
  left it, and this bolt adds no new stored state to validate.
- **Quantities**: `amountMg`, `targetMg`, `toleranceMg`, `minMg`, `maxMg` and `netMg` are whole
  milligrams throughout (ADR-1). `percentOfTarget` is a display ratio, not a quantity, and is
  deliberately not branded.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, as in bolts 020 and 022. A request without a valid token is refused with 401 before any rule runs. |
| Authorization | The session belongs to the operator who opened it. Another operator's session is refused with 404, so its existence is not disclosed to a stranger. |
| Data at rest | Nothing is stored by this bolt. |
| Input safety | The reading is read and checked at the route boundary: it must be a whole number of milligrams of zero or more. A malformed answer is refused rather than trusted. |
| Tampering with the target | The caller cannot name a target. The report's target is the **active component's** target from the session, so a client cannot ask for the surplus of a target of its choosing. |
| Caching | The response carries `Cache-Control: no-store`. A cached surplus shown as live would be worse than no surplus at all. |
| Audit trail | No audit event is written. See decision 6. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | Every weight in the report is a whole number of milligrams, and the surplus is the kernel's own `Surplus`. The percentage is a display ratio. |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the overshoot module and an API test at the route. The 96.4 g surplus (2 400 mg, 2.55 %) is asserted at both levels. |
| NFR-05 Immutability | Not this bolt's concern: the weighing record is bolt 023's. Nothing is written here at all. |
| NFR-06 Durability | Nothing is written, so there is nothing to be durable. The report is derived from the stored session and the live reading. |
| NFR-11 Configurability | The approaching percentage comes from the configuration service, never from code. The conversion is at the boundary. |
| NFR-12 Integration | The shared kernel is reached as it is; the configuration is read through the configuration service. The OrgaTEX adapter is not touched. |
| Performance | The report is a pure evaluation over a handful of facts plus one session read and one configuration read. It adds no write and no extra round trip to the confirmation path. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| The reading is not a whole number of milligrams of zero or more | `INVALID_WEIGHT` | 400 | A malformed answer is refused rather than trusted. The same code and status the confirm route uses, so the browser has one rule for a bad weight. |
| The reading is not a number at all | `INVALID_WEIGHT` | 400 | The same rule: `NaN` is not a weight. |
| No such session, or one belonging to another operator | `SESSION_NOT_FOUND` | 404 | Bolt 020's rule, unchanged. The report is a read, so it does not disclose the owner. |
| The session belongs to another operator | `SESSION_OWNED_BY_ANOTHER_OPERATOR` | 409 | Only from the service's own start path, unchanged from bolt 022. |

**A missing reading is not an error.** With no `netMg` the route answers 200 with the session's own
state and no surplus. The browser asks the route before the first reading arrives, and a 400 there
would be a false alarm.

## Test Design (drives Stage 4 and Stage 5)

Test-first, in the order the layers sit: the overshoot module's rules first, then the shared reading
judgement, then the service's orchestration, then the HTTP surface.

- **The overshoot module, unit**: the 96.4 g reading of Yellow RGB gives a surplus of 2 400 mg and
  2.55 %; the reading is `OVER` and `isOvershooting` is true; a reading inside the band is
  `ACCEPTABLE` with **no** surplus; a reading below the band is `UNDER` with no surplus; the surplus
  is absent rather than zero; the report carries the inclusive band of the active component; the
  report names the scale the rule selects; a report for a session with no active component has no
  classification and no surplus; and the reading that comes back into range after removal is
  `ACCEPTABLE` again with no surplus.
- **The shared judgement, unit**: the gate and the overshoot module classify the **same** reading
  identically — the assertion that pins the two together.
- **The service, unit**: the report is computed for the **active** component; another component's
  target is not in the report and is not changed; the configured approaching percentage is converted
  from basis points to the kernel's whole percent; a configuration whose percentage is not a whole
  percent of a percent is refused rather than rounded; the report is not written to the repository.
- **The routes, API**: 401 without a token; 200 with the surplus for 96.4 g; 200 with no surplus for
  94.0 g; 200 with no reading at all; 400 for a malformed reading; 404 for an unknown session; 404
  for another operator's session; and the assertion that the module's route table contains **no** path
  that changes a component's target.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `@weighingms/shared` | The classifier, the target, the acceptable range, the surplus | Unit 001's kernel, used as it is. The arithmetic is **not** re-derived. |
| `ConfigurationService` | The approaching percentage | Bolt 005's service. `getRuleConfiguration` gives the basis points, which are converted at the API's edge. |
| `SessionRepository` | The session and its active component | Bolt 020's port, unchanged. |
| `ScaleService` | The scale-side facts | **Not called by this report.** The report judges the weight, not the scale's health; the gate already answers that question. |
| `AuditService` | The audit trail | **Not called.** See decision 6. |

## Open Points for Review

1. **The report is a `GET` with the reading in the query.** The alternative is a `POST` with a body,
   which would keep the reading out of the URL. A `GET` was chosen because the browser polls it with
   the live reading and because it matches the scale unit's own live route. The `Cache-Control:
   no-store` header answers the caching objection that the query string would otherwise raise.
2. **The report carries no action.** An overshoot offers Re-tare, Quit and Supervisor override, and
   this bolt offers none of them, because all three belong to other bolts. A browser that shows the
   surplus panel before those bolts land will show the panel without its buttons.
3. **The overshoot writes no audit event.** The vocabulary has no type for it. Recorded as a review
   point in decision 6.
4. **The percentage conversion refuses a fractional whole percent.** The alternative — rounding 12.5 %
   to 12 % or 13 % — would silently change the configured rule. Refusing is the configuration's job,
   and it is where the value is validated. *Recorded as a review point:* bolt 005's configuration
   validation currently accepts **any** basis point count, so a supervisor can store 1 250 today. This
   bolt refuses it at the point of use and reports it; tightening the configuration's own validation
   is a bolt-005 change, not this bolt's.
5. **No ADR is proposed.** The decisions here follow the patterns bolts 001, 002, 005, 020 and 022
   established. ADR-1 (the quantity brand), ADR-2 (the rounding rule) and ADR-3 (the preconditions
   belong to the attempt) constrain the model and are honoured: every quantity is whole milligrams,
   the surplus percentage is the kernel's own rounded-to-two-places value, and no state is added to
   the component document.
