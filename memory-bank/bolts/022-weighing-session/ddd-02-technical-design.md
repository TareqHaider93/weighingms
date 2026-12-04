---
stage: design
bolt: 022-weighing-session
created: 2026-12-04T10:00:00Z
---

## Technical Design: weighing-session (bolt 022: identity, lot, container, automatic scale, confirm gate)

This design turns the static model into a concrete extension of bolt 020's module. It stays at the
level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api` — the same pattern bolt 020
established, extended rather than replaced.**

The change is *additive*, which is the project's own rule:

- The **domain** file `weighing-session.ts` gains the precondition value objects and the aggregate
  operations that change them. The existing types, states and operations keep their names and their
  meanings.
- The **application** file `weighing-session-service.ts` gains the use cases. The existing service
  interface keeps its three methods.
- The **presentation** file `weighing-session-routes.ts` gains the routes. The existing routes keep
  their paths and their bodies.
- The **infrastructure** file `prisma-weighing-session-repository.ts` learns to read and write the
  new fields. The Prisma model `WeighingSession` is **extended**, not duplicated: the precondition
  state lives inside the existing `components` JSON, because a component's preconditions have no
  life outside their component.

Rationale:

- The preconditions and the gate are rules about the session, so they belong to the aggregate and
  the service — not to a parallel "precondition service" that would have to read the session and
  write it back, and would leave a window in which two writers could disagree.
- The scale gate of unit 006 already exists as `evaluateConfirmationGate` in `src/api/src/scales`.
  That gate answers the **scale-side** question only. This bolt's gate is the **session-side**
  question: it adds the identity, the lot, the container and the scale choice to the scale-side
  answer. The scale-side gate is **reused**, not re-derived.

### Layer Structure

```text
┌────────────────────────────────────────────────────────┐
│ Presentation: weighing-session-routes.ts                │  HTTP in, HTTP out
├────────────────────────────────────────────────────────┤
│ Application: weighing-session-service.ts                │  the use cases
│               weighing-session-gate.ts                  │  the gate rules
├────────────────────────────────────────────────────────┤
│ Domain: weighing-session.ts                             │  the aggregate, extended
│         session-repository.ts                           │  the persistence contract
├────────────────────────────────────────────────────────┤
│ Infrastructure: prisma-weighing-session-repository.ts  │  MongoDB through Prisma
│                 testing/in-memory-…                    │  the in-memory stand-in
└────────────────────────────────────────────────────────┘
```

New and changed files, inside `src/api/src/weighing-session/`:

- `weighing-session.ts` — **extended**. Adds `IdentityState`, `LotState`, `ContainerState`,
  `Preconditions`, `ConfirmationBlockReason`, `SelectedScale`, `ConfirmationVerdict`, the component's
  `preconditions` field, and the operations `verifyIdentity`, `confirmLot`, `confirmContainer`,
  `resetPreconditions` (called from `selectComponent`) and the typed refusals.
- `weighing-session-gate.ts` — **new**. The gate rules: the evaluation of a confirmation attempt
  from the session's own facts, the scale-side facts and the submitted reading. It holds no state.
- `weighing-session-service.ts` — **extended**. Gains `verifyIdentity`, `confirmLot`,
  `confirmContainer`, `getGate` and `confirmWeighing`.
- `weighing-session-routes.ts` — **extended**. Gains five routes.
- `prisma-weighing-session-repository.ts` — **extended**. Reads and writes the preconditions, and
  refuses a stored precondition state it does not know.
- `src/api/prisma/schema.prisma` — **unchanged in shape**. The `WeighingSession` model's
  `components` JSON column already holds the component documents; the new fields go inside it. No
  migration is needed and no second model is added.
- `src/api/src/app.ts`, `src/api/src/main.ts` — **extended** to wire the new dependencies.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession`, like every other route of bolt 020.

- **POST /weighing-session/sessions/:sessionId/components/:chemicalId/identity** — *Request*:
  `{ "code": "DYE-4471" }`. *Response* 200: the session body, with the component's new precondition
  state. *Behaviour*: verifies the identity of the **active** component against the scanned code.
  The code must be the active component's own chemical id. *Refusals*: 400 (no code, or a code that
  is not text), 404 (no such session or component), 409 (the component is not the active one —
  there is nothing to verify against; and the session belongs to another operator), 422
  (`IDENTITY_MISMATCH`, the code names a different chemical).
