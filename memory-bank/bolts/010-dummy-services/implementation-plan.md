---
stage: plan
bolt: 010-dummy-services
created: 2026-12-04T13:20:00Z
---

## Implementation Plan: Simulator Panel and Fault Injection

### Objective

Deliver story `007-simulator-panel-and-fault-injection` of unit `004-dummy-services`: a control API
and a control page that let a demo presenter drive the dummy scales and make each dummy
unavailable on demand, without touching the operator UI.

The panel is a **separate URL** served by the dummy services process (SC-2), and it is a **thin
client**: every action it offers is an API call, so the same actions work from curl and from
Playwright with the page never opened.

### Deliverables

- `src/api/dummy-services/simulator/fault-store.ts` — the fault model: which dummy is currently
  unavailable and why, with one entry per target, independent of one another.
- `src/api/dummy-services/simulator/fault-target.ts` — the four fault targets and the reading of a
  fault request (target, kind, message).
- `src/api/dummy-services/simulator/control-routes.ts` — the control API under `/api/simulator`,
  covering the scale actions, the calibration action, the fault actions and the state read-back.
- `src/api/dummy-services/simulator/public/` — the control page: plain HTML and vanilla JS, served
  by the dummy Express app at `/simulator`.
- The availability additions inside the existing stores: the OrgaTEX, the scanner and the printer
  gain an availability flag; the scale keeps its existing `isConnected` and gains a calibration
  state.
- `src/api/dummy-services/state.ts` — the fault store joins the dummy state, so `reset()` clears
  the faults along with everything else.
- Unit tests for the business logic (the fault model, the request reading, the calibration state)
  and API tests for the control API and the panel.

### Dependencies

- **Bolt 007 (dummy services skeleton)**: the Express app factory, the shared in-memory state, the
  dummy error format and the `/api` mounting convention.
- **Bolt 008 (dummy scales and scenarios)**: the scenario names (`dispense`, `enter-range`, `stall`,
  `overshoot`, `reset`), the scenario engine, the seed scales and their calibration dates, and the
  `isConnected` flag on `ScaleSummary` / `ScaleStatus`.
- **Bolt 009 (dummy scanner and printer)**: the scanner event store, the print job store and the
  read-back routes (`GET /api/tickets`, `GET /api/tickets/:jobId`) that the panel reuses to show
  what was printed.
- **No new package.** The panel is plain HTML and vanilla JS served by the existing Express app; no
  frontend build is introduced for one training control page.

### Technical Approach

#### The fault model: one store, one entry per target

A fault is a property of a **target**, not of a request. The story's edge case says several faults
at once are independent, so the model is a map from target to fault:

- The four targets are `scale`, `orgatex`, `scanner` and `printer` — one per dummy, so the panel
  can make each of them unavailable in turn.
- A target holds **at most one** fault at a time. Injecting a fault on a target that already has
  one replaces it. Two faults on the same target would have no observable difference (the target is
  simply unavailable), so the model stays a map and not a list.
- A fault carries a **kind** (a short machine-readable cause) and a **message** (what the dummy
  would say). The kind lets a test and a later adapter tell *why* a dummy is down without parsing
  prose.
- Clearing a fault on a target that has none is **not** an error: it is a no-op, so the panel can
  press "clear" freely.

The store lives in `DummyState`, so `POST /admin/reset` clears the faults along with the rest of
the dummy. That keeps the existing reset contract: after a reset the dummies are all healthy and
the seed is back.

#### How "unavailable" surfaces: an error on every read path

The story says an injected fault makes the dummy unavailable. The cleanest and most consistent way
to say that over HTTP is an **error on every path that touches the affected dummy**, using the
dummy's own `DummyError` format — a `503` with a code that names the fault. A silent flag would let
a caller keep reading stale data, which is exactly what the fail-safe rule of the error-handling
standard forbids.

The four targets surface it like this:

