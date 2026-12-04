---
stage: design
bolt: 024-weighing-session
created: 2026-12-04T11:30:00Z
---

## Technical Design: weighing-session (bolt 024: supervisor override)

This design turns the static model into a concrete extension of bolt 020's and bolt 022's module. It
stays at the level of contracts and structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api` — the same pattern bolt 020
established and bolt 022 extended, extended rather than replaced.**

The change is *additive*, which is the project's own rule:

- The **domain** file `weighing-session.ts` gains the override value object, the component's
  `override` field and the aggregate operation that applies it. The existing types, states and
  operations keep their names and their meanings.
- The **gate** file `weighing-session-gate.ts` — bolt 022's pure module — gains the override
  evaluation. It stays pure: it judges the facts it is given and writes nothing.
- The **application** file `weighing-session-service.ts` gains the override use case. The existing
  service interface keeps its methods.
- The **presentation** file `weighing-session-routes.ts` gains the override route.
- The **infrastructure** file `prisma-weighing-session-repository.ts` learns to read and write the
  override. The Prisma model `WeighingSession` is **extended**, not duplicated: the override lives
  inside the existing `components` JSON, because an override has no life outside its component.

Rationale:

- The override is a rule about the session, so it belongs in the aggregate and the service — not to
  a parallel "override service" that would have to read the session and write it back.
- The supervisor authoriser of bolt 004 already exists and is **not** wired into the app. This bolt
  calls it **and** wires it in. It is not re-implemented: the PIN check goes through the existing
  `pin-hasher` and never through this bolt's own code.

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
│ Cross-module: auth/supervisor-authorization.ts         │  bolt 004, called as it is
│                audit/audit-service.ts                   │  bolt 004, called as it is
└────────────────────────────────────────────────────────┘
```

New and changed files, inside `src/api/src/weighing-session/`:

- `weighing-session.ts` — **extended**. Adds `OverrideAuthorisation`, `OverrideRefusalReason`,
  `OverrideOutcome`, the component's `override` field, the operation `applyOverride` and the typed
  refusals.
- `weighing-session-gate.ts` — **extended**. Adds `evaluateOverrideVerdict` and
  `OverrideVerdict`, beside bolt 022's `evaluateConfirmationVerdict`. It holds no state.
- `weighing-session-service.ts` — **extended**. Gains `overrideWeighing` and the
  `supervisorAuthorizer` and `audit` dependencies.
- `weighing-session-routes.ts` — **extended**. Gains one route.
- `prisma-weighing-session-repository.ts` — **extended**. Reads and writes the override, and refuses
  a stored override it cannot read.
- `testing/in-memory-weighing-session-repository.ts` — **extended**. Copies the override, so a test
  cannot change what the repository holds by holding on to an object it was given.
- `src/api/src/app.ts`, `src/api/src/main.ts` — **extended** to wire the new dependencies.

