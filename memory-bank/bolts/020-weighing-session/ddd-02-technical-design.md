---
stage: design
bolt: 020-weighing-session
created: 2026-12-04T09:30:00Z
---

## Technical Design: weighing-session (bolt 020: start a session and select a chemical)

This design turns the static model into a concrete module. It stays at the level of contracts and
structure; no code is written in this stage.

## Architecture Pattern

**Hexagonal module with the aggregate at the centre, inside `src/api`.** The station is one
Express runtime with the API organised domain-first: the domain holds the rules and knows nothing
about HTTP, Prisma or the outside system; the application layer holds the use cases; the
infrastructure layer holds the repository; the presentation layer holds the routes.

Rationale:
- The session is the unit's **aggregate root**. It owns the rules that must hold together — at
  most one active component, a weighed component never reactivated, the measurement reset on a
  switch — so those rules live in one place and cannot be spread across a service and a route.
- The rest of the API already works this way (`batches`, `scales`, `audit`, `containers`), so the
  bolt adds a module rather than a new style.
- The domain code carries no HTTP knowledge: the aggregate knows nothing about Express, and the
  routes translate between HTTP and the domain. That is the project's own rule, and it is what
  makes the rules testable without a server.

### Layer Structure

```text
┌──────────────────────────────────────────────┐
│ Presentation: weighing-session-routes.ts     │  HTTP in, HTTP out
├──────────────────────────────────────────────┤
│ Application: weighing-session-service.ts     │  the two use cases
├──────────────────────────────────────────────┤
│ Domain: weighing-session.ts                  │  the aggregate and its rules
│         session-repository.ts                │  the persistence contract
├──────────────────────────────────────────────┤
│ Infrastructure: prisma-session-repository.ts │  MongoDB through Prisma
│                 testing/in-memory-…         │  the in-memory stand-in
└──────────────────────────────────────────────┘
```

Module layout, inside `src/api/src/weighing-session/`:

- `weighing-session.ts` — the aggregate: `WeighingSession`, `SessionComponent`, the states, the
  operations (`startSession`, `selectComponent`, `suggestedComponent`) and the typed refusals.
- `session-repository.ts` — the persistence contract.
- `weighing-session-service.ts` — the use cases: they read the recipe, ask the outside system for
  the status, and call the aggregate.
- `weighing-session-routes.ts` — the routes, behind the session guard.
- `prisma-session-repository.ts` — the MongoDB implementation.
- `testing/in-memory-session-repository.ts` — the in-memory implementation for the tests.

## Public API (HTTP)

Mounted under `/weighing-session`, behind `requireSession` — the same guard every other signed-in
route uses, so a request without a token is refused with 401 before any rule runs.

- **POST /weighing-session/sessions** — *Request*: `{ "batchId": "B-24187" }`. *Response* 200:
  the session, its components and the suggested component. *Behaviour*: opens the session for the
  signed-in operator and the named batch. The batch's status is requested as `WEIGHING` in the
  outside system. An open session for the batch is **returned as it is** — the same body, not a
  second session. Refusals: 400 (no batch id), 404 (no such batch), 409 (batch not eligible, or
  the batch's session belongs to another operator), 502/503 (the outside system refused or could
  not be reached).
- **GET /weighing-session/sessions/:sessionId** — *Response* 200: the session, its components and
  the suggested component. *Behaviour*: reads the session for the signed-in operator.
  Refusals: 404 (no such session, or it belongs to another operator).
- **POST /weighing-session/sessions/:sessionId/components/:chemicalId/select** — *Response* 200:
  the session, its components and the suggested component. *Behaviour*: makes the named component
  the active one, resetting the live measurement for it. Selecting a component that is already
  weighed **changes nothing** and answers 200 with the unchanged session. Refusals: 404 (no such
  session or component), 409 (the session belongs to another operator).

The response body is the same shape for all three routes, because the browser needs the same
three things each time: the components with their states, the active one, and the suggestion.

```text
{
  "session": {
    "sessionId": "…",
    "batchId": "B-24187",
    "operatorId": "op-1",
    "operatorName": "R. Karim",
    "startedAt": "2026-12-04T09:00:00.000Z",
    "status": "ACTIVE",
    "components": [
      { "chemicalId": "DYE-1180", "name": "Blue RSPL", "kind": "DYE",
        "sequence": 1, "targetMg": 1240000, "toleranceMg": 6000,
        "proposedLot": "2026-0387", "state": "ACTIVE" }
    ],
    "activeChemicalId": "DYE-1180",
    "suggestedChemicalId": "DYE-1181",
    "measurement": null
  }
}
```

## Key Design Decisions

1. **The aggregate is a plain object, not a class with private fields.**
   - It travels as JSON between the route, the service and the repository without a conversion,
     and it can be built in a test without a factory that has to be trusted.
   - The invariants are enforced by the **operations** (`startSession`, `selectComponent`), which
     are the only ways to build or change a session. A caller that hand-builds a session object
     has left the domain, which the coding standard already forbids.
   - *Trade-off:* the type does not prevent an invalid object being constructed. The operations
     are the boundary, and the tests assert the invariants through them.

