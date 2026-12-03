---
stage: plan
bolt: 011-orgatex-integration
created: 2026-12-03T18:55:00Z
---

## Implementation Plan: orgatex-integration (bolt 011: the OrgaTEX adapter, read side)

### Objective

One adapter that reads batches and recipes from an outside system and translates them into the
weighing station's own types, so that no other code knows how OrgaTEX is reached. This is the
first half of unit 005; the write side (posting consumption, updating the status) is bolt 012.
Workbook Step 19 depends on this bolt.

### Stories in Scope
- **001-orgatex-adapter-reads** (Must), NFR-12, FR-01, FR-05: read batches and recipes, translate
  the external decimal quantities into integer milligrams, reject malformed data without passing
  partial data on, and raise a typed unavailable error when the outside system cannot be reached.

### Deliverables

**`src/api/src/orgatex/`** (new folder inside the API workspace)

- `orgatex-types.ts`: the adapter's **business** types — `OrgatexBatchSummary`, `OrgatexRecipe`,
  `OrgatexComponent` — expressed in milligrams and free of any dummy wire format.
- `orgatex-port.ts`: the interface the rest of the station codes against
  (`getReleasedBatches`, `getRecipe`). Business terms, as the story's technical note asks.
- `orgatex-client.ts` + `.test.ts`: the HTTP client that speaks the dummy's wire format and
  translates the answers into the business types.
- `orgatex-errors.ts`: the adapter's own typed failures — `ORGTEX_UNAVAILABLE` (503) and
  `ORGTEX_RESPONSE_INVALID` (502) — so a caller can tell "the outside system is down" from
  "the outside system sent something we cannot use".
- `testing/fake-orgatex-server.ts`: a test double that serves the dummy's wire format, so the
  adapter's translation is tested without a live process.

**`src/api/src/config/config.ts`** (modified): `orgatexBaseUrl` from `ORGTEX_BASE_URL`, default
`http://localhost:4100`. The dummy already has a `DUMMY_SERVICES_PORT`; the adapter needs a
**URL**, not a port, because the real OrgaTEX is not on this machine.

**`src/api/src/app.ts`, `main.ts`** (modified): create the adapter and hand it to the services
that need it. Bolt 011 has no route of its own — the adapter is a service, and its consumer is
unit 008's batch queue (bolt 017), which is not in scope here.

No new dependencies. The client uses the platform's `fetch`.

### The Translation

This is the heart of the bolt. The outside system sends a **value plus a unit** as text — dyes in
grams, auxiliaries in kilograms — and the station works in **whole milligrams** (ADR-1).

The shared kernel already does exactly this, and does it without rounding:

```ts
quantityFromDecimal("1240.0", "g")   // 1_240_000 mg
quantityFromDecimal("24.000", "kg")  // 24_000_000 mg
```

`parseDecimalToMilligrams` uses integer arithmetic only and **rejects** anything with more detail
than one milligram rather than rounding it. So the adapter's job is to:

1. read the value as **text** and the unit as `"g"` or `"kg"`,
2. hand both to `quantityFromDecimal`,
3. let the kernel's `INVALID_QUANTITY` refusal stand.

An **unknown unit** is refused by the kernel as `INVALID_QUANTITY` — this is the story's edge
case, and it needs no special handling in the adapter, only a test that proves it.

A quantity in the external data that is not a whole number of milligrams (say `0.0005 g`) is
likewise refused. That is the correct behaviour: the station cannot weigh half a milligram, and
silently rounding would be worse than refusing.

### Requirements and Stories Implemented
NFR-12, FR-01, FR-05. Unit 005 story 001.

### APIs Involved
- **Dummy OrgaTEX** (existing, from bolt 007): `GET /api/batches` and
  `GET /api/batches/:batchId/recipe`. The adapter calls these **over HTTP**.
- External: none.

### Dependencies
- Bolt 001 (the quantity kernel): merged.
- Bolt 007 (the dummy): merged. This bolt **branches from bolt 007**, unlike bolts 005 and 006
  which only overlap with it — the adapter's tests need the dummy's wire format.
- Nothing new to install.

### Technical Approach
- **Test-first**, with two layers:
  - **unit tests** for the translation, against a fake server that serves the dummy's wire
    format. These cover every refusal: a missing field, a wrong type, an unknown unit, a
    quantity that is not a whole milligram, a truncated answer, a body that is not JSON.
  - **adapter tests against the running dummy** (the story asks for these), started as a
    separate process on port 4100.
- **The adapter never imports the dummy.** The ESLint rule from bolt 007 already forbids the API
  from importing `dummy-services`; the adapter reaches it over HTTP, exactly as the rule's
  message says ("call them over HTTP through an adapter"). This is the rule's first real use.
- **No partial data.** A read either returns a complete, validated result or throws. The
  translation validates the whole answer before returning any of it, so a recipe with one bad
  component never yields the four good ones.
- **The business types do not leak the wire format.** The adapter's own types carry milligrams
  and no `unit` field, because the station has one unit. A caller cannot tell whether a
  component came in as grams or kilograms — that is the point of the adapter.
- **Batches are filtered by status here.** `getReleasedBatches` returns only the batches the
  outside system says are released, because that is what the station may work on. Eligibility
  (which batch suits which scale) is unit 008's job, not the adapter's.

### Decisions Requested at This Checkpoint
1. **What the adapter exposes.** `getReleasedBatches()` returns batch summaries without recipes
   (the queue does not need 5-7 components each), and `getRecipe(batchId)` returns one full
   recipe. Two calls, not one — the dummy offers exactly these two shapes. Agreed?
2. **The unavailable error is a 503, and the invalid-response error is a 502.** The outside
   system being down is a temporary server-side problem (503); the outside system answering with
   something unusable is a bad gateway (502). Both are `AppError`s, so the API's standard error
   handler renders them.
3. **A timeout of 5 seconds** on every adapter call, so a hung outside system cannot hang the
   station. Configurable? I propose a fixed 5 seconds for now, since the config file is already
   crowded.
4. **The adapter is not exposed as a route in this bolt.** It is a service; unit 008 consumes it.
   Agreed?

### Commands That Need Your Approval
Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`** and copying `.env` into this worktree: no new packages;
   asked separately.
3 - **Type check, lint and format check.**
4 - **Starting the dummy server and running the adapter against it**: asked at the time; no
   database or Docker is needed.

### Acceptance Criteria
- [ ] A dummy recipe in g and kg, read through the adapter, gives all quantities as integer
      milligrams — 1240.0 g becomes 1 240 000 mg, 24.000 kg becomes 24 000 000 mg
- [ ] Malformed or incomplete external data is rejected with an error, and no partial data is
      passed on: a missing field, a wrong type, an unknown unit, a quantity that is not a whole
      milligram
- [ ] An unreachable outside system raises a typed unavailable error
- [ ] Only released batches are returned
- [ ] The adapter does not import the dummy code (shown by a lint probe)
- [ ] The business types carry milligrams and no unit, so a caller cannot tell grams from
      kilograms
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points
- The wire format is the dummy's proposed contract (UQ-9), not the real OrgaTEX. When the real
  format is known, only `orgatex-client.ts` changes — the business types and the port do not.
- A timeout needs a way to abort the fetch. Node's `AbortSignal.timeout` is in the platform, so no
  dependency is needed.
- The adapter is not yet consumed by anything. Unit 008's bolt 017 is its first consumer, so
  until then it is exercised only by its own tests.

### Out of Scope
Posting consumption and updating the batch status (bolt 012), the batch queue and eligibility
(unit 008), a route that exposes batches (bolt 017), retry and backoff, caching.
