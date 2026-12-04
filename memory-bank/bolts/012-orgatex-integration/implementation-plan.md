---
stage: plan
bolt: 012-orgatex-integration
created: 2026-12-04T06:19:42Z
---

## Implementation Plan: orgatex-integration (bolt 012: the OrgaTEX write-back)

### Objective

The write side of unit 005. Bolt 011 built the OrgaTEX **read** adapter; this bolt builds the
**write** side: post the actual consumption to OrgaTEX exactly once, advance the batch status to
WEIGHING and WEIGHED, and survive an outage without losing or duplicating a posting.

The rule the whole bolt obeys: **the station never waits for the outside system to finish the
operator's work.** A batch that is weighed is weighed. If OrgaTEX is down, the write-back becomes
PENDING and can be retried, but the operator's work is never blocked and never lost.

Workbook Step 26 (write-back) lands here, with unit 009's completion route.

### Stories in Scope

- **002-post-consumption-idempotently** (Must), FR-33: post the consumption with an idempotency
  key derived from the session; a repeated post creates no second record; CONFIRMED is reported
  only after OrgaTEX answers with success.
- **003-update-batch-status** (Must), FR-33: a RELEASED batch becomes WEIGHING when the session
  opens and WEIGHED when the write-back succeeds; a failed status update leaves the local state
  unchanged and is retried; a status that is already WEIGHING after a resume is not an error.
- **004-pending-writeback-and-retry** (Must), FR-34: an unreachable OrgaTEX still leaves the batch
  WEIGHED locally with the write-back PENDING; Retry posts once and shows CONFIRMED; every failure
  is logged with enough detail to diagnose without OrgaTEX access; retrying while still down stays
  PENDING and loses nothing.

### Deliverables

**`src/api/src/orgatex/orgatex-write-port.ts`** (new)

The **write side of the port**, added beside the read side. It is an interface that *extends*
`OrgatexPort` with the two write calls:

- `postConsumption(consumption)` — posts one consumption under an idempotency key.
- `updateBatchStatus(batchId, status)` — advances the batch's state.

**`src/api/src/orgatex/orgatex-write-types.ts`** (new)

The adapter's business types for the write side, in the station's own terms:

- `OrgatexConsumption` — the batch, its components with the actual quantity in milligrams, and the
  idempotency key.
- `OrgatexConsumptionComponent` — one component's code and its actual quantity.
- `OrgatexBatchState` — the two states the station writes: `WEIGHING` and `WEIGHED`.
- `OrgatexConsumptionResult` — what the outside system answered: the consumption id and whether the
  answer was a replay of an earlier post under the same key.

**`src/api/src/orgatex/orgatex-client.ts`** (modified)