| Target | How unavailability surfaces | Code |
|---|---|---|
| Scale | `isConnected: false` on the scale's status and list entries, **and** the weight, tare and scenario endpoints answer `503` | `SCALE_UNAVAILABLE` |
| OrgaTEX | every batch, recipe, consumption and status route answers `503` | `ORGTEX_UNAVAILABLE` |
| Scanner | the scan trigger and the event list answer `503` | `SCANNER_UNAVAILABLE` |
| Printer | the ticket post and the printed-job read-back answer `503` | `PRINTER_UNAVAILABLE` |

Two choices are worth stating plainly:

- **The scale keeps `isConnected: false` rather than gaining a new flag.** The scale already had
  that concept before this bolt, and story 004 of unit 006 ("scale unavailable detection") reads
  it. A fault on the scale therefore *is* a disconnection: the fault sets `isConnected` to false,
  and the scale's read paths refuse while it is false. The scale's `503` is not a second concept —
  it is the same fault seen from the read side.
- **The other three dummies gain a new `isAvailable` flag.** They had no such concept. Their
  routes answer `503` rather than returning a body with a flag, because the flag has no natural
  place in the existing response shapes (`{ batches: [...] }`, `{ events: [...] }`, `{ jobs: [...] }`)
  and a half-empty list would be worse than a clear failure.

The flag lives on the store, next to the state it describes, and the routes ask the store before
they touch the state.

#### Where the availability check goes

The check goes in the **routes**, not in the stores. The stores are the dummy's state; the routes
are its contract. A store that refused to be read would make the stores unusable for the panel
itself, which has to read the state to show what is wrong. Keeping the check in the routes means:

- the stores keep working for the panel and for tests,
- one place per route file decides what "unavailable" means for that dummy, and
- no existing store method changes its meaning, so no existing test breaks.

The exception is the scale: its unavailability is `isConnected`, which is already store state, so
the fault sets it and the routes honour it.

#### Calibration due: a boolean beside the date

`ScaleStatus` already carries `calibrationDueDate`. The story asks that a scale past its
calibration date **reports out of calibration**. The status gains one field beside the date:

- `isCalibrationDue: boolean` — true when the scale's calibration due date has passed.

The date is **not** removed. It stays, because the date is the fact the dummy owns and the boolean
is derived from it; the two together are what a status strip needs (the strip shows the state, the
log shows the date).

The comparison is against the clock the dummy already has (`now`). A due date **today** is still
in calibration until the day ends, so the comparison is made at the start of the due date's day:
the scale is out of calibration from the day *after* the due date. This matches the edge case of
story 005 of unit 006 ("due date today is treated as in calibration until the day ends").

The control API can set the due date of a scale, so the presenter can put the Precision Scale past
its date. Setting a date in the past is what makes it out of calibration; the seed scales are
calibrated into the future.

#### The control API

