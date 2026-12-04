---
stage: implement
bolt: 018-batch-and-recipe
created: 2026-12-04T09:05:00Z
---

## Implementation Walkthrough: batch-and-recipe (bolt 018: selecting a batch and loading its recipe)

### Summary

Bolt 018 delivers the second half of unit 008: the operator picks a batch, and the recipe for that batch comes
with it. It is the **second consumer of the OrgaTEX adapter** and the first consumer of the scanner's scan
stream for anything other than showing a scan.

Four new modules in `src/api/src/batches/`, plus two changes to the API's wiring:

| File | What it holds |
|---|---|
| `batch-recipe.ts` | The recipe as the station shows it, and the rule that refuses a recipe with no components. |
| `batch-selection.ts` | The selection service: the open selection, the code lookup, the eligibility check, the recipe budget and the scan handling. |
| `batch-selection-errors.ts` | The typed failures of the selection module. |
| `batch-selection-routes.ts` | The five routes, mounted under `/batches`. |
| `app.ts`, `main.ts` (modified) | The service is created from the adapter and the queue service, its route is mounted under `/batches`, and the service is wired to the scanner service so a batch card scan selects the batch by itself. |
| `tests/live/batch-recipe.live.ts` (new) | The live check against the running dummy — the three-second budget against the real wire format. |

No new dependency. No database. **The OrgaTEX adapter is not modified at all** — see "The Adapter Was Not
Widened" below.

### The Selection Is Held, and Only One Is Open

FR-03 says "the selected batch and its recipe stay associated for the whole weighing process", and story 003's
edge case says a scan of another batch's card while one is open is "refused until the current batch is left".

That gives the station one open selection at a time. The selection therefore lives in the service, and there is
a deliberate way to leave it:

- Selecting a batch when none is open → the selection is made.
- Selecting **the same** batch again → allowed and idempotent. The operator may touch the row again or
  re-scan the card without that being an error.
- Selecting a **different** batch while one is open → refused with 409, and the open selection does not change.

**The reading chosen for the touch case.** The edge case names only the scan, so it is arguable that touching
another row while one is open replaces the selection. That reading is rejected here: it would make the two ways
of selecting behave differently, which is exactly what story 003's first criterion forbids ("touching a batch
row and scanning its card must select the same batch"). One rule for both ways is the only reading that keeps
touch and scan indistinguishable, and it is what "refused until the current batch is left" asks for.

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

**The recipe is read-only.** BRD C-01 says recipes are read-only, so there is no route that writes one. The
recipe module has a `GET` and nothing else.

**A recipe with no components is invalid.** It is refused with `RECIPE_INVALID` (502) and the selection does not
happen. A recipe with no components is a broken answer from the outside system, not an empty batch: there is
nothing to weigh, and the station would otherwise show an empty rail and let the operator think the work was
done.

### The Order of the Checks, and Why It Is What It Is

The selection service runs three checks, and their order is deliberate:

1. **The eligibility** (`queue.assertStartable`). A batch that may not be started is refused with its own
   reason, and nothing else is attempted.
2. **The open selection.** A batch that may be started but is not the one that is open is refused with
   `BATCH_ALREADY_SELECTED`.
3. **The recipe**, within the budget.

The eligibility comes first on purpose. The operator who scans a queued batch's card while another batch is
open should be told **"Not released"** — what is wrong with the batch they named — and not **"Another batch is
already selected"**, which describes the station's state and not their batch. The reverse order was tried first
and produced the wrong message, as the live check showed.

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

The recipe request is started once and its late answer is swallowed, so a request that ran over the budget does
not surface as an unhandled rejection after the deadline has already refused the selection.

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
          "targetMg": 1240000, "toleranceMg": 6000, "unit": "mg",
          "sequence": 1, "proposedLot": "2026-0341" }
      ]
    },
    "selectedAt": "2026-12-04T08:20:00.000Z",
    "recipeLoadedInMs": 41
  }
}
```

The batch fields are the queue's own fields, so the top bar and the rail read from one answer.

**`GET /batches/selection` answers 200 with `selection: null`** when no batch is open, not 404. "No batch is
open" is a normal state of the station, not a failure, and the UI asks the question on every screen change. The
404 is reserved for a batch id that names nothing.

**`GET /batches/:batchId/recipe` reads a recipe on its own** and selects nothing. It is the read-only view for a
caller that wants to know what a batch needs before the operator picks it. The selection's own recipe comes with
the selection, so there is one answer that says what is to be weighed.

### Errors

| Situation | Code | Status | What the operator sees |
|---|---|---|---|
| The batch id is not known | `BATCH_NOT_FOUND` | 404 | "No batch has this id" |
| The scanned code names no batch | `BATCH_NOT_FOUND` | 404 | "No batch has this id" |
| The batch may not be started | `BATCH_NOT_ELIGIBLE` | 409 | the reason ("Not released") |
| Another batch is already open | `BATCH_ALREADY_SELECTED` | 409 | "Another batch is already selected" |
| The recipe could not be loaded | `RECIPE_NOT_LOADED` | 504 | "The recipe could not be loaded" |
| The recipe has no components | `RECIPE_INVALID` | 502 | "The recipe is not valid" |
| The outside system is down | `ORGTEX_UNAVAILABLE` | 503 | the adapter's own message |

The reason for an ineligible batch is in `details.reason`, exactly as bolt 017 put it, so the UI shows the same
text it shows on a disabled row. The scan outcome carries the same text: a refused scan shows
`details.reason` when there is one, so the operator reads "Not released" and not a generic sentence.

### Wiring

`main.ts` creates the selection service from the same adapter and the same queue service the queue uses:

```ts
const orgatex = createOrgatexClient({ baseUrl: config.orgatexBaseUrl });
const batches = createBatchQueueService({ orgatex });
const batchSelection = createBatchSelectionService({ orgatex, queue: batches, clock: { now: () => Date.now() } });
```

The eligibility rule is **not** re-derived here: the selection service calls the queue's own
`assertStartable`, so there is one answer to "may this batch be started" and not two that could drift.

The station's own subscription to the scanner service is wired next to it:

```ts
scanner.watch(
  (scanned) => { void batchSelection.handleScan(scanned.event); },
  () => { /* a scan the station could not read is the status strip's business */ },
);
```

The subscription is on the scanner **service**, not on the port, because unit 006's `ScannerPort` has no live
channel. The service's dependency on the scanner service is therefore optional, so the API can be built without
one.

`app.ts` mounts the selection router under `/batches` beside the queue router, only when both `auth` and
`batchSelection` are given, so an app built without the selection service answers 404 on these routes — the same
optional-dependency shape the other routers use.

### What Was Not Built

Deliberately out of scope, per the plan: starting a weighing session (unit 009, bolt 022), the write side
(bolt 012), the recipe list's per-component status and scale (FR-06, unit 011), the batch context header
(FR-04, unit 011), and the UI itself (unit 011).

The selection is **held in memory**. A restart loses it. That is acceptable for now: the weighing session
(unit 009) will own the durable association, and this bolt is deliberately before that.

### The Boundary Kept

The API does not import the dummy's code. The selection reaches OrgaTEX over HTTP through the adapter, and the
dummy's batch ids and recipes appear nowhere in `src/api/src/`.

No batch or recipe data is defined in the station. Every field comes from the adapter, and the tests build
their own fixtures.
