---
stage: plan
bolt: 017-batch-and-recipe
created: 2026-12-03T19:50:00Z
---

## Implementation Plan: batch-and-recipe (bolt 017: the batch queue and eligibility)

### Objective

The production-order view of the station: which batches exist, which can be started, and why the rest cannot.
This is unit 008's first bolt and the **first consumer of the OrgaTEX adapter** built in bolt 011. Workbook
Step 19 depends on it.

### Stories in Scope
- **001-batch-queue-listing** (Must), FR-01: list every batch with all its fields, never a stale list.
- **002-batch-eligibility-rule** (Must), FR-02: only RELEASED and WEIGHING are selectable; the rest show a reason.

### A Gap in the Adapter, and How It Is Closed

D-6 says the queue lists **all** batches and only RELEASED and WEIGHING can be selected. But bolt 011's adapter
offers `getReleasedBatches()`, which **filters to RELEASED and drops the status**. The queue therefore cannot
be built from it as it stands: the operator would never see a QUEUED batch, and so never see "Not released".

So the adapter's port is widened in this bolt, before the queue is written:

- `OrgatexBatchSummary` gains a `status` field, so the station knows each batch's state.
- `getReleasedBatches()` is kept, because bolt 011 promised it and bolt 012 will use it for the write side.
- `getAllBatches()` is added, returning every batch with its status.

The **eligibility rule stays in unit 008**, not in the adapter. The adapter reports what the outside system
says; deciding what the station may work on is the station's business. This is why `getAllBatches()` exists
alongside `getReleasedBatches()`.

This widens bolt 011's files, which is expected — bolt 017 requires bolt 011 and the plan of record allows a
bolt to touch its dependencies when the dependency's interface turns out to be too narrow. The change is
additive: no existing behaviour of `getReleasedBatches()` changes, and its tests keep passing.

### Deliverables

**`src/api/src/orgatex/orgatex-types.ts`** (modified): `OrgatexBatchSummary` gains
`status: OrgatexBatchStatus`, where the status is the outside system's own vocabulary:
`"QUEUED" | "RELEASED" | "WEIGHING" | "WEIGHED"`.

**`src/api/src/orgatex/orgatex-port.ts`** (modified): `getAllBatches(): Promise<OrgatexBatchSummary[]>` is added.

**`src/api/src/orgatex/orgatex-client.ts`** (modified): the translation carries the status through, and
`getAllBatches()` returns every batch.

**`src/api/src/batches/`** (new folder inside the API workspace):

- `batch-eligibility.ts`: the eligibility rule, as a pure function. `QUEUED` and `CANCELLED` are not
  selectable and carry a reason; `RELEASED` and `WEIGHING` are; `WEIGHED` is selectable only for read-only
  review, which unit 009 owns, so it is **not** selectable for weighing here.
- `batch-queue-service.ts`: the service the route calls. It reads the batches through the adapter and
  returns them with their eligibility, and it exposes a start check that refuses an ineligible batch.
- `batch-queue-routes.ts`: `GET /batches` for any signed-in operator.
- `batch-queue-service.test.ts` and `batch-queue-routes.test.ts`.

**`src/api/src/app.ts`, `main.ts`** (modified): the service is created from the adapter and its route is
mounted under `/batches`, guarded by the session, like `/containers`.

No new dependency.

### The Eligibility Rule

D-6 and FR-02 agree, and the requirements are explicit about the reason text:

| Status | Selectable | Reason shown |
|---|---|---|
| `RELEASED` | yes | — |
| `WEIGHING` | yes (resume) | — |
| `QUEUED` | no | "Not released" |
| `WEIGHED` | no | "Already weighed" |
| `CANCELLED` | no | "Cancelled" |

The reason text is the one the story names, and it is what the UI shows on a disabled row.

**The reason lives in the station, not the adapter.** The adapter reports the status; the station decides
what the text is. That keeps the adapter's vocabulary free of presentation.

### The Start Check

Story 002's second criterion: "Given a start request for a QUEUED batch, When the server receives it, Then it
is refused with 409". Starting a weighing session is unit 009's bolt 022 — it needs the device integration,
which does not exist yet. So this bolt provides the **check** the start endpoint will use, and the service
method that raises the 409, but not the session-start route itself. Bolt 022 calls it.

This is a deliberate boundary: the rule is built and tested now, where it belongs (unit 008 owns
eligibility), and the route that uses it is built when unit 009 exists.

### No Stale List

