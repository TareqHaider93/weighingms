---
stage: plan
bolt: 008-dummy-services
created: 2026-12-04T09:00:00Z
---

## Implementation Plan: dummy-services (bolt 008: the dummy scales and their scenarios)

### Objective

Two dummy scales — a Precision Scale (3 kg) and a Heavy-Duty Scale (32 kg) — with readings that respect each
scale's resolution, a stable flag, tare, and connected/calibration status; and a simulator that can make a
weight rise toward a target, stall below the acceptable range, settle inside it, overshoot it, or reset to
zero.

This is unit 004's second bolt. It builds on bolt 007's dummy-services skeleton and the Dummy OrgaTEX, and it
is the **first source of scale data** for the station: unit 006's device integration (bolt 013) reads these
endpoints over HTTP.

### Stories in Scope

- **004-dummy-scales** (Must): the two scales, their readings, tare and status.
- **005-dummy-scale-scenarios** (Must): the five scenarios.

### The Scale Data Already Exists — It Is Not Re-Invented Here

The two scales' capacities and resolutions are already written down, in exactly one place in the whole
codebase: `src/api/src/configuration/seed-configuration.ts`.

| Scale | Id | Capacity | Resolution | Display decimals |
|---|---|---|---|---|
| Precision Scale | `precision` | 3 000 000 mg (3 kg) | 100 mg (0.1 g) | 4 |
| Heavy-Duty Scale | `heavy-duty` | 32 000 000 mg (32 kg) | 1000 mg (1 g) | 3 |