All the routes sit under `/api/simulator`, beside the existing dummy routers. They use the dummy's
own error format.

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/simulator/state` | The panel's read-back: the faults, the scales and their calibration state, and the last printed job. |
| `POST` | `/api/simulator/scale/:scaleId/scenario` | Starts a scenario on a scale (`dispense`, `enter-range`, `stall`, `overshoot`, `reset`) with the target and the tolerance. |
| `POST` | `/api/simulator/scale/:scaleId/reset` | Puts a scale back to zero. |
| `POST` | `/api/simulator/scale/:scaleId/calibration` | Sets the calibration due date of a scale. |
| `POST` | `/api/simulator/faults` | Injects a fault on a target. |
| `DELETE` | `/api/simulator/faults/:target` | Clears the fault on a target. |
| `GET` | `/api/simulator/faults` | The current faults. |

The scale actions are the panel's three buttons: dispense, overshoot and reset. The scenario route
carries the **scenario name**, so the panel and curl call the same endpoint with the same body. The
target and the tolerance are the caller's, because the dummy does not know the recipe (DUM-6).

The panel's buttons are shortcuts for the common cases:

- **Dispense** posts the `dispense` scenario with the target and the tolerance the presenter typed
  into the panel.
- **Overshoot** posts the `overshoot` scenario with the same target and tolerance.
- **Reset** posts the `reset` scenario, which lands at zero.

The panel keeps the target and the tolerance in its own fields, so the presenter types them once
and then presses the buttons. The API never guesses them.

`POST /api/simulator/faults` takes a target, a kind and a message. The kind and the message have
defaults, so the shortest useful call is a target and nothing else.

#### The control page

The page is a static file served by the dummy Express app at **`/simulator`** — a different URL
from the operator terminal, on a different process, in a different package. It is deliberately
plain HTML and vanilla JS: one training control page does not justify a frontend build, and the
page must not become a second place where the business rules live.

The page is a **thin client**. It holds no rule of its own: it collects the target and the
tolerance, posts them to the control API, and renders what the API answers. Every button is a
`fetch` to one of the routes above. That is what makes the fourth acceptance criterion true — the
same actions work as API requests, because the API *is* the implementation and the page only draws
the picture.

The page shows, from `GET /api/simulator/state`:

- the current weight of each scale,
- the calibration state of each scale,
- the fault of each target, with a clear button for each,
- the last printed ticket.

The printer's read-back is reused from bolt 009 (`GET /api/tickets`, `GET /api/tickets/:jobId`);
the control API does not reimplement it.

### What is **not** changing

The project's rule is to widen a dependency's port, never to repurpose it. Concretely, for this
bolt:

- `ScaleStore.status()` keeps returning `calibrationDueDate`. `isCalibrationDue` is **added**
  beside it.
- `ScaleStore.read()`, `tare()`, `startScenario()` and `list()` keep their meaning.
- `ScaleSummary` and `ScaleStatus` keep `isConnected`; no flag is renamed or removed.
- `BatchStore`, `ScanStore` and `PrintStore` keep every existing method. The availability is a
  **new** concern, held beside the existing state, and it is reached through new methods.
- The existing routes keep their paths and their response bodies. A route that now answers `503`
  while its dummy is faulted is still the same route.
- The `POST /api/scales/:scaleId/scenario` route of bolt 008 is **not** replaced by the control
  route. It stays, because bolt 008 promised it; the control route is an addition.

### Acceptance Criteria

- [ ] The panel's dispense, overshoot and reset buttons make the dummy scale follow the chosen
      scenario, and the same three actions work as API calls with the same result.
- [ ] A fault injected on the scale, the OrgaTEX, the scanner or the printer makes that dummy
      unavailable until the fault is cleared, and several faults at once are independent.
- [ ] With the calibration due date set in the past on the Precision Scale, its status reports
      out of calibration.
- [ ] The panel is a client of the control API: every action it offers is an API request, and the
      actions work with the page closed.
- [ ] The panel is served at its own URL by the dummy services process and is not part of the
      operator UI.
- [ ] `POST /admin/reset` clears the injected faults along with the rest of the dummy state.
- [ ] The type check, the test suite, the lint and the format check all pass.

### Test Plan

Written test-first, per the coding standard and the project rule that the plan states the tests
run under the bolt's approval.

- **Unit** (`simulator/fault-store.ts`): a target with a fault is unavailable; clearing it makes
  the target available again; clearing a target without a fault is a no-op; two targets keep their
  own faults; a second fault on the same target replaces the first; the reset forgets every fault.
- **Unit** (`simulator/fault-target.ts`): the four targets are accepted; an unknown target is
  refused; the kind and the message fall back to their defaults.
- **Unit** (`simulator/calibration.ts`): a due date in the past is out of calibration; a due date
  today is still in calibration; a due date in the future is in calibration; a scale with no due
  date is in calibration.
- **Unit** (`scales/scale-store.ts`, extended): the scale status carries the calibration state
  beside the due date.
- **API** (`simulator/control-routes.test.ts`): the scenario route starts the scenario the panel
  asked for; the reset route puts the scale back to zero; the calibration route makes the scale
  report out of calibration; the fault route injects a fault; the delete route clears it; the
  state route shows the faults and the scales.
- **API** (the existing route tests, extended): a faulted OrgaTEX answers `503` on the batch,
  recipe, consumption and status routes; a faulted scanner answers `503` on the scan and the event
  routes; a faulted printer answers `503` on the ticket post and the read-back; a faulted scale
  reports `isConnected: false` and refuses the weight.
- **API** (`app.test.ts`, extended): the panel page is served at `/simulator` and the reset clears
  the faults.
