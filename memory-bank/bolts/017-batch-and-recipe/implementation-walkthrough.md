---
stage: implement
bolt: 017-batch-and-recipe
created: 2026-12-03T20:50:00Z
---

## Implementation Walkthrough: batch-and-recipe (bolt 017: the batch queue and eligibility)

### Summary

Bolt 017 delivers the station's production-order view: which batches exist, which of them the operator may
start, and why the rest cannot. It is unit 008's first bolt and the **first consumer of the OrgaTEX adapter**
built in bolt 011.

Three new modules in `src/api/src/batches/`, plus three small changes to bolt 011's adapter and two to the
API's wiring:

| File | What it holds |
|---|---|
| `batch-eligibility.ts` | The eligibility rule, as a pure function over a batch status. |
| `batch-queue-service.ts` | The service the route calls: the listing, and the start check that raises the 409. |
| `batch-queue-routes.ts` | `GET /batches` for any signed-in operator. |
| `orgatex/orgatex-types.ts` (modified) | `OrgatexBatchSummary` gains `status`; a new `OrgatexBatchStatus` type names the outside system's states. |
| `orgatex/orgatex-port.ts` (modified) | `getAllBatches()` is added alongside `getReleasedBatches()`. |
| `orgatex/orgatex-client.ts` (modified) | The translation carries the status through, and `getAllBatches()` returns every batch. |
| `app.ts`, `main.ts` (modified) | The service is created from the adapter and its route is mounted under `/batches`, behind the session guard. |

No new dependency. No database. No batch data anywhere in the station — every field comes from the adapter
through the outside system's wire format.

### The Gap in the Adapter, and How It Was Closed

This is the bolt's central finding, and it was found before any code was written.

Bolt 011's adapter offers `getReleasedBatches()`, which **filters to `RELEASED` and drops the status**. But
D-6 and FR-01 require the queue to list **every** batch, and FR-02 requires a `QUEUED` batch to show
"Not released". From `getReleasedBatches()` alone the operator would never see a queued batch at all, and so
never see the reason. The queue could not be built on the port as it stood.

The port was therefore widened, before the queue was written:

- `OrgatexBatchSummary` gains `status: OrgatexBatchStatus`, so the station knows each batch's state.
- `getAllBatches()` is added, returning every batch with its status.
- `getReleasedBatches()` is **kept unchanged**, because bolt 011 promised it and bolt 012 will use it for the
  write side. Its nineteen tests still pass untouched.

The change is purely additive. Nothing about `getReleasedBatches()`'s behaviour changed, so bolt 012's
future use of it is unaffected.

**The eligibility rule stays in unit 008, not in the adapter.** The adapter reports what the outside system
says; deciding what the station may work on is the station's business. That is why `getAllBatches()` sits
alongside `getReleasedBatches()` rather than replacing it.

### The Status Vocabulary Is Not Closed

The status type is written as an open union:

```ts
export type OrgatexBatchStatus =
  | "QUEUED"
  | "RELEASED"
  | "WEIGHING"
  | "WEIGHED"
  | (string & {});
```

The outside system may add states, and the station must not crash when it does. The `default` branch of the
eligibility rule treats any state the station does not know as **not selectable**, with the reason "Not
available for weighing". So a new outside state shows up as a disabled row rather than as a crash or, worse,
as a row the operator may start.

This is why the type is an open union rather than a plain string literal union. A closed union would push
the "unknown state" case into a TypeScript error at the adapter, which is the wrong place: the outside
system's vocabulary is the outside system's business.

### The Eligibility Rule

`batch-eligibility.ts` is a pure function. No I/O, no dependencies, so it can be tested exhaustively and
used by both the listing and the start check:

| Status | Selectable | Reason shown |
|---|---|---|
| `RELEASED` | yes | — |
| `WEIGHING` | yes (resume) | — |
| `QUEUED` | no | "Not released" |
| `WEIGHED` | no | "Already weighed" |
| `CANCELLED` | no | "Cancelled" |
| anything else | no | "Not available for weighing" |

`WEIGHING` is selectable because a half-finished batch has to be resumable. `WEIGHED` is **not** selectable
here: the story's own technical note says "WEIGHED opens read-only review (unit 009)", and that review does
not exist yet — so in this bolt it is a disabled row with the reason "Already weighed".

