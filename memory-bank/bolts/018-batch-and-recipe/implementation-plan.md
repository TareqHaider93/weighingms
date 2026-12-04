---
stage: plan
bolt: 018-batch-and-recipe
created: 2026-12-04T08:15:00Z
---

## Implementation Plan: batch-and-recipe (bolt 018: selecting a batch and loading its recipe)

### Objective

The second half of unit 008: the operator picks a batch, and the recipe for that batch comes with it.

Two stories, one flow:

- **003-select-batch** (Must), FR-03: select a batch by touching its row or by scanning its card. Both ways
  select the same batch. An unknown scanned code is refused and nothing changes. A scanned batch that is not
  eligible is refused with the reason.
- **004-load-recipe** (Must), FR-05 and NFR-02: the recipe loads with the selection, with its components; it
  appears within 3 seconds against the running dummy; a recipe that cannot be loaded shows an error and blocks
  weighing; a recipe with no components is invalid.

### Stories in Scope

- **003-select-batch** (Must), FR-03.
- **004-load-recipe** (Must), FR-05, NFR-02.

### What Bolt 017 Left Behind, and What It Did Not

Bolt 017 built the queue (`GET /batches`) and the eligibility rule (`batch-eligibility.ts`). It deliberately did
not build the selection: its plan says so, and it notes that "selecting a batch by touch or scan and keeping it
associated (stories 003 and 004, bolt 018)" is out of scope there.

So this bolt **reuses** bolt 017's rule rather than rebuilding it:

- `eligibilityFor(status)` stays the one place that decides whether a batch may be started.
- `BatchQueueService.assertStartable(batchId)` is reused for the selection check — the selection service calls
  it rather than re-deriving the rule.

The rule is not widened and not copied. A second copy of "is this batch startable" would be a second answer to the
same question, and the two would drift.

### The Selection Is Held, and Only One Is Open

FR-03 says "the selected batch and its recipe stay associated for the whole weighing process", and story 003's
edge case says a scan of another batch's card while one is open is "refused until the current batch is left".

That gives the station one open selection at a time. This bolt therefore holds the selection in the service, and
adds a way to leave it:

- Selecting a batch when none is open → the selection is made.
- Selecting **the same** batch again → allowed and idempotent. It is the same batch, and the operator may touch
  the row again or re-scan the card without that being an error.
- Selecting a **different** batch while one is open → refused with 409, and the open selection does not change.

**The reading chosen for the touch case.** The edge case names only the scan, so it is arguable that touching
another row while one is open replaces the selection. That reading is rejected here: it would make the two ways of
selecting behave differently, which is exactly what story 003's first criterion forbids ("touching a batch row and
scanning its card must select the same batch"). One rule for both ways is the only reading that keeps touch and
scan indistinguishable, and it is what "refused until the current batch is left" asks for. The rule is recorded
here and in the walkthrough.

"Leaving" is a deliberate act: `DELETE /batches/selection`. It is not a timeout and not a background sweep. A
weighing that is interrupted must end with the operator's decision, not with the station guessing.

### Touch and Scan Are One Path

The acceptance criterion is that touch and scan select **the same** batch. The only way to guarantee that is to
have one selection path and two ways into it:

```
selectBatch(batchId)  ──┐
                        ├──► the same rule ──► the same held selection ──► the same answer
selectBatchByCode(code)─┘
```

The scan path differs from the touch path in exactly one step: **how the batch is found**. A scanned code is
looked up among the batches the outside system knows, and a code that names no batch is refused with 404. After
that, both paths run the same eligibility check and the same selection.

**What a batch card's code is.** The dummy's batch ids (`B-24187`) are the codes the operator scans, and the
outside system's batches are the only place a batch is known. So the code is matched against the batch id in the
list the adapter returns. The code is trimmed and compared case-insensitively, because a card reader and a
keyboard differ in case and in trailing spaces far more often than a batch id genuinely differs.

### The Scan Arrives Two Ways, and Both Are Covered

Unit 006 (bolt 015) delivers scan events: the scanner service offers `takeScans()` for a poller and `watch()`
for a live subscriber. Two callers want a batch card's code:

1. **The station itself**, wired to the scanner service in `main.ts`. The operator scans the card, the device
   delivers the event, the station selects the batch — the operator does not have to do anything.
2. **The operator's UI**, which already watches the scan stream (unit 011's queue screen watches
   `GET /scanner/scans/stream`) and may post the code it saw.