The unit brief names the same two scales with the same numbers ("Precision (3 kg, 0.1 g) and Heavy-Duty
(32 kg, 1 g)"), and so does the prototype ("3 kg precision", "32 kg floor").

**The dummy does not define its own copy of these constants.** It reads them from the shared kernel's scale
profile, which is the same profile the station's own configuration uses. That matters for two reasons: the
adapter that unit 006 writes must not have to translate resolutions, and a training scale that disagreed
with the configured scale would make the whole demonstration wrong.

There is a boundary question here, and it is worth being explicit about it. The dummy services may only
import `@weighingms/shared` and the API's logging, error and config helpers — the ESLint rule says so. The
scale profile *type* and its factory live in `@weighingms/shared`, so the dummy can build a profile. The
seed configuration's *values* live in `src/api/src/configuration/`, which the dummy may **not** import.

**Decision 1 (below) asks how to resolve that.** The short version: the dummy declares its own training
scale definitions using the shared factory, and the numbers are asserted equal to the seed configuration's
by a test. That keeps the import boundary intact and makes the agreement a checked fact rather than an
assumption.

### Deliverables

**`src/api/dummy-services/scales/scale-definitions.ts`** (new): the two training scales, built with the
shared `createScaleProfile`. Also the calibration due date and the connected state, which are the dummy's
own facts and not part of a scale profile.

**`src/api/dummy-services/scales/weight-reading.ts`** (new): the reading model. A reading is a gross
weight, a net weight (gross minus tare), a stable flag and the moment it was taken. Also the rule that
rounds a weight **down** to the scale's resolution.

**`src/api/dummy-services/scales/scenario.ts`** (new): the scenario engine. The five scenarios, the target
arithmetic, the easing curve and the "is it stable yet" rule.

**`src/api/dummy-services/scales/scale-store.ts`** (new): the in-memory state of the two scales — the
current gross weight, the tare, the scenario in progress, and the connection state. Follows the pattern of
bolt 007's `batch-store.ts` and `consumption-store.ts`: a factory returning a small interface, with a
`reset()` that returns it to a known state.

**`src/api/dummy-services/scales/scale-routes.ts`** (new): the training contract's endpoints.

**`src/api/dummy-services/scales/*.test.ts`** (new): unit tests for the reading model, the scenario
arithmetic and the store, plus API tests for the routes.

**`src/api/dummy-services/state.ts`** (modified): the scales join the dummy's state, and `reset()` resets
them too.

**`src/api/dummy-services/app.ts`** (modified): the scale router mounts under `/api`.

### The Training Contract's Endpoints

The unit brief and the stories name four endpoints. The unit brief also lists
`GET /api/scales/:scaleId/weight` and `POST /api/scales/:scaleId/tare`, and the stories add status and the
scenario control.

```
GET  /api/scales                        → the two scales
GET  /api/scales/:scaleId/status        → connected, calibration due date
GET  /api/scales/:scaleId/weight        → the current reading
POST /api/scales/:scaleId/tare          → take the current gross as the tare
POST /api/scales/:scaleId/scenario      → start a scenario
```

The scenario endpoint is the story's "simulator API (proposed)" — a **proposed contract** (UQ-9), marked as
such in the code, exactly as bolt 007 marked the status update and the consumption read-back.

The scenario body is:

```json
{ "scenario": "dispense" | "enter-range" | "stall" | "overshoot" | "reset", "targetMg": 1240000, "toleranceMg": 6000 }
```

The target and tolerance are given by the caller because the dummy does not know the recipe — the recipe
lives in the Dummy OrgaTEX, and the station is the thing that knows which component is being weighed.

`reset` needs no target and tolerates none; the other four need both.

### The Reading Model

A reading has four parts:

| Part | Meaning |
|---|---|
| `grossMg` | What is on the scale, whole milligrams |
| `netMg` | `grossMg` minus the tare, whole milligrams |
| `isStable` | Whether the weight has stopped moving |
| `readAt` | When the reading was taken |

**Every reading respects the scale's resolution.** A Precision Scale (100 mg) never reports 94 050 mg; it
reports a multiple of 100. The reading is rounded **down to the resolution step** — a scale that cannot show
a fraction of its smallest step reports the step it has actually reached, not one it has not.

**The stable flag is false while a scenario is moving and true once it settles.** This is story 004's edge
case: "Reading while a scenario is moving → Stable flag is false until it settles." A scale at rest, with no
scenario running, is stable.

**The tare is subtracted, not applied to the gross.** Tare records the gross weight at the moment of the
tare command; every later reading reports `netMg = grossMg - tareMg`. A tare larger than the current gross
gives a negative net, which is what a real scale does when material is removed, so it is allowed.

### The Scenario Arithmetic — Taken From the Prototype

The unit brief points at "the mockup's simulator (UI analysis section 10, rule 12)", and rule 12 gives the
arithmetic exactly. From `docs/customize-weighing-station.html`:

```javascript
var step = Math.max(k.target * 0.004, remaining * 0.055);
now = Math.min(landing, now + step);
```

with `setInterval(..., 34)` — a step every 34 ms, which is about **29 steps per second**.

Two readings of that rule, both of which the plan depends on:

1. **"Fast at first, easing off as the target approaches"** is `max(0.4% of the target, 5.5% of what
   remains)`. The larger of the two wins, so the weight moves quickly while there is a lot left and slows
   down as it nears the landing point.
2. **"ok" lands at `target + 0.4 × tolerance`** and **"over" lands at `target + 4.8 × tolerance`** — the
   prototype's own two buttons.

### The Five Scenarios and Where They Land

The unit brief lists the scenarios as "gradual rise, stall below range, enter range, overshoot, reset", and
the story names the same set. The landing points are derived from the target and the tolerance the caller
supplies, using the prototype's arithmetic where the prototype has one.

| Scenario | Lands at | Story 005's wording |
|---|---|---|
| `dispense` | `target + 0.4 × tolerance` | "the weight rises quickly, then eases as it nears the target" |
| `enter-range` | `target` | "the weight enters the range" and stops in it |
| `stall` | `target − 1.5 × tolerance` | "the weight stays below the acceptable range" |
| `overshoot` | `target + 4.8 × tolerance` | "the weight enters the range and then exceeds it" |
| `reset` | `0` | "the weight is zero" |

**Why `stall` lands at `target − 1.5 × tolerance` and not the plan's earlier `target − 0.4 × tolerance`.**
The earlier draft of this plan put the stall landing point inside the band, which contradicts the story:
the story says a stall "stays **below** the acceptable range", and the acceptable range is
`target ± tolerance`. A landing point of `target − 0.4 × tolerance` is inside that range, so it would
demonstrate a successful weighing, not a stall. `target − 1.5 × tolerance` is unambiguously below the lower
bound. The dummy still does not *classify* the weight — it simply stops where the caller asked, and the
caller can see for itself that the weight is under the range.

**Why `enter-range` is a separate scenario from `dispense`.** The story names "enter range" as its own
situation, and it is the one case the prototype's two buttons do not cover: a weight that ends up exactly on
the target, with no overshoot at all. `dispense` is the prototype's "ok" button (lands just over the
target, inside the band); `enter-range` lands exactly on the target.