**No Prisma schema change.** The `WeighingSession` model's `components` JSON column already holds
the component documents; the override goes inside it. No migration is needed and no second model is
added.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession`, like every other route of the module.

- **POST /weighing-session/sessions/:sessionId/components/:chemicalId/override** — *Request*:
  `{ "badgeId": "B-2001", "pin": "7391", "reason": "Customer approved the short weight",
  "netMg": 92000 }`. *Response* 200:
  `{ "accepted": true, "result": "OVERRIDDEN", "override": { "supervisorId": "sup-1",
  "supervisorName": "S. Rahman", "reason": "...", "authorizedAt": "2026-12-04T09:30:00.000Z",
  "netMg": 92000 }, "classification": "UNDER" }`.
  *Behaviour*: the override attempt. The **submitted** reading is the one judged and the one
  authorised. The badge and PIN are checked through the supervisor authoriser; a valid supervisor
  and a non-empty reason confirm the weighing with the result `OVERRIDDEN`.
  *Refusals*:
  - 400 (`INVALID_SESSION_REQUEST`) — the body names no badge, no PIN or no reason; the reason is
    empty or only whitespace; the reading is not a whole number of milligrams of zero or more
    (`INVALID_WEIGHT`).
  - 403 (`SUPERVISOR_AUTHORIZATION_REFUSED`) — the badge and PIN do not belong to an active
    supervisor. **This includes an operator's PIN.** The refusal is deliberately the same for every
    bad badge and PIN, so the answer tells the operator nothing about which part was wrong.
  - 404 (`SESSION_NOT_FOUND`) — no such session, or one belonging to another operator.
  - 409 (`COMPONENT_NOT_ACTIVE`) — the component is not the one being weighed; and
    `OVERRIDE_NOT_PENDING` — the component is already `WEIGHED` or `OVERRIDDEN`.
  - 422 (`OVERRIDE_NOT_ALLOWED`) — the reading is within the tolerance, so it does not need an
    override; and the gate's own reasons when a session-side or scale-side condition is missing.

The response body of the override route is **not** the session body: an override is a decision
about one weight, and the browser needs the decision, not the whole session again. The component's
new state and its authorisation are readable through the ordinary session route.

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
  "state": "OVERRIDDEN",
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
  },
  "override": {
    "supervisorId": "sup-1",
    "supervisorName": "S. Rahman",
    "reason": "Customer approved the short weight",
    "authorizedAt": "2026-12-04T09:30:00.000Z",
    "netMg": 92000
  }
}
```

## Key Design Decisions

1. **The override gate reuses bolt 022's gate.**
   - `evaluateOverrideVerdict` takes the **same** `GateSessionFacts` bolt 022's gate takes, evaluates
     it with `evaluateConfirmationVerdict`, and then removes **exactly one** reason:
     `WEIGHT_OUT_OF_TOLERANCE`.
   - The removed reason is the reason the override exists for. Every other reason — the identity, the
     lot, the container, the stability, the availability, the calibration, the wrong scale — stands.
   - The gate is a **pure function** in the same file, exactly as bolt 022's is. It writes nothing;
     the audit event belongs to the attempt that succeeded.

2. **The scale-side conditions are not overridable.**
   - The scale unit's reasons are carried into the override verdict unchanged.
   - A supervisor judges the **weight**, not the instrument. A scale that is not answering, a
     reading that has not settled, or a scale that is out of calibration block the override exactly
     as they block the ordinary confirmation.

3. **A reading within the tolerance cannot be overridden.**
   - The gate refuses with `OVERRIDE_NOT_ALLOWED` (422).
   - An override on the record says "this weighing was out of tolerance and a supervisor said so".
     On a weighing that was within tolerance that statement would be false, and it would put a
     second, contradictory authorisation on a component that was already fine.