The client learns the two write calls. It speaks the dummy's wire format: `POST
/api/batches/:batchId/consumption` with an `Idempotency-Key` header and `PATCH
/api/batches/:batchId/status`. The client translates, and it never decides anything.

**`src/api/src/writeback/`** (new folder inside the API workspace)

The station's side of the boundary, where the business rules live.

- `writeback-types.ts` — `WritebackState` (`PENDING` / `CONFIRMED`), `WritebackResult`,
  `PendingWriteback`.
- `idempotency-key.ts` — the key derivation, a pure function.
- `pending-writeback-repository.ts` — the storage boundary for the pending item.
- `writeback-service.ts` — the business logic: post, retry, status update.
- `writeback-routes.ts` — the routes the UI (unit 011) drives.
- `testing/in-memory-pending-writeback-repository.ts` — the test double.

**`src/api/src/app.ts`, `main.ts`** (modified): the write-back routes are mounted when the
write-back service is given, and `main.ts` builds the service and hands it to the app.

No new packages.

### The Port Is Widened, Additively — This Is a Finding

**`OrgatexPort` is not changed.** Not one byte of `src/api/src/orgatex/orgatex-port.ts` is touched.

Bolt 011 wrote `OrgatexPort` with three read methods and promised them to unit 008's bolt 017,
which fakes the port in `batch-queue-service.test.ts` and `batch-queue-routes.test.ts`. Adding the
write methods to that interface would break both of those fakes and would edit another bolt's test
files. So the write side is a **separate file that extends the read side**:

```ts
export interface OrgatexWritePort extends OrgatexPort {
  postConsumption(consumption: OrgatexConsumption): Promise<OrgatexConsumptionResult>;
  updateBatchStatus(batchId: string, status: OrgatexBatchState): Promise<void>;
}
```

This is the "widen additively, never in place" rule applied to an interface rather than to a
method. `OrgatexPort` keeps exactly the three read methods it always had; bolt 011's 24 adapter
tests and bolt 017's queue tests pass untouched. The client satisfies both interfaces, so the
station has one adapter, one HTTP client and one place that knows OrgaTEX exists.

**What is not changing:** `getAllBatches()`, `getReleasedBatches()` and `getRecipe()` keep their
signatures, their behaviour and their error types.

**What is added:** a new file, a new interface beside the old one, and two methods on the client.

### The Idempotency Key

The key is derived from the **session**, so two different weighings of the same batch never
collide, and the same completion posted twice always produces the same key.

```
key = SHA-256( "weighingms-consumption-v1" | sessionId | batchId )
```

The version tag is part of the hashed text, so the derivation can change later without silently
re-using old keys. The key is hex text, which is what the `Idempotency-Key` header carries.

The key is **not** stored anywhere that an operator can see it, and the session id itself never
leaves the API: only the digest is sent to OrgaTEX.

The same key is used for the first post and for every retry, which is what makes a retry after a
lost answer safe: OrgaTEX sees a key it has already stored and replays the record instead of
creating a second one.

### The Pending Store

One pending item per batch — **no full offline queue** (D-8, D-11).

The store is behind an interface, `PendingWritebackRepository`, so the storage can change without
touching the business logic. This bolt ships the in-memory implementation; the durable one is
Prisma's, and it is bolted on in the same way the container and configuration repositories are.

The pending item holds everything a retry needs: the batch id, the session id, the components with
their actual milligrams, the idempotency key, the reason the first attempt failed and when it
failed. A retry therefore repeats the *same* posting, not a new one.

### The State Machine

`postConsumption` is the only place the state is decided:

1. Build the idempotency key from the session and the batch.
2. Try to post the consumption to OrgaTEX.
3. **Success** → the result is `CONFIRMED`, with the time the outside system confirmed it. Nothing
   is stored as pending.
4. **Failure** → the result is `PENDING`, the item is stored with the reason, and the failure is
   logged. The failure is *not* raised to the caller: the operator's batch is already weighed.

`retryPending` is the same path again, with the key and the components taken from the stored item
rather than rebuilt:

1. **Success** → `CONFIRMED`, and the pending item is removed.
2. **Failure** → still `PENDING`, the reason is updated, nothing is lost.

`updateBatchStatus` is deliberately narrow. It reports the outside system's state and refuses the
transitions the outside system does not allow:

- `WEIGHING` on a batch that is already `WEIGHING` **is not an error** (the resume edge case).
- A refused transition raises a typed error, so the caller knows the local state must not change.

### Acceptance Criteria

- [ ] A completed B-24187 posts one consumption record with five components to the dummy
- [ ] The same completion posted twice creates no second record in the dummy
- [ ] CONFIRMED is reported only after OrgaTEX answers with success
- [ ] A RELEASED batch becomes WEIGHING when the session opens
- [ ] A completed batch becomes WEIGHED when the write-back succeeds
- [ ] A failed status update leaves the local state unchanged and is retried
- [ ] A status that is already WEIGHING after a resume is not an error
- [ ] An unreachable OrgaTEX leaves the batch WEIGHED locally with the write-back PENDING
- [ ] Retry after OrgaTEX returns posts once and shows CONFIRMED
- [ ] A retry that fails again stays PENDING and loses nothing
- [ ] Every failure is logged with enough detail to diagnose without OrgaTEX access
- [ ] Unit tests for the idempotency key and the state machine; adapter tests with fault injection
- [ ] Type check, lint and format clean

### Technical Approach

- **Test-first.** The idempotency key and the pending/retry state machine are business logic and
  get unit tests written before the code. The adapter's write calls get adapter tests against the
  fake server, with fault injection for the failure paths.
- **The adapter never decides.** It translates and it reports; it does not know what PENDING means
  and it does not know when a retry is allowed.
- **The station never blocks on the outside system.** A failed post returns `PENDING`, not an
  exception. The one thing that is raised is a status transition the outside system refuses.
- **No floating point.** Every quantity that crosses the boundary is whole milligrams. The client
  writes them out as decimal text with a unit, because that is the wire format; the caller only
  ever sees milligrams.
- **The business types stay wire-free.** `OrgatexConsumption` carries milligrams and no unit.

### Commands That Need Your Approval

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **A live run against the dummy OrgaTEX**: asked at the time; no database or Docker is needed.

### Risks and Open Points

- The write wire format is the dummy's **proposed** contract (UQ-9), not the real OrgaTEX. When
  the real format is known, only `orgatex-client.ts` changes.
- The pending store is in memory in this bolt. A station that restarts during an outage would lose
  the pending item. The interface is in place for the Prisma store, which the next bolt adds; this
  is a real gap and is recorded here rather than hidden.
- The write-back service does not decide *when* a batch completes (unit 009) and does not own the
  batch's own state (unit 009). It only writes to OrgaTEX and keeps the pending item.

### Out of Scope

Starting and completing a weighing session (unit 009), the queue's eligibility rule (unit 008),
the summary screen and the ticket (unit 011), the durable Prisma store for the pending item, and
backoff or automatic retry scheduling — the operator presses Retry.