2. **The session's states are a closed set of string unions.**
   - `ComponentState` is `PENDING | ACTIVE | WEIGHED | OVERRIDDEN` and `SessionStatus` is
     `ACTIVE | COMPLETED`. A state the station does not know is refused at the repository edge,
     because a stored session with an unknown state would break every rule that reads it.
   - `WEIGHED` and `OVERRIDDEN` are in the set but not reachable by this bolt: bolts 023 and 024
     make them reachable. The model is complete now so the aggregate's shape does not change
     under the later bolts.

3. **The measurement state lives on the session, not on the component.**
   - It is cleared whenever the active component changes. Keeping it beside the component would
     mean finding "the measurement of the active component" on every read, and would leave
     abandoned measurements lying around on components that are no longer active.
   - *Reading:* the "live measurement state" of the story is the station's state for the active
     component: the last reading the stream handed on, and whether a reading was in progress.
     Bolt 022 owns the reading itself; this bolt owns the fact that switching components clears
     it.

4. **The status request to the outside system goes through the write port, not the write-back
   service.**
   - `OrgatexWritePort.updateBatchStatus(batchId, "WEIGHING")` is the contract the adapter
     already offers (bolt 012). The write-back service's `updateBatchStatus` is a wrapper with
     logging around the same call; using the port directly keeps the domain free of the
     write-back's pending-item machinery, which belongs to the completion bolt.
   - The port is a dependency of the **service**, not of the aggregate: the aggregate never asks
     the outside system anything.

5. **The recipe is snapshotted into the session.**
   - The session's components carry the target and tolerance the recipe gave at the start. The
     outside system owns the recipe (BRD C-01), but the station must not have a weighing change
     under the operator's feet mid-batch, and the weighing record (bolt 023) needs the values
     that were in force.

6. **The repository stores the session as one document with its components.**
   - The components are read and written with the session, never on their own: the aggregate
     boundary is the session, and a component outside its session is not a thing the domain
     knows.
   - The session is **not** a protected model. It is mutable working state, not an immutable
     record; only the confirmed weighing records are (bolt 023). The protected set stays as it
     is.

7. **The session id is ours, not the database's.**
   - `randomUUID()`, like the audit event and the auth session. The id is what the route takes,
     what the weighing record carries, and what the audit events refer to.

## Data Persistence

- **Table** `WeighingSession` (MongoDB through Prisma): *Columns*:
  - `id` — the session id (our own uuid).
  - `batchId` — the batch this session weighs.
  - `operatorId` — the operator who owns it.
  - `operatorName` — the operator's name, so the refusal can show the owner without a second read.
  - `startedAt` — when the session was opened.
  - `status` — `ACTIVE` or `COMPLETED`.
  - `components` — the recipe snapshot: for each component the `chemicalId`, `name`, `kind`,
    `sequence`, `targetMg`, `toleranceMg`, `proposedLot` and `state`.
  - `activeChemicalId` — the active component, or null.
  - `measurement` — the live measurement state, or null. It carries the component it belongs to,
    whether a reading is running and when it was last updated, so the component and the state it
    describes cannot drift apart.
  - *Relationships*: none. The batch is identified by its id, not by a reference; the outside
    system owns it.
- **Index**: `batchId` is unique among the **open** sessions. It cannot be a plain unique index,
  because a completed session and a later open one would collide; the uniqueness is enforced by
  the repository's read-then-write and by the aggregate's own rule. The index on `batchId` is a
  plain one, so the lookup is fast.
- **Quantities**: `targetMg` and `toleranceMg` are whole milligrams, as integers (ADR-1).
- **Migration**: `prisma db push` — there are no migration files for MongoDB (data-stack
  standard).

## Security Design

| Concern | Approach |
|---------|----------|
| Authentication | Every route is behind `requireSession`, the same guard the other signed-in routes use. A request without a valid token is refused with 401 before the service is reached. |
| Authorization | The session belongs to the operator who opened it. Reading or changing another operator's session is refused with 404 (it is not theirs to see) — except at the start, where the refusal names the owner, because the operator has to know who to look for. |
| Data at rest | Nothing secret is stored: no PIN, no token, no hashed credential. The operator id and name are stored so the record is traceable. |
| Input safety | The batch id, the session id and the chemical id are read and checked at the route boundary; a blank or non-text id is refused with 400 before the service is called. The stored quantities are whole milligrams. |
| Audit trail | Nothing this bolt does is privileged or exceptional, so no audit event is written. The `ABANDON` event of the quit story belongs to bolt 023. |

## NFR Implementation