Both are built, because both are real:

- `POST /batches/select/scan` with the code — the UI's way in.
- The service's own subscription to the scanner service — the station's way in.

They share one path, so they cannot disagree. **Both are safe together**: the station's own handling of a scan
and the UI's posting of the same scan both select the same batch, and selecting the batch that is already open
is idempotent. So the double path cannot produce a double error.

**A scan of the wrong kind of label is ignored.** The station acts on `BATCH_CARD` scans only. A dyestuff
barcode, an operator badge and a container tag are other units' business (009, 002, 003); the station must not
select a batch because a container tag was read. The scan outcome records that it was ignored, so the operator
can see that something was read.

### The Outcome of a Scan Is Recorded

When the station selects a batch by itself, from the device, nobody is waiting for an HTTP answer. The operator
still has to be told what happened, so the service records the outcome of the last scan it handled and the
selection endpoint carries it:

```
{ "selection": { ... }, "lastScan": { "code": "B-24187", "outcome": "selected", "at": "..." } }
```

The outcomes are `selected`, `refused` (with the reason) and `ignored` (a scan of another kind of label). A
refused scan changes nothing: the open selection stays exactly as it was.

### The Recipe Comes With the Selection, or the Selection Does Not Happen

FR-05's third criterion: "A recipe failure shows an error and blocks weighing; no partial list." And story 004:
"If the recipe cannot be loaded → an error is shown and weighing cannot start."

So the selection is **all or nothing**. The batch is fetched, the eligibility is checked, the recipe is fetched —
and only when the recipe is in hand is the selection made. A failure anywhere leaves the station exactly as it
was. There is never a selected batch without its recipe, so there is never a "weighing screen with no recipe",
which is the state FR-05 says must not exist.

**The recipe is read-only.** BRD C-01 says recipes are read-only, so there is no route that writes one. The recipe
module has a `GET` and nothing else.

**A recipe with no components is invalid.** It is refused with `RECIPE_INVALID` (502) and the selection does not
happen. A recipe with no components is a broken answer from the outside system, not an empty batch: there is
nothing to weigh, and the station would otherwise show an empty rail and let the operator think the work was
done.

### The Unit of a Component: The Station's Own Unit

Story 004 asks for each component's "chemical id, name, target, **unit** and tolerance", and FR-05 says "each
with chemical id, name, required quantity, unit and tolerance if provided".

The adapter's `OrgatexComponent` carries `target: Quantity` and `tolerance: Quantity` — both already whole
milligrams — but **not** the unit the outside system stated them in. The wire format has it (the dummy serves
`{"value": "1240.0", "unit": "g"}` for a dye and `{"value": "24.000", "unit": "kg"}` for an auxiliary), and the
adapter's write side already knows the convention: dyes in grams, auxiliaries in kilograms.

**The adapter is deliberately not widened here.** Bolt 011 made that choice on purpose and wrote a test for it:
"gives the caller no way to tell grams from kilograms" — the adapter's own comment says "no type here carries a
unit, because the station has exactly one unit". Carrying the outside system's unit through would reverse that
decision and break its test, which is repurposing an existing type rather than adding beside it.

The requirements settle what "unit" means. **D-1**: "All quantities are integer milligrams internally. On screen,
**always kg**." And FR-06, the recipe rail: "required quantity in kg". The station has exactly one unit —
milligrams — and the screen unit is applied at the edge with the shared `formatKilograms`. The ui-analysis flags
the mockup's per-component mix of grams and kilograms as the defect it is ("Mockup mixes g and kg per
component").

So the component the station shows carries **its own unit**, and it is always the same one:

- `targetMg` and `toleranceMg` — whole milligrams, the values the weighing rules use (ADR-1, NFR-03).
- `unit` — `"mg"`, the station's unit, stated so the answer is self-describing and the reader never has to
  assume one.

The adapter stays exactly as bolt 011 left it. No widening, no changed test, no second copy of the outside
system's unit convention in unit 008.


### The 3-Second Budget Is Enforced, Not Hoped For

NFR-02: "Batch selection to recipe displayed ≤ 3 s against the running dummy".

The happy path is fast, and the live check proves it against the running dummy. But a bound that is only checked
afterwards is not a bound: if the outside system hangs, the operator waits for the adapter's own timeout, which is
five seconds — twice the budget, and the story says an error must be shown and weighing must not start.

So the selection service enforces the budget itself:

- The recipe read is given **3 000 ms** (the constant `RECIPE_LOAD_BUDGET_MS`).
- The budget is spent by an **injected timer**, and the elapsed time is measured by an **injected clock**. A test
  drives both by hand; no test ever waits for real time to pass.
- When the budget runs out, the selection fails with `RECIPE_NOT_LOADED` (504) and no selection is made.

This is the same shape as the other time-bound rules in the codebase (the scale's settling rule and its
two-second availability rule, bolt 014): the rule is in the application layer, the timer and the clock are
injected, and the test drives the time.

### What the API Answers

Every route sits behind `requireSession(auth)`, like `/batches` does today: a production order is the operator's
work list, not public information.

```
POST   /batches/select          { "batchId": "B-24187" }     → 200 the selection
POST   /batches/select/scan     { "code": "B-24187" }         → 200 the selection
GET    /batches/selection                                     → 200 the selection, or 404 when none is open
DELETE /batches/selection                                     → 204 when a selection was open
GET    /batches/:batchId/recipe                               → 200 the recipe
```

The selection answer carries the batch, the recipe and the timing:

```json
{
  "selection": {
    "batch": { "batchId": "B-24187", "orderNumber": "SO-9931", "machine": "JET-04",
               "fabricDescription": "100% CTN knit", "shade": "Teal 4C",
               "componentCount": 5, "status": "RELEASED" },
    "recipe": {
      "batchId": "B-24187", "shade": "Teal 4C",
      "components": [
        { "chemicalId": "DYE-1180", "name": "Remazol Brill. Blue RSPL",
          "targetMg": 1240000, "toleranceMg": 6000, "unit": "g",
          "sequence": 1, "proposedLot": "2026-0341" }
      ]
    },
    "selectedAt": "2026-12-04T08:20:00.000Z",
    "recipeLoadedInMs": 41
  }
}
```

The batch fields are the queue's own fields, so the top bar and the rail read from one answer.

### Errors

| Situation | Code | Status | What the operator sees |
|---|---|---|---|
| The batch id is not known | `BATCH_NOT_FOUND` | 404 | "No batch has this id" |
| The scanned code names no batch | `BATCH_NOT_FOUND` | 404 | "No batch has this id" |
| The batch may not be started | `BATCH_NOT_ELIGIBLE` | 409 | the reason ("Not released") |
| Another batch is already open | `BATCH_ALREADY_SELECTED` | 409 | "Another batch is already open" |
| The recipe could not be loaded | `RECIPE_NOT_LOADED` | 504 | "The recipe could not be loaded" |
| The recipe has no components | `RECIPE_INVALID` | 502 | "The recipe is not valid" |
| The outside system is down | `ORGTEX_UNAVAILABLE` | 503 | the adapter's own message |

The reason for an ineligible batch is in `details.reason`, exactly as bolt 017 put it, so the UI shows the same
text it shows on a disabled row.

### Deliverables