**The overshoot must pass *through* the range.** The story says the weight "enters the range and then
exceeds it". Because the curve is monotonic and continuous, a run to `target + 4.8 × tolerance` passes
through `target + tolerance` on the way, so the range is entered before it is exceeded. The test asserts
this by sampling the curve.

### The Curve Is Time-Driven, and the Clock Is Injected

The steps happen on a timer, not on the request. A reading must be available at any moment, and the
weight must keep moving between requests. So the store holds a timer, and the scenario advances the gross
weight on that timer.

**The timer is injected, so the tests never sleep.** The store takes a `setInterval`-shaped dependency and
the `now` clock that `state.ts` already takes. The test drives the timer by hand — calling the tick
function the given number of times — so the whole curve is exercised deterministically and instantly. This
is the same injectable-clock pattern bolt 007 used for the consumption records' `receivedAt`.

The tick interval is the prototype's 34 ms, because the arithmetic and the interval belong together: the
easing curve was tuned against that cadence. 34 ms is about **29 steps per second**, comfortably above the
10-per-second bar.

**The 10 per second is about the readings being *available*, not the weight changing 10 times a second.**
Reading the endpoint must never block or queue behind the simulator. A test asserts that 10 consecutive
readings can be taken quickly and each is a valid, resolution-respecting reading.

### The Dummy Does Not Know the Station's Rules

DUM-6 is explicit: "No scenario data in UI or business logic". The dummy computes a landing point from the
target and tolerance it is *given*; it does not classify a weight as "over tolerance", does not decide
whether a weight is acceptable, and does not know about components or recipes.

The **landing point is the boundary of the contract**: the caller says "go to target + 4.8 tolerances" by
choosing the `overshoot` scenario, and the dummy goes there. It does not evaluate whether that is a good
idea. That keeps the demonstration honest — the station's own rules are what make a weight acceptable, and
those rules live in unit 001 and unit 009, not in the dummy.

### Decisions Requested at This Checkpoint

1. **The dummy declares its own training scales, using the shared `createScaleProfile`, and a test asserts
   the numbers equal the seed configuration's.** The alternative — importing
   `src/api/src/configuration/seed-configuration.ts` — breaks the ESLint boundary that says the dummy must
   not import API business logic. The alternative of duplicating the numbers with no check leaves them free
   to drift. With the test, the duplication is checked, not assumed.

2. **The scenario's landing point is derived from the target and tolerance the caller supplies**, using the
   prototype's arithmetic (`+0.4` tolerance for dispense, `-1.5` for stall, `+4.8` for overshoot, `0` for
   enter-range). The alternative — letting the caller state the landing weight directly — is more general,
   but it moves the arithmetic out of the dummy and into the caller, which is where it does not belong and
   where the prototype's rule would be duplicated.

3. **The scenarios run on a timer inside the dummy process, and the timer is stopped when the scenario
   lands.** The timer is injected, so the tests drive it by hand and never sleep. The alternative —
   computing the weight from elapsed time on each read — makes the reading deterministic and needs no
   timer, but it means a scale that is never read never moves, and the "10 readings per second" criterion is
   about reading a moving scale. A timer makes the scale behave like a scale.

4. **The scenario endpoint takes `targetMg` and `toleranceMg`, and the dummy validates them.** A target of
   zero or less, or a tolerance of less than zero, is refused with 400. The dummy does not know the recipe,
   so the caller must supply these.