4. **The override lives on the component, per attempt.**
   - `SessionComponent` gains `override`, an `OverrideAuthorisation` or null.
   - `selectComponent` resets it beside the preconditions and the live measurement, exactly as
     ADR-3's reasoning requires. The authorisation is about one weight of one chemical.
   - The component's state becomes `OVERRIDDEN`, which already forbids a second selection of it
     (bolt 020's invariant 4). No new state is added to `COMPONENT_STATES`.

5. **The supervisor authoriser is called, not re-implemented.**
   - `SupervisorAuthorizer.authorizeSupervisor(badgeId, pin)` is the only way a PIN is checked.
   - The authoriser requires the role `SUPERVISOR` and an active account, so **an operator's PIN is
     refused** by the same code path that refuses a wrong PIN.
   - The authoriser's refusal is passed on unchanged: `SUPERVISOR_AUTHORIZATION_REFUSED`, 403. The
     reason stays in the authoriser's log.
   - The authoriser keeps nothing: the next privileged action has to call it again with the PIN.

6. **The PIN is never hashed, compared or logged by this bolt.**
   - The `pin-hasher` is the only thing that touches a PIN, and it belongs to the auth module.
   - The audit event's detail never carries the PIN, the badge's hash or a token. The audit
     service refuses a detail whose keys look like credentials; this bolt never puts one there.

7. **The audit event is written before the answer is sent (NFR-06).**
   - The `OVERRIDE` event is written through the audit service with the **supervisor** as the
     actor, the session id, and a detail carrying the chemical id, the reading, the reason and the
     time.
   - The `OVERRIDE` type **already exists** in bolt 004's vocabulary. No new audit type is added by
     this bolt.
   - A failed write of the event fails the whole override (the audit service raises 503). An
     override that happened but was not recorded is the worst outcome there is.

8. **A refused override leaves no audit event.**
   - This answers the question bolt 022's report left open for a human. The audit vocabulary has no
     type for "an attempt that was refused", and adding one changes a shared decision.
   - The answer for the override is **no**: a refusal changes nothing, and an event of type
     `OVERRIDE` that describes an override that did not happen would be a lie. The refusal is in
     the response; the supervisor authoriser's own log records the refused attempt with its reason
     and without the PIN.
   - The question of a `OVERRIDE_REFUSED` type is left open for the product, and is recorded in the
     domain model and the test report.

9. **The weighing record is not written by this bolt.**
   - Bolt 023 owns the immutable weighing record and is not merged. This bolt records the override
     on the **session**: the component's state becomes `OVERRIDDEN` and the authorisation is stored
     on the component.
   - The outcome the route returns carries the result `OVERRIDDEN` and the authorisation, so a
     client that needs the record today has everything the record will carry.
   - When bolt 023 lands it reads the component's `OVERRIDDEN` state and its `override` and writes
     them into the record. No change to bolt 023's plan is needed.

10. **The override is written to the session only after the authorisation succeeded.**
    - The order is: judge the gate → authorise the supervisor → apply the override to the
      component → save the session → write the audit event → answer.
    - The gate is judged **before** the PIN is checked, so the caller learns whether the weighing
      even needs an override before they are asked for a PIN. This is the same order the ordinary
      confirmation uses.

11. **The classification is reported, and it is the real one.**
    - The override's outcome carries the classification of the authorised reading (`UNDER` or
      `OVER`), so the record and the screen can show that the material was short rather than long.
    - The story's edge case — "override of an UNDER weight: allowed, shown as such" — is met by the
      gate removing only `WEIGHT_OUT_OF_TOLERANCE` and by the classification staying `UNDER`.

12. **The reason is checked at the boundary and in the domain.**
    - The route refuses a body that names no reason with 400, so the service is never asked about a
      reason that was never named.
    - The aggregate refuses a blank reason — a reason of whitespace is no reason — with
      `OVERRIDE_REASON_MISSING`. The domain check is the one that counts; the boundary check is the
      one that gives the operator a fast answer.

13. **The app wires the supervisor authoriser in.**
    - `createApp` gains a `supervisorAuthorizer` dependency. When it is given, the weighing-session
      router is mounted with it, and the override route is available.
    - `main.ts` builds the authoriser from the operator repository, the pin hasher and the clock —
      the same three the auth service already uses — and hands it to the app.
    - The authoriser is **optional** in the service, so a session wired without one still works: the
      override is then refused with `SUPERVISOR_AUTHORIZATION_UNAVAILABLE` (503) rather than
      pretending to accept it. The API always hands one in.

## Data Persistence

- **Table** `WeighingSession` (MongoDB through Prisma): **unchanged in shape**. The new state goes
  inside the `components` JSON column, because an override is part of the component document.
  - `components` — the recipe snapshot, and now each component document also carries `override`:
    `supervisorId`, `supervisorName`, `reason`, `authorizedAt` (an ISO timestamp) and `netMg` (a
    whole number of milligrams).
  - *Relationships*: none, as before.
- **Validation on read.** The repository refuses a stored component whose override is malformed —
  a supervisor id that is not text, a reason that is not text, a timestamp that is not an ISO string,
  a reading that is not a whole number of milligrams. A malformed record is refused rather than
  trusted, exactly as an unknown component state is refused.