- **POST /weighing-session/sessions/:sessionId/components/:chemicalId/lot** — *Request*:
  `{ "lot": "2026-0387" }`. *Response* 200: the session body. *Behaviour*: confirms the lot. The
  lot named must be one the operator is allowed to confirm — the proposed lot of the component, or
  another lot the operator names explicitly (the recipe proposes; the operator confirms, D-10).
  *Refusals*: 400 (no lot), 404 (no such session or component), 409 (the session belongs to another
  operator; the component has **no** proposed lot — `LOT_UNAVAILABLE`, the clear message of the edge
  case).
- **POST /weighing-session/sessions/:sessionId/components/:chemicalId/container** — *Request*:
  `{ "containerId": "C-12" }` or `{ "tag": "CT-C-12" }`. *Response* 200: the session body, with the
  confirmed container and its tare. *Behaviour*: confirms the container. A container named by its id
  or by its tag is looked up through the container service; the found container's **tare** applies
  from that moment. *Refusals*: 400 (neither an id nor a tag), 404 (no such session or component;
  the container service's own `CONTAINER_NOT_FOUND`), 409 (the session belongs to another operator;
  `CONTAINER_OUT_OF_SERVICE`).
- **GET /weighing-session/sessions/:sessionId/gate** — *Response* 200: the gate verdict —
  `{ "canConfirm": true, "reasons": [], "message": "", "scaleId": "precision", "scaleName":
  "Precision Scale" }`. *Behaviour*: reports whether a confirmation would be accepted right now,
  **without** a reading. It answers the session-side conditions and the scale-side conditions, and it
  writes nothing. When no component is active, `canConfirm` is false and the reason is
  `IDENTITY_UNVERIFIED`? No — the verdict for a session with no active component is
  `NO_ACTIVE_COMPONENT`, a reason of its own. *Refusals*: 404 (no such session), 409 (the session
  belongs to another operator).
- **POST /weighing-session/sessions/:sessionId/confirm** — *Request*:
  `{ "netMg": 94000, "scaleId": "precision" }`. *Response* 200: `{ "accepted": true, "verdict":
  {...} }`. *Behaviour*: the confirmation attempt. The **submitted** reading is the one evaluated.
  `scaleId` is optional: when it is absent the selected scale is used. When it is present it must
  be the selected scale, or the attempt is refused with `WRONG_SCALE`. *Refusals*: 400 (no reading,
  or a reading that is not a whole number of milligrams of zero or more), 404 (no such session),
  409 (the session belongs to another operator; the component is not active), 422 (the gate's
  reasons — `WEIGHT_OUT_OF_TOLERANCE` for the 94.6 g case, and the other conditions named
  individually).

The response body of the four session-changing routes is the **same** body bolt 020 already
returns — `session`, `active`, `suggested` — with the component's `preconditions` inside the
session. The browser therefore needs no new shape to show the identity, the lot and the container.

### The wire shape of the component

```text
{
  "chemicalId": "DYE-4471",
  "name": "Remazol Yellow RGB",
  "kind": "DYE",
  "sequence": 3,
  "targetMg": 94000,
  "toleranceMg": 500,
  "proposedLot": "2026-0387",
  "state": "ACTIVE",
  "preconditions": {
    "identity": { "state": "VERIFIED", "verifiedChemicalId": "DYE-4471" },
    "lot": { "state": "CONFIRMED", "lot": "2026-0387" },
    "container": {
      "state": "CONFIRMED",
      "containerId": "C-12",
      "tag": "CT-C-12",
      "type": "BUCKET",
      "tareMg": 214000
    }
  }
}
```

## Key Design Decisions

1. **The aggregate is extended; nothing is renamed or repurposed.**
   - `SessionComponent` gains `preconditions`. The existing fields keep their names and their
     meanings, and the existing operations keep their behaviour.
   - The preconditions are reset by `selectComponent` **beside** the existing reset of the live
     measurement. The reset is part of the same operation, so a caller cannot forget it.
   - *Widen, don't repurpose* is a project rule (the memory of a past unit's port widening): the
     new state is added, and the old fields are untouched.

2. **The preconditions live in the component, not in a parallel structure.**
   - The component's identity says nothing about any other component, and the aggregate already
     knows which component is active. A separate "precondition store" would need its own key by
     chemical id, its own consistency rules and its own place in the repository, for the same facts.
   - The Prisma model needs **no** new column: the `components` JSON already holds the component
     documents, and the preconditions are part of a component document.