**`src/api/src/batches/`** (new files beside bolt 017's):

- `batch-selection.ts`: the selection service. It holds the open selection, finds a batch by code, runs bolt
  017's eligibility check, loads the recipe within the budget and makes the selection — or makes none of it.
- `batch-selection-errors.ts`: the typed failures of the selection module.
- `batch-selection-routes.ts`: the five routes above.
- `batch-recipe.ts`: the recipe view the station shows, and the rule that refuses a recipe with no components.
- `batch-selection.test.ts`, `batch-selection-routes.test.ts`, `batch-recipe.test.ts`.

**`src/api/src/orgatex/`** — **not modified.** Bolt 011's adapter already reads the batches and the recipes, and
its deliberate decision that a component carries no unit stands (see above).

**`src/api/src/app.ts`, `src/api/src/main.ts`** (modified): the selection service is created from the adapter and
the queue service, its route is mounted under `/batches`, and the service is wired to the scanner service so a
batch card scan selects the batch by itself.

**`tests/live/batch-recipe.live.ts`** (new): the live check against the running dummy — the 3-second budget
against the real wire format.

No new dependency.

### Dependencies

- Bolt 017 (the queue and the eligibility rule): merged. Its rule and its start check are reused.
- Bolt 011 (the OrgaTEX adapter): merged. Its port already carries everything the recipe needs, and it is not
  changed here.
- Bolt 015 (the scanner adapter and the scan stream): merged. Its scan service is the source of the batch card
  scans.
- Nothing new to install.

### Technical Approach

- **Test-first**, in the three layers the plan of record asks for:
  - **unit tests** for the selection service (against a fake adapter and a fake scanner), for the recipe rule,
    and for the code lookup.
  - **API tests** for the five routes, with Supertest and the real session guard.
  - **a live check** against the running Dummy OrgaTEX for the 3-second budget.
- **The selection lives in the service, not in a database.** A weighing session (unit 009) will own the durable
  record; this is the station's working state, and it dies with the process like the rest of the station's
  working state.
- **No batch or recipe data is defined in the station.** Every field comes from the adapter. The tests build
  their own fixtures.
- **Time is injected.** The recipe budget uses an injected timer and the elapsed time an injected clock, so no
  test waits for real time.
- **The adapter's failure is passed on unchanged**, as bolt 017 does: the adapter knows whether the outside system
  was down or unusable, and this module has nothing to add.

### Decisions Recorded at This Checkpoint

1. **One open selection at a time.** A different batch cannot be selected while one is open — by touch and by
   scan alike. The edge case names only the scan; the same rule for both is the only reading that keeps touch
   and scan indistinguishable. `DELETE /batches/selection` leaves a batch.
2. **Selecting the batch that is already open is allowed** and changes nothing. The operator may touch the row
   twice.
3. **The station selects by itself from the scan stream**, and the UI may also post the code it saw. Both paths
   are one path, so they cannot disagree.
4. **The adapter is not widened.** Bolt 011 deliberately made the adapter's components unit-free, and wrote a test
   for it. D-1 settles the question: the station's unit is the milligram and the screen shows kilograms. The
   component therefore states its own unit, `"mg"`.
5. **The recipe budget is enforced in the service** (3 000 ms, injected timer and clock), not only checked in a
   test.
6. **The selection is all or nothing.** No selection without a recipe, ever.
7. **The recipe is read-only.** No write route exists.

### Commands That Need Approval

Approving this plan covers the first row.

1 - **Vitest unit and API tests** (`pnpm vitest run`): covered by approving this plan, because the plan states it.
2 - **Type check, lint and format check.**
3 - **Starting the dummy server and running the live check against it**: covered by this plan's approval as
   well; no database and no Docker are needed.

### Acceptance Criteria

- [ ] Touching a row and scanning the card select the same batch
- [ ] An unknown scanned code is refused with 404 and the selection does not change
- [ ] A scanned batch that is not eligible is refused with 409 and the reason
- [ ] A scan of another batch's card while one is open is refused with 409
- [ ] Selecting the batch that is already open is allowed and changes nothing
- [ ] The selection can be left, and then another batch can be selected
- [ ] B-24187's recipe answers with five components, each with chemical id, name, target, unit and tolerance
- [ ] The recipe is loaded within 3 seconds against the running dummy
- [ ] A recipe that cannot be loaded shows an error and leaves no selection
- [ ] A recipe with zero components is refused as invalid
- [ ] The recipe cannot be written: there is no write route
- [ ] The adapter's own tests still pass, unchanged
- [ ] Type check, lint and format check are clean

### Risks and Open Points

- **The station holds the selection in memory.** A restart loses it. That is acceptable for now: the weighing
  session (unit 009) will own the durable association, and this bolt is deliberately before that.
- **The batch card's code is the batch id.** The outside system's batches are the only place a batch is known,
  so the code is matched against the batch id. If a real card carried a different code, the lookup would move
  into the adapter — the station's rule would not change.
- **The scan subscription is on the scanner service, not on the port.** Unit 006's `ScannerPort` has no live
  channel, so the station subscribes to the scanner *service* (which has `watch()`), not to the port. The
  service's dependency on the scanner service is therefore optional, so the API can be built without one.
- **The 3-second budget is the story's number, not a measured one.** If the real OrgaTEX is slower, the budget is
  a decision to revisit, not a fact to discover.
- **The component states the station's unit, not the source's.** The outside system states dyes in grams and
  auxiliaries in kilograms; the station does not repeat that. D-1 puts the screen unit at the edge, so the rail
  shows kilograms whatever the source said. If a later requirement asks for the source unit, the adapter is where
  it has to be added — beside the existing fields, not instead of them.

### Out of Scope

Starting a weighing session (unit 009, bolt 022), the write side (bolt 012), the recipe list's per-component
status and scale (FR-06, unit 011), the batch context header (FR-04, unit 011), and the UI itself (unit 011).