5. **A scenario on a disconnected scale is refused** (409 `SCALE_NOT_CONNECTED`), which is story 005's edge
   case. The dummy's two scales both start connected, so the disconnected state is reached through the
   store's connection switch — which bolt 010's fault injection will use.

### Commands That Need Your Approval

Approving this plan covers only the first row.

1 - **Vitest unit tests** (`pnpm test`): covered by approving this plan, because the plan states it.
2 - **`pnpm install --frozen-lockfile`**, copying `.env` and generating the Prisma client in this worktree:
   no new packages; asked separately. (Already done for this worktree.)
3 - **Type check, lint and format check.**
4 - **Starting the dummy server and reading a scale against it**: asked at the time; no database or Docker
   is needed.

**When the bolt completes**, the completion script runs on this branch with the cascade off:

```bash
node .specsmd/aidlc/scripts/bolt-complete.cjs 008-dummy-services --last-stage test --no-cascade
```

The unit brief and the requirements file are shared with other bolts — bolts 009 and 010 are in this
same unit — so they are written after this branch's pull request is merged, in the main checkout:

```bash
node .specsmd/aidlc/scripts/status-integrity.cjs --fix-cascade
```

### Acceptance Criteria

- [ ] `GET /api/scales` lists the Precision Scale (3 kg) and the Heavy-Duty Scale (32 kg)
- [ ] A reading carries a stable flag and is a multiple of the scale's resolution
- [ ] A tare makes the next net reading zero
- [ ] The status gives the connected state and the calibration due date
- [ ] `dispense` rises quickly, then eases, and lands inside the tolerance band
- [ ] `enter-range` lands on the target, inside the band
- [ ] `stall` lands below the lower bound of the acceptable range
- [ ] `overshoot` passes through the range and then exceeds it
- [ ] `reset` returns the weight to zero
- [ ] A scenario on a disconnected scale is refused
- [ ] Readings are available at 10 per second or better
- [ ] The dummy holds no scale data of its own that contradicts the shared kernel's profile
- [ ] The dummy does not import API business logic (lint probe)
- [ ] Unit tests at least 90% for the new modules; type check, lint and format clean

### Risks and Open Points

- **The dummy's scale definitions duplicate the seed configuration's numbers.** This is the price of the
  import boundary, and the test is what makes it safe. If the configured scales ever change, that test
  fails and says so — which is the point.
- **The scenarios are a proposed contract (UQ-9).** The unit brief says so itself. The endpoint shape may
  change when unit 006's adapter is written; only `scale-routes.ts` would change.
- **The calibration due date is `null` in the seed configuration.** The unit brief says the status must
  return a "calibration due date", so the dummy must return one. The story's edge case for the *simulator*
  bolt (bolt 010) is "Precision Scale can be set past calibration", so the dummy needs a date it can pass.
  The plan proposes a fixed training date that is in the future, and bolt 010 adds the fault injection that
  moves it.
- **The weight never goes negative.** A scenario's landing point is always at or above zero, and the gross
  weight only ever rises. Removing material is not simulated — that is a scale feature, not a simulator one.
- **`WEIGHED` batches and scale readings are unrelated.** Bolt 012's write side posts consumption; nothing
  in this bolt changes a batch's status.
- **The memory bank's shared files are written after the merge, not during the bolt.** This bolt's unit
  brief (`unit-brief.md` for unit 004) and the intent's requirements file (`requirements.md`) belong to
  every bolt of the unit and the intent — bolts 009 and 010 are in unit 004 too, and they may be in
  flight at the same time as this one. The completion therefore runs with `--no-cascade`, and the
  cascade is applied in the main checkout after the merge. A file lock would not help: the two
  worktrees hold two separate copies of the same file, so their locks never contend and the second
  write would simply win.

### Out of Scope

The dummy scanner and printer (bolt 009), the simulator panel and fault injection (bolt 010), the station's
own scale adapter (unit 006, bolt 013), the weighing session that consumes the live weight (unit 009,
bolt 022), and the UI that displays it (unit 011).