3. **The confirmation gate is a pure function in its own file.**
   - `weighing-session-gate.ts` takes the session's facts, the scale-side facts and the submitted
     reading, and returns a verdict. It holds no state and performs no I/O.
   - The scale-side part is **reused**: the scale service's `attemptConfirmation` already judges
     stability, availability and calibration, and writes the calibration-block audit event. This
     bolt calls it and adds the session-side reasons to the result.
   - The gate's reasons are the union of the scale gate's reasons and the session's own. The scale
     gate's `READING_NOT_ACCEPTABLE` is **not** used, because this bolt judges the reading itself
     with the shared classifier and names the reason `WEIGHT_OUT_OF_TOLERANCE`, which is the code
     the requirements ask for (FR-24).

4. **The submitted reading is the one judged.**
   - The confirm route takes `netMg` from the body and classifies **that** number against the
     component's target and tolerance and the selected scale's profile.
   - The scale is **not** read for the weight. It is read for the scale-side facts only: the
     stability of the reading it holds, whether it is available, and whether it is in calibration.
   - This is what makes the 94.6 g refusal exact: 94 600 mg is `OVER` against the 93 500–94 500 mg
     band, and nothing the scale is showing can change that.

5. **The scale is derived at the moment it is needed.**
   - `selectScale(target, rule)` from the shared kernel, with the rule from the configuration
     service (`getRuleConfiguration`). The configuration carries the threshold and the two profiles
     (bolt 005).
   - Because it is derived, a threshold changed mid-session applies on the next selection of the
     component (story 005's edge case) without anything having to be invalidated.
   - The **target** of the selection is the component's target. The scale capacity is treated as net
     of the container (A-4), which is the kernel's own rule.

6. **The operator never names the scale, and a name that is wrong is refused.**
   - There is no route that sets a component's scale. There is no operation on the aggregate that
     does it either. The scale is a derived fact.
   - The confirm route **accepts** a `scaleId` so that a tampered client can be caught: a
     `scaleId` that is not the selected scale is refused with `WRONG_SCALE` (FR-14's "the server
     rejects any request that supplies a different scale than the rule selects").
   - The confirm route **without** a `scaleId` is the normal path: the selected scale is used.

7. **The identity comparison is on the chemical id, case-insensitively and trimmed.**
   - A barcode reader and a keyboard differ far more often in case and surrounding spaces than a
     chemical id genuinely differs. The same rule the batch selection already uses for the card
     code (D-9's sibling) is used here.
   - A code that names **another** chemical is a **mismatch**, refused with its own error, and
     nothing changes.

8. **The lot confirmation takes the lot from the caller, and the proposal is the default.**
   - The recipe proposes the lot (D-10). The operator confirms it on screen. The confirm route
     accepts the lot the operator confirmed — which is normally the proposed one — so the record can
     carry a lot that is not the proposal when the operator types another.
   - A component with **no** proposed lot cannot have a lot confirmed: the route refuses with
     `LOT_UNAVAILABLE` and a message that says why. The edge case of story 004 is a **clear
     message**, not a silent block.

9. **The container is looked up through the container service, never by hand.**
   - The container service already owns the lookup by id and by tag, the out-of-service refusal and
     the tare validation (bolt 006). The confirmation calls it and uses the tare it returns.
   - The confirmed container carries the **tare of the container that was confirmed**. A scan that
     replaces the proposal therefore replaces the tare as well, and a rejected scan changes nothing.

10. **A refused scan never destroys a good state.**
    - A mismatched barcode leaves the identity as it was. An unknown container leaves the confirmed
      container as it was. The operator may scan twice; a bad scan must not cost a good
      verification.

11. **The gate reports every reason.**
    - FR-24 lists the conditions that must all hold, and story 006 asks the refusal to name "the
      missing condition". The verdict carries the whole list, and the message joins them in the
      order the operator would act in: what to fix first, the preconditions, then the reading, then
      the scale.

12. **The audit service is used for exactly one thing: the calibration block.**
    - The scale service already writes `CALIBRATION_BLOCK` when a scale is out of calibration
      (bolt 015). This bolt does not write a second event for it.
    - A refused confirmation is **not** an audit event in this bolt. The audit event types the
      project defines are `OVERRIDE`, `ABANDON`, `REPRINT` and `CALIBRATION_BLOCK`; none of them
      is "a confirmation was refused", and adding one would change the audit vocabulary, which is
      a shared decision. The refusal is reported to the caller and is visible in the weighing
      record of bolt 023, which is where an unsuccessful attempt is visible.
    - *Recorded as a review point:* if the product wants every refused confirmation in the audit
      trail, the audit vocabulary has to grow first.

13. **The service reads the session's own state, not a cached copy.**
    - The gate reads the session from the repository at the moment it is asked. The preconditions
      are working state on the session, and a stale copy would let a confirmation through on facts
      the operator has already changed.

## Data Persistence

- **Table** `WeighingSession` (MongoDB through Prisma): **unchanged in shape**. The new state goes
  inside the `components` JSON column, because a component's preconditions are part of the
  component document.
  - `components` — the recipe snapshot, and now each component document also carries
    `preconditions`: `identity` (`state`, `verifiedChemicalId`), `lot` (`state`, `lot`) and
    `container` (`state`, `containerId`, `tag`, `type`, `tareMg`).
  - *Relationships*: none, as before.
- **Validation on read.** The repository refuses a stored component whose precondition state is not
  one the station knows, exactly as it refuses an unknown component state. A malformed record is
  refused rather than trusted.
- **Quantities**: `tareMg` is a whole number of milligrams (ADR-1). `targetMg` and `toleranceMg` are
  unchanged.
- **Migration**: none. `prisma db push` is not needed because no column changed.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, as in bolt 020. A request without a valid token is refused with 401 before any rule runs. |
| Authorization | The session belongs to the operator who opened it. Another operator's session is refused with 404, so its existence is not disclosed to a stranger. |
| Data at rest | Nothing secret is stored. The preconditions are facts about a weighing: which chemical was scanned, which lot was confirmed, which container and its tare. |
| Input safety | Every id, code, lot and reading is read and checked at the route boundary. A reading that is not a whole number of milligrams of zero or more is refused with 400 — a malformed answer is refused rather than trusted (the project rule). |
| Tampering with the scale | The confirm route refuses a `scaleId` that is not the selected scale, so a client cannot choose the scale (FR-14). |
| Audit trail | The calibration block is written by the scale service, as it already is. This bolt adds no audit event; see decision 12. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | `tareMg`, `targetMg`, `toleranceMg` and the submitted `netMg` are whole milligrams throughout. The classifier is the shared kernel's, which works on branded quantities. |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the aggregate and at the gate, and an API test at the route. The 94.6 g refusal is tested at both levels. |
| NFR-05 Immutability | Not this bolt's concern: the weighing record is bolt 023's. The session remains working state and stays outside the protected set. |
| NFR-06 Durability | The preconditions are saved **before** the response is sent, so a reload finds the confirmed lot and container (FR-44's foundation). |
| NFR-11 Configurability | The scale threshold and the scale profiles come from the configuration service, never from code. |
| NFR-12 Integration | The container is reached through the container service and the scale through the scale service; the OrgaTEX adapter is not touched by this bolt at all. |
| Performance | The gate is a pure function over a handful of conditions. The service makes one session read, one configuration read and one scale-status read per attempt. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| The request names no code, lot, container or reading | `INVALID_SESSION_REQUEST` | 400 | A blank or non-text value at the route boundary. |
| The reading is not a whole number of milligrams of zero or more | `INVALID_WEIGHT` | 400 | A malformed answer is refused rather than trusted. |
| No such session, or one belonging to another operator | `SESSION_NOT_FOUND` | 404 | Bolt 020's rule, unchanged. |
| No such component in the session | `COMPONENT_NOT_FOUND` | 404 | A chemical id the recipe does not carry. |
| The container names no known container | `CONTAINER_NOT_FOUND` | 404 | The container service's own refusal, passed on unchanged. |
| The container is out of service | `CONTAINER_OUT_OF_SERVICE` | 409 | The container service's own refusal, passed on unchanged. |
| The session belongs to another operator | `SESSION_OWNED_BY_ANOTHER_OPERATOR` | 409 | At the start; the owner is named so the operator can find them. |
| The component is not the active one | `COMPONENT_NOT_ACTIVE` | 409 | There is nothing to verify against, and a confirmation belongs to the active component. |
| The scanned code names a different chemical | `IDENTITY_MISMATCH` | 422 | FR-08's mismatch error. The identity stays unverified. |
| The component has no proposed lot | `LOT_UNAVAILABLE` | 409 | FR-09's edge case: no lot is available for this dyestuff. |
| The confirmation names a scale the rule did not select | `WRONG_SCALE` | 422 | FR-14. |
| The confirmation is refused by the gate | `CONFIRMATION_REFUSED` | 422 | The details carry the reasons and the submitted reading's classification. The code `WEIGHT_OUT_OF_TOLERANCE` is used when the reading itself is the problem, because FR-24 and the unit's success criteria name it. |

**The `WEIGHT_OUT_OF_TOLERANCE` code.** The requirement says the server returns
`WEIGHT_OUT_OF_TOLERANCE` for a reading outside the tolerance. The gate reports several reasons at
once, so the refusal carries one code and the whole reason list in the details. When the **only**
reason is the reading, the code is `WEIGHT_OUT_OF_TOLERANCE`; when other reasons are present too,
the code is `CONFIRMATION_REFUSED` and the reasons — including `WEIGHT_OUT_OF_TOLERANCE` — are in the
details. The unit's success criterion ("an API confirmation of 94.6 g for Yellow RGB is refused
with `WEIGHT_OUT_OF_TOLERANCE`") is met exactly, because that attempt has one reason.

## Test Design (drives Stage 4 and Stage 5)

Test-first, in groups:

- **The aggregate, unit**: verifying the right chemical makes the identity `VERIFIED`; verifying a
  different chemical is refused and changes nothing; verifying a component that is not active is
  refused; confirming the proposed lot moves the lot to `CONFIRMED`; confirming a component with no
  proposed lot is refused; confirming a container records its id, tag and tare; the preconditions
  are reset when the operator switches components; the preconditions of one component never touch
  another's; switching away and back leaves the identity unverified.
- **The gate, unit**: every reason is reported; the reason list is empty when everything holds; the
  submitted reading is the one judged (a submitted 94 600 mg is `OVER` while the held reading is
  acceptable); a scale that is not the selected one is refused with `WRONG_SCALE`; the reasons come
  back in the operator's order of action.
- **The service, unit**: the identity is verified for the active component only; a mismatch leaves
  the session untouched; the lot is confirmed and saved; the container is looked up by id and by tag
  and its tare is saved; an unknown container is refused and the previous confirmation survives; the
  scale is derived from the configuration and not from the caller; a threshold change applies on the
  next selection; the gate is asked about the scale-side facts through the scale service; a refusal
  is reported with its reasons.
- **The routes, API**: 401 without a token on every new route; 200 for a successful verification,
  lot confirmation, container confirmation, gate query and confirmation; 400 for a malformed body;
  404 for an unknown session or component; 409 for another operator's session and for a component
  that is not active; 422 for the mismatch, for the wrong scale and for the 94.6 g refusal; and the
  assertion that **no** route in the module changes a component's scale.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `ContainerService` | The container lookup and the tare | Bolt 006's service, called as it is. |
| `ScaleService` | The scale-side facts and the calibration-block audit event | Bolt 015's service. `attemptConfirmation` gives the stability, availability and calibration reasons; the scale list gives the profile. |
| `ConfigurationService` | The scale threshold and the scale profiles | Bolt 005's service. `getRuleConfiguration` gives the `ScaleSelectionRule`. |
| `@weighingms/shared` | The classifier, the target, the scale selection | Unit 001's kernel, used as it is. |
| `SessionRepository` | The session and its components | Bolt 020's port, extended to carry the preconditions. |
| `AuditService` | The calibration-block event | **Not called directly by this bolt** — the scale service writes it. |

## Open Points for Review

1. **The confirm route accepts a `scaleId` it must then refuse.** The alternative is to ignore the
   field entirely. It is **not** ignored, because FR-14 says the server "rejects any request that
   supplies a different scale than the rule selects" — so a request that supplies one has to be
   answered, not silently accepted. A request that supplies **no** scale is the normal path.
2. **A refused confirmation is not an audit event.** The audit vocabulary has no type for it, and
   adding one changes a shared decision. The refusal is visible in the response and, from bolt 023,
   in the weighing record.
3. **The lot the operator confirms may differ from the proposed lot.** The route takes the lot from
   the body. The story only asks that the proposed lot is **displayed** for confirmation and that an
   unconfirmed lot blocks the confirmation; taking the lot from the body is what makes the
   confirmation a fact about what was really used.
4. **The preconditions reset on a switch, including on a switch back.** This is the reading of
   story 003's edge case chosen in the domain model and recorded there.
5. **No ADR is proposed.** The decisions here follow the patterns bolts 001, 002, 005, 006, 014,
   015 and 020 established. ADR-1 (the quantity brand) and ADR-2 (the rounding rule) constrain the
   model and are honoured: every quantity is whole milligrams and no derived tolerance is computed
   in this bolt — the tolerance comes from the recipe.