FR-01's second criterion: "with the API unavailable the list is empty with an error, not a stale default".
The queue reads through the adapter on every request, so there is no cache to go stale. If OrgaTEX cannot be
reached, the adapter raises `ORGTEX_UNAVAILABLE` (503) and the route answers with that error — the UI gets an
error, not an empty list that looks like "no work".

The story's edge case says "Empty queue → empty list, not an error". That is a *successful* read that returns
no batches, which is different from a failed read. Both are handled: an empty successful read answers
`{"batches": []}` with 200; a failed read answers 503.

### APIs Involved
- **Dummy OrgaTEX** (existing, from bolt 007): `GET /api/batches`, reached through the adapter.
- **WeighingMS API** (new): `GET /batches` for a signed-in operator.

### Dependencies
- Bolt 001 (the weighing rules and the scale kernel): merged.
- Bolt 011 (the OrgaTEX adapter): merged, and widened here as described above.
- Nothing new to install.

### Technical Approach
- **Test-first**, with two layers:
  - **unit tests** for the eligibility rule, covering every status and the reason text, and for the service,
    using a fake adapter that returns batches or fails.
  - **API tests** for the route, asserting the shape of the answer, the empty queue, and the 503 when the
    outside system is unreachable.
- **The queue is read-only.** It changes nothing in OrgaTEX and nothing in the database. Bolt 012 changes
  statuses; bolt 022 starts sessions. This bolt only reads and decides.
- **The eligibility rule is a pure function** over a status. It has no I/O and no dependencies, so it can be
  tested exhaustively and reused by both the listing and the start check.
- **No batch data is defined in the station.** Every field comes from the adapter. The story's technical note
  is explicit: "Goes through the OrgaTEX adapter only (no embedded data)".

### Decisions Requested at This Checkpoint

1. **The adapter's port is widened.** `getAllBatches()` is added alongside `getReleasedBatches()`, and
   `OrgatexBatchSummary` gains `status`. Without this the queue cannot show a QUEUED batch, so "Not released"
   could never appear. The alternative — reading the raw dummy wire format from the queue — would break the
   boundary bolt 011 was built to establish. Agreed?

2. **`WEIGHED` is not selectable here.** It is selectable only for read-only review, which unit 009 owns, so
   in this bolt it shows the reason "Already weighed". The story's own technical note says "WEIGHED opens
   read-only review (unit 009)". Agreed?

3. **The reason text is fixed, not configurable.** "Not released", "Already weighed", "Cancelled" are the
   three strings. The requirements name "Not released"; the other two follow the same pattern. No reason
   table is stored, because the reason is a function of the status. Agreed?

4. **The start check is a service method, not a route.** The 409 the story asks for is raised by
   `assertStartable(batchId)`, which bolt 022's route will call. Starting a session belongs to unit 009 and
   needs the device integration. Agreed?

### Commands That Need Your Approval
Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`** and copying `.env` into this worktree: no new packages; asked
   separately.
3 - **Type check, lint and format check.**
4 - **Starting the dummy server and running the queue against it**: asked at the time; no database or Docker
   is needed.

### Acceptance Criteria
- [ ] All four seed batches appear in the queue with every field FR-01 lists
- [ ] `RELEASED` and `WEIGHING` batches are selectable; `QUEUED` shows "Not released"
- [ ] A start check for a `QUEUED` batch is refused with 409
- [ ] An unreachable OrgaTEX gives an error, not a stale list
- [ ] An empty successful read gives an empty list, not an error
- [ ] No batch data is embedded in the station; every field comes from the adapter
- [ ] The adapter's own tests still pass — `getReleasedBatches()` is unchanged
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points
- **The status vocabulary is the outside system's.** The adapter now exposes `QUEUED`, `RELEASED`, `WEIGHING`
  and `WEIGHED`. The requirements also mention `CANCELLED`, which the dummy's current seed never produces.
  The rule handles it, so a cancelled batch is shown disabled with a reason if one ever arrives, but the
  vocabulary is not closed — an unknown status is treated as not selectable rather than crashing.
- **The queue does not cache.** Every request reads OrgaTEX, which costs a round trip. NFR-02 asks for the
  recipe within 3 s, not the queue, and a stale queue is worse than a slow one. Caching is out of scope.
- **`GET /batches` needs a signed-in operator.** It is mounted behind the session guard like `/containers`,
  because the queue is the operator's work list.

### Out of Scope
Selecting a batch by touch or by scan and keeping it associated (stories 003 and 004, bolt 018), loading the
recipe for a selected batch (bolt 018), starting a weighing session (unit 009, bolt 022), the write side
(bolt 012), and the UI (unit 011).