- **Quantities**: `netMg` is a whole number of milligrams (ADR-1).
- **Migration**: none. `prisma db push` is not needed because no column changed.

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, as in bolt 020. A request without a valid token is refused with 401 before any rule runs. |
| Authorization | The session belongs to the operator who opened it. Another operator's session is refused with 404, so its existence is not disclosed to a stranger. The **override itself** is authorised by a fresh supervisor badge and PIN, through bolt 004's authoriser. |
| Privilege escalation | An operator's PIN cannot authorise an override: the authoriser requires the role `SUPERVISOR`. The signed-in operator's own role is irrelevant to the override — a supervisor signed in at the station still needs a **fresh** PIN for the action. |
| Credential handling | The PIN is passed to the authoriser and to nothing else. It is never hashed, compared, stored or logged by this bolt. The audit event's detail carries no credential. |
| Information disclosure | Every bad badge and PIN gets the **same** 403 with the same message. The reason stays in the log. |
| Data at rest | Nothing secret is stored. The override is a fact about a weighing: who authorised it, why, when and which weight. |
| Input safety | Every field is read and checked at the route boundary. A reason that is empty or blank is refused; a reading that is not a whole number of milligrams of zero or more is refused. |
| Audit trail | An accepted override writes one `OVERRIDE` event, with the supervisor as the actor, before the answer is sent. A refused override writes none. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | The authorised reading, the target and the tolerance are whole milligrams throughout. The classifier is the shared kernel's, which works on branded quantities. |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the aggregate, at the gate and at the service, and an API test at the route. The operator-PIN refusal and the empty-reason refusal are tested at both the unit level and over HTTP. |
| NFR-05 Immutability | Not this bolt's concern: the weighing record is bolt 023's. The override authorisation on the component is never edited; a second override of the same component is refused. |
| NFR-06 Durability | The session is saved and the audit event is written **before** the answer is sent. A failed audit write fails the override. |
| NFR-11 Configurability | The scale threshold and the scale profiles come from the configuration service, never from code. |
| NFR-12 Integration | The supervisor is reached through the auth module's authoriser and the audit event through the audit module's service. The OrgaTEX adapter is not touched by this bolt at all. |
| NFR-13 Audit trail | The `OVERRIDE` event is written through the audit service, which refuses a detail that looks like it carries a credential. |
| Performance | The override gate is a pure function over a handful of conditions. The service makes one session read, one configuration read, one scale-status read, one PIN check and one audit write per attempt. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| The body names no badge, no PIN or no reason | `INVALID_SESSION_REQUEST` | 400 | A blank or non-text value at the route boundary. |
| The reason is empty or only whitespace | `OVERRIDE_REASON_MISSING` | 400 | The boundary check and the domain check. |
| The reading is not a whole number of milligrams of zero or more | `INVALID_WEIGHT` | 400 | A malformed answer is refused rather than trusted. |
| The badge and PIN are not an active supervisor's | `SUPERVISOR_AUTHORIZATION_REFUSED` | 403 | Bolt 004's own refusal, passed on unchanged. **An operator's PIN lands here.** |
| The supervisor authoriser is not wired | `SUPERVISOR_AUTHORIZATION_UNAVAILABLE` | 503 | A session wired without an authoriser. The API always wires one. |
| No such session, or one belonging to another operator | `SESSION_NOT_FOUND` | 404 | Bolt 020's rule, unchanged. |
| The component is not in the session's recipe | `COMPONENT_NOT_FOUND` | 404 | A chemical id the recipe does not carry. |
| The session belongs to another operator | `SESSION_OWNED_BY_ANOTHER_OPERATOR` | 409 | At the start; the owner is named so the operator can find them. |
| The component is not the active one | `COMPONENT_NOT_ACTIVE` | 409 | An override belongs to the component being weighed. |
| The component is already weighed or overridden | `OVERRIDE_NOT_PENDING` | 409 | A finished component cannot be overridden a second time. |
| The reading does not need an override | `OVERRIDE_NOT_ALLOWED` | 422 | The reading is within the tolerance. The ordinary confirmation is the right path. |
| A session-side or scale-side condition is missing | `OVERRIDE_REFUSED` | 422 | The gate's reasons, with the reasons in the details. |
| The audit event could not be written | `AUDIT_WRITE_FAILED` | 503 | The audit service's own refusal. The override fails with it. |

**The refusal codes.** A refused override has more than one flavour, so more than one code. The
caller can tell them apart, which is what the operator needs: "your PIN is not a supervisor's" is a
different problem from "this weighing does not need an override" and from "the dyestuff has not
been verified". The gate's reasons are always in the details, so the reason is never lost.