| Requirement | Design Approach |
|-------------|-----------------|
| NFR-03 Integer milligrams | The target and tolerance are whole milligrams throughout; the domain never does float arithmetic. |
| NFR-04 Correctness | Every acceptance criterion has a unit test at the aggregate and an API test at the route; the boundary cases (weighed component, second start, another operator) are pinned down. |
| NFR-05 Immutability | The confirmed weighing records are bolt 023's concern. The session is working state and stays outside the protected set. |
| NFR-06 Durability | The session is saved before the response is sent, so a reload finds it (FR-44's foundation). |
| NFR-11 Configurability | The recipe's target and tolerance come from the recipe; the automatic scale and the tolerance defaults belong to the configuration unit and are read in bolt 022. |
| NFR-12 Integration | The outside system is reached only through `OrgatexWritePort` and `OrgatexPort`, so the dummy can be replaced without touching the rules. |
| Performance | The aggregate is a small in-memory object; the repository does one read and one write per operation. The recipe is read once, at the start. |

## Error Handling

All errors are the shared `AppError`, with a code so the caller and the test can tell them apart.

| Error Type | Code | Status | When |
|------------|------|--------|------|
| The request names no batch, session or chemical | `INVALID_SESSION_REQUEST` | 400 | A blank or non-text id at the route boundary. |
| The batch is not known outside | `BATCH_NOT_FOUND` | 404 | The outside system knows no such batch. |
| The batch may not be started | `BATCH_NOT_ELIGIBLE` | 409 | Unit 008's rule, unchanged: the reason is in the details. |
| The batch's open session belongs to another operator | `SESSION_OWNED_BY_ANOTHER_OPERATOR` | 409 | The details carry the owner's id and name. |
| No such session, or one belonging to another operator | `SESSION_NOT_FOUND` | 404 | A session id that is not the caller's. |
| No such component in the session | `COMPONENT_NOT_FOUND` | 404 | A chemical id the recipe does not carry. |
| The component is not one that may be selected | `COMPONENT_NOT_SELECTABLE` | 409 | A component that is `WEIGHED` or `OVERRIDDEN`. |
| The outside system refused or could not be reached | `ORGTEX_UNAVAILABLE` / `ORGTEX_RESPONSE_INVALID` | 503 / 502 | The adapter's own errors, passed on unchanged. |

## Test Design (drives Stage 4 and Stage 5)

Test-first, in groups:

- **The aggregate, unit**: starting a session builds the components from the recipe in recipe
  order; the session belongs to the operator and the batch; the status is `ACTIVE`; the suggested
  component is the first pending one; selecting a component makes it the only `ACTIVE` one and
  puts the previous one back to `PENDING`; selecting the already-active component changes
  nothing; selecting a `WEIGHED` component changes nothing at all (states, active component and
  measurement); switching components resets the measurement; the measurement belongs to the
  active component; a session with everything weighed has no suggestion; selecting an unknown
  component is refused.
- **The service, unit**: an existing open session is returned rather than a second one, and no
  second session is written; another operator's session is refused with the owner in the details;
  the batch's status is requested as `WEIGHING`; the status request happens after the session is
  saved; a failure of the status request leaves the session and reports the failure; an
  ineligible batch is refused before anything is saved; the recipe is read once and snapshotted.
- **The repository, unit**: the in-memory repository finds the open session of a batch, saves a
  session with its components, and finds a session by its id.
- **The route, API**: 401 without a token; 200 with the session for a signed-in operator; the
  existing session returned for a second start; 409 with the owner for another operator's batch;
  400 for a missing batch id; the component selection route answers 200 with the new state, and
  answers 200 with the unchanged state for a weighed component; 404 for an unknown session or
  component.

## External Dependencies

| Service | Purpose | Integration |
|---------|---------|-------------|
| `OrgatexPort` (read) | The batches and the recipe | The adapter of bolt 011. |
| `OrgatexWritePort` (write) | The batch status request | The adapter of bolt 012. `updateBatchStatus(batchId, "WEIGHING")`. |
| `BatchQueueService.assertStartable` | The eligibility rule | Unit 008's service, called as it is. |
| `AuditService` | Audit events | **Not used by this bolt.** Nothing here is privileged or exceptional. |
| `Clock` | `startedAt` | Injected, so the tests drive the time by hand. |

## Open Points for Review

1. **The status request failure does not undo the session.** The session is saved and the operator
   is told the outside system could not be told. The alternative — refusing the start — throws
   away the operator's work and strands the batch in `RELEASED`. The chosen order is in the
   domain model's review notes as well.
2. **The measurement state is a small opaque blob.** The domain model carries a single
   `measurement` — the component it belongs to, whether a reading is running and when it was last
   updated. The *contents* of the reading belong to bolt 022, which owns the reading. This bolt
   only guarantees the reset on a switch.
3. **No ADR is proposed.** The decisions here — a plain-object aggregate, one document per
   session, the status request after the save — are local to this module and follow the patterns
   the other units already established. ADR-1 (the quantity brand) and ADR-2 (the rounding rule)
   constrain the model and are honoured: the target and tolerance are whole milligrams.