**The reason lives in the station, not in the adapter.** The adapter reports the status; the station decides
what the text is. That keeps the adapter's vocabulary free of presentation, and it is what the story means
by "shows a reason such as 'Not released'" — the reason is a function of the status, so there is no reason
table to store.

### The Service, and the Start Check

`batch-queue-service.ts` holds the two things the route needs:

```ts
export interface BatchQueueService {
  listBatches(): Promise<BatchQueue>;
  assertStartable(batchId: string): Promise<void>;
}
```

`listBatches()` reads every batch through the adapter and joins each one with its eligibility. The
selectable batch carries no `reason` key at all, rather than a `reason: undefined`, so the JSON answer is
clean.

`assertStartable(batchId)` is the start check the story asks for. It finds the batch, applies the same rule,
and throws when the batch may not be started:

| Situation | Error | Status |
|---|---|---|
| The batch is not eligible | `BATCH_NOT_ELIGIBLE` | 409 |
| The outside system does not know the batch | `BATCH_NOT_FOUND` | 404 |

The reason is carried in `details.reason`, so the caller gets both the code and the text the operator should
see.

**The start check is a service method, not a route.** Starting a weighing session is unit 009's bolt 022,
and it needs the device integration, which does not exist yet. So this bolt builds and tests the *rule*,
where it belongs — unit 008 owns eligibility — and bolt 022's route will call it. The 409 the story asks for
is raised by the service, and the API's standard error handler renders it in the standard error shape.

### No Stale List

FR-01 says "with the API unavailable the list is empty with an error, not a stale default". The queue holds
nothing: it reads through the adapter on every request, so there is no cache to go stale. Two cases are
kept apart:

| Case | Answer |
|---|---|
| The outside system answers, and there are no batches | `200` with `{"batches": []}` |
| The outside system cannot be reached | `503` with `ORGTEX_UNAVAILABLE` |

The first is the story's edge case ("Empty queue → empty list, not an error"). The second is FR-01's second
criterion. The empty list and the error are different things, and the UI needs to be able to tell them
apart: an empty list means "no work", an error means "I do not know what the work is".

The adapter's `ORGTEX_UNAVAILABLE` is passed on unchanged rather than re-stated. The adapter already knows
whether the failure was a connection failure or an unusable answer, and the queue has no better information
to add.

### The Route

`batch-queue-routes.ts` mounts one endpoint:

```
GET /batches  →  200 { batches: [ ... ] }
```

It sits behind `requireSession(auth)`, like `/containers`, because the queue is the operator's work list and
a production order is not public information. `app.ts` mounts it only when both `auth` and `batches` are
given, so an app built without the queue service simply has no `/batches` route and answers 404 — the same
optional-dependency shape the other routers use.

The answer carries every field FR-01 lists, plus what the station decided:

```json
{
  "batchId": "B-24187",
  "orderNumber": "SO-9931",
  "machine": "JET-04",
  "fabricDescription": "100% CTN knit",
  "shade": "Teal 4C",
  "componentCount": 5,
  "status": "RELEASED",
  "selectable": true
}
```

### Wiring

`main.ts` now creates the adapter for real — this is its first consumer — and builds the queue service from
it:

```ts
const orgatex = createOrgatexClient({ baseUrl: config.orgatexBaseUrl });
const batches = createBatchQueueService({ orgatex });
const app = createApp({ logger, ..., auth, batches });
```

The queue service depends on the `OrgatexPort` interface, not on the HTTP client, so the tests use a fake
adapter and never touch the network.

### The Live Check Script

`tests/live/batch-queue.live.ts` runs the queue against a live Dummy OrgaTEX. It is a script rather than a
test, because it needs a live process on port 4100, and it is deliberately not part of `pnpm test` — the unit
suite covers the queue against a fake adapter, and this script is the check against the real wire format. It
lives under `tests/` because the repository's lint rule forbids `console` in production code.

### What Was Not Built

Deliberately out of scope, per the plan: selecting a batch by touch or scan (bolt 018), loading the recipe
(bolt 018), starting a weighing session (unit 009, bolt 022), the write side (bolt 012), and the UI
(unit 011).

### The Boundary Kept

The API does not import the dummy's code. The queue reaches OrgaTEX over HTTP through the adapter, which is
bolt 007's lint rule, and the queue's own data — the four seed batches — appears nowhere in
`src/api/src/`.