## Test Design (drives Stage 4 and Stage 5)

Test-first, in groups:

- **The aggregate, unit**: an override with a supervisor, a reason, a reading and a time puts the
  component in the state `OVERRIDDEN` and stores the authorisation; a blank reason is refused; an
  override of a component that is not active is refused; an override of a component that is already
  `WEIGHED` or `OVERRIDDEN` is refused; the override is reset when the operator switches away; a
  component without an override carries `override: null`.
- **The gate, unit**: an out-of-tolerance reading is overridable (`WEIGHT_OUT_OF_TOLERANCE` is
  removed); every other reason survives (the identity, the lot, the container, the stability, the
  availability, the calibration, the wrong scale); a reading within the tolerance is refused with
  `OVERRIDE_NOT_ALLOWED`; an `UNDER` reading is overridable exactly as an `OVER` reading is; the
  verdict reports the classification of the submitted reading; the gate writes nothing.
- **The service, unit**: an operator's PIN is refused and nothing changes; a blank reason is refused
  and nothing changes; a valid supervisor PIN and a reason accept the override, the component
  becomes `OVERRIDDEN` and the authorisation is saved; the `OVERRIDE` audit event is written with
  the supervisor as the actor; a failed audit write fails the override; no audit event is written
  for a refused attempt; the reading within the tolerance is refused; the session-side and
  scale-side reasons block the override.
- **The routes, API**: 401 without a token; 200 for a successful override with the result
  `OVERRIDDEN`; 400 for a body that names no reason and for a blank reason; 403 for an operator's
  PIN; 404 for an unknown session; 409 for another operator's session and for a component that is not
  active; 422 for a reading that does not need an override and for a missing precondition; and the
  assertion that the module's route table contains no path that changes a component's scale.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `SupervisorAuthorizer` | The badge and PIN check of the override | Bolt 004's service, called as it is. **Wired into the app by this bolt.** |
| `AuditService` | The `OVERRIDE` event | Bolt 004's service, called as it is. |
| `PinHasher` | The PIN hashing | Bolt 004's, used **inside** the authoriser. This bolt never touches a PIN. |
| `ConfigurationService` | The scale threshold and the scale profiles | Bolt 005's service. `getRuleConfiguration` gives the `ScaleSelectionRule`. |
| `ScaleService` | The scale-side facts of the gate | Bolt 015's service, exactly as bolt 022 uses it. |
| `@weighingms/shared` | The classifier, the target, the scale selection | Unit 001's kernel, used as it is. |
| `SessionRepository` | The session and its components | Bolt 020's port, extended to carry the override. |

## Open Points for Review

1. **A refused override leaves no audit event.** This is the answer to the question bolt 022's
   report left open. The vocabulary has no type for a refusal, and an `OVERRIDE` event that
   describes an override that did not happen would be a lie. The refusal is in the response, and
   the supervisor authoriser's own log records the refused attempt with its reason and without the
   PIN. If the product wants every refused attempt in the audit trail, the vocabulary has to grow
   first — that is a shared decision and this bolt does not take it on its own.
2. **The override is recorded on the session, not on a weighing record.** Bolt 023 owns the record
   and is not merged. The component's `OVERRIDDEN` state and its `override` are what the record will
   be built from. Nothing in this bolt has to change when bolt 023 lands.
3. **The scale-side conditions are not overridable.** A supervisor judges the weight, not the
   instrument. The alternative — letting a supervisor override a broken or uncalibrated scale — was
   rejected because the confirm gate exists so that the station does not record a number it cannot
   trust.
4. **A reading within the tolerance cannot be overridden.** The ordinary confirmation is the right
   path there, and an override on such a record would say something false.
5. **No ADR is proposed.** The decisions here follow the patterns bolts 004, 020 and 022
   established. ADR-1 (the quantity brand) and ADR-3 (the preconditions belong to the attempt)
   constrain the model and are honoured: the authorised reading is whole milligrams and the
   authorisation is stored inside the component document and reset by `selectComponent`.
