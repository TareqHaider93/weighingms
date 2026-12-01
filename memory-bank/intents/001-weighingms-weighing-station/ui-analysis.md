---
intent: 001-weighingms-weighing-station
phase: inception
artifact: ui-analysis
source: docs/customize-weighing-station.html
status: draft
created: 2026-12-01T12:40:16Z
updated: 2026-12-01T12:40:16Z
---

# UI Analysis: customize-weighing-station.html

> Workbook Step 8. The mockup is analysed as a **functional prototype**: nothing is redesigned and no code is written. Line references `L###` are lines of `docs/customize-weighing-station.html`. Requirement references (`FR-n`, `D-n`) are the approved requirements. Where the mockup differs from an approved decision, the **decision wins** and the difference is listed in section 13.

## 0. Prototype chrome versus product

The mockup contains parts that belong only to the demonstration page, not to the product:

| Prototype-only (do not build) | Where |
|---|---|
| Page masthead (commented out) and footer | L411-420, L667-670 |
| "Screen" switcher: `1 Select batch / 2 Weigh / 3 Confirm & print` | L423-428, handler L837-839 |
| "Simulate dispense", "Simulate overshoot", "Reset" buttons | L430-432, handlers L802-810 |
| "Show question pins" toggle and all numbered pins | L433, `.pin` L376-385, handler L842-845 |
| Three explanatory note cards (how to run, what it tests, pinned questions) | L632-665 |
| Light/dark page theme tokens (the device screen stays dark in both) | L7-70 |

In the product, the three screens are reached by workflow, not by a switcher. The simulator controls belong to the **Dummy Scale simulator** (DUM-2), not to the operator UI.

## 1. Screen inventory

| # | Screen | Lines | Purpose | Reached by (product) |
|---|--------|-------|---------|----------------------|
| 1 | Select batch (`#v-queue`) | L447-487 | Scan a batch card or pick a batch from the queue | Start; "Next batch" |
| 2 | Weigh (`#v-weigh`) | L489-564 | Recipe rail on the left; live weighing of the active component on the right | Selecting a batch |
| 3 | Confirm & print (`#v-done`) | L566-616 | Batch weighed message, summary, write-back status, ticket, Print and Next batch | Confirming the last component |

Persistent frame around all three screens: top bar (L440-445) and status strip (L618-627), inside a 15-inch touch-terminal bezel (L148-166).

**No mockup screen exists for:** operator sign-in (FR-41), supervisor override entry (FR-26), supervisor progress view and period report (FR-45, FR-46), completed-batch review (FR-32, reuses screen 3), error and empty states.

## 2. UI components

| Component | Lines | Content |
|---|---|---|
| Top bar | L440-445 | Brand "WeighingMS", "STATION 01"; breadcrumb BATCH / ORDER / MACHINE; operator chip (green dot, name, shift) |
| Scan prompt | L450-456 | Animated scanner beam, "Scan a batch card to begin", "Or touch a row below", "Queue received from OrgaTEX at 06:12" |
| Batch table | L458-484 | Columns Batch, Order, Machine, Fabric/lot, Shade, Comp., Status; status tags WEIGHING (amber) and QUEUED |
| Recipe rail head | L494-498 | "Recipe . Teal 4C", batch id, "n of 5 components weighed" |
| Component row | L696-714 | Colour swatch, name, code + scale, target quantity, state text (`PENDING`, `WEIGHING`, `check + actual`) |
| Weigh header | L503-513 | Chemical name; meta line (code, lot, container, tare); scale badge "Scale selected / <scale> / automatic" |
| Readout (3 cells) | L515-528 | Weighed now (large, zone-coloured), Still to weigh, Target |
| Progress bar | L530-535 | Fill (zone-coloured), tolerance band, target line, caption with tolerance text and full-scale value |
| Status line | L541 | One sentence per zone |
| Surplus panel | L544-554 | Heading with surplus, two-row table of recalculated targets, proposal text |
| Action keys | L556-561 | OK Confirm (F1), Re-tare (F2), Quit (F4), Supervisor override |
| Summary list | L571-578 | Components weighed, all within tolerance, total dispensed, elapsed, operator, written to OrgaTEX |
| Ticket | L590-610 | Header, batch/order/machine/shade/date/operator, component table, "ALL WITHIN TOLERANCE", barcode, batch id |
| Done actions | L583-586 | Print ticket (F1), Next batch (F3) |
| Status strip | L618-627 | Scale 3 kg and 32 kg, Scanner, Printer, OrgaTEX link time, language "EN", clock |

Function-key labels F1, F2, F3, F4 appear on the keys but **no key handlers exist** in the script; F1 means Confirm on screen 2 and Print on screen 3 (BRD IR-17, 21-key terminal).

## 3. User actions

| Action | Element | Implemented in mockup? | Behaviour |
|---|---|---|---|
| Scan a batch card | Scan prompt | No (visual only) | None |
| Touch a batch row | Table rows | No (no handlers) | None |
| Select a component | Rail row | Yes (L711, L718-724) | Done rows ignored; others become active; weighing resets |
| Confirm (OK) | `#btn-ok` | Yes (L814-822) | Records actual = current weight, marks done, moves to the first pending component or to screen 3 |
| Re-tare | `#btn-retare` | Partly | Same as reset: weight to 0 (L811) |
| Quit | `#btn-quit` | Partly | Same as reset (L812); does not leave the component |
| Supervisor override | `#btn-override` | Stub (L824-826) | Sets status text to "OVERRIDE REQUESTED" only; the next repaint overwrites it; does not enable OK |
| Print ticket | Screen 3 | No handler | None |
| Next batch | Screen 3 | No handler | None |
| Simulate dispense / overshoot / reset | Page controls | Yes | Prototype only |

## 4. Application states

**Per component** (`data-state`, L704): `pending`, `active`, `done`. Exactly one is active.

**Weight zone** (`zone()`, L729-735): `under`, `near`, `ok`, `over`. Drives the live number colour, bar colour, status line colour and the OK key.

| Zone | Rule | Number | Bar | Status text |
|---|---|---|---|---|
| under | below 90% of target | white | steel blue | `DISPENSE - x REMAINING` |
| near | at or above 90% of target, below the band | amber | amber | `DISPENSE - x REMAINING` |
| ok | within target +/- tolerance | green | green | `WITHIN TOLERANCE - PRESS OK TO CONFIRM` |
| over | above target + tolerance | red | red | `OVER TOLERANCE - SURPLUS +x` |

**Screen state:** active view `queue | weigh | done` (L829-836). **Surplus panel:** shown only in `over` (L778). **OK key:** enabled only in `ok` (L779). **Simulation timer:** running or stopped; with reduced motion the weight jumps to the landing value (L791).

**States the mockup does not have:** loading, empty, error, scale disconnected, scanner or printer fault, OrgaTEX unreachable, settling versus stable reading, wrong dyestuff scanned, calibration expired, signed-out, override in progress, write-back pending, ticket printing.

## 5. Data displayed

| Screen | Field | Source in mockup |
|---|---|---|
| Top bar | Batch B-24187, order SO-9931, machine JET-04, operator "R. Karim . Shift A" | Static HTML L442-444 |
| Queue | Four batches (B-24187 WEIGHING, B-24188, B-24190, B-24191 QUEUED) with order, machine, fabric/kg, shade, component count | Static HTML L463-482 |
| Rail | Recipe name and batch; "n of 5"; five components with swatch, name, code, scale, target, state | Script array L677-683; count L715 |
| Weigh header | Name, code, lot, container, tare, scale | `paint()` L740-744 |
| Readout | Weight now, remaining (never negative, L747), target | `paint()` L746-749 |
| Bar | Fill percent = weight / per-component maximum; band and target line positions | L751-761 |
| Caption | Tolerance +/- and the min-max range; full-scale value | L763-766 |
| Surplus | "+2.4 g (+2.6%)" and two recalculated rows | **Static HTML** L545-548 (only the status line surplus is computed) |
| Screen 3 | "5 of 5", "YES", "35.322 kg", "6 min 41 s", operator, "CONFIRMED 07:48:22" | **Static HTML** L572-577 |
| Ticket | Header, header fields, five component rows with target and actual, status line | **Static HTML** L591-609 |
| Strip | Device status, link time 07:41, EN, clock | Static; clock simulated L858-865 |

Number formatting (L692-693): one decimal for g, three decimals for kg.

## 6. Data required (derived entities and fields)

| Entity | Fields the UI needs | Notes |
|---|---|---|
| Batch | id, order ref, machine, fabric/item description, weight, shade, component count, status, scheduled time, recipe ref | Status values seen: WEIGHING, QUEUED; PDF adds ready state |
| Recipe | id, shade, version | "Recipe . Teal 4C" |
| Component | id, name, code, swatch colour (local), target, unit, tolerance, sequence | Mockup mixes g and kg per component |
| Scale | name/class, capacity, resolution, status, full-scale display value | "3 kg precision" / "32 kg floor"; strip shows both READY |
| Reading | weight, (unit), stable flag | Mockup has no stable flag |
| Lot | lot number per dyestuff | e.g. 2026-0387 |
| Container | id, tare | C-12, 214 g; drums D-03, D-05, 1.850 kg |
| Operator | name, shift | Single static operator |
| Station | id, name | STATION 01 |
| Device status | scale x2, scanner, printer, OrgaTEX link time | Static |
| Weighing result | actual per component, final status | Held in memory only (`k.actual`, L816) |
| Batch result | totals, elapsed time, write-back status and time, ticket content | Static on screen 3 |

## 7. State transitions

```text
Queue --select batch--> Weigh (component 3 active in mockup)
Weigh: component pending --select--> active (previous active returns to pending, weight reset)
Weigh: weight 0 --dispense--> under --> near --> ok --> (over)
Weigh: ok --OK--> component done; first pending (array order) becomes active; weight reset
Weigh: last component done --OK--> Confirm & print
Weigh: Re-tare | Quit --> weight 0, component remains active
Weigh: over --Supervisor override--> status text only (no state change)
Confirm & print: Print ticket | Next batch --> no transition implemented
```

Notes: a simulated dispense passes through `ok` before reaching `over` (L796-799, landing L808), so Confirm enables briefly as the weight crosses the band, which is what a fast manual pour would do. Selecting a component calls `reset()` (L722), and `reset()` stops the simulation and zeroes the weight (L785).

## 8. Validation behaviour

| Rule | Where | Detail |
|---|---|---|
| Confirm only in `ok` | L779 | `btn-ok.disabled = (zone !== "ok")` |
| Zone from weight | L729-735 | over if `v > target + tol`; ok if `v >= target - tol`; near if `v >= 0.9 x target`; else under. Both band edges are **inclusive** |
| Remaining never negative | L747 | `Math.max(0, target - now)` |
| Bar width capped | L751 | at 100% |
| Done components not selectable | L719 | early return |
| No other validation | | No identity check, no lot or container confirmation, no stability check, no scale health check, no server-side check |

Quantity arithmetic is JavaScript floating point. For the five seed components the boundaries evaluate correctly (checked: `9.6+0.048 = 9.648`, `24-0.12 = 23.88`), but floating point is unsafe in general (`0.1+0.2 = 0.30000000000000004`), which is why the approved standards use integer milligrams (NFR-03).

## 9. Integration points (implied)

| Interaction | Evidence | Training substitute (DUM) | Mockup pin |
|---|---|---|---|
| Fetch batch queue | "Queue received from OrgaTEX at 06:12" L454 | DUM-1 `GET /api/batches` | 10 |
| Fetch recipe and components | Script array L677-683 | DUM-1 `GET /api/batches/:id/recipe` | 10 |
| Dyestuff master and lot | Code, lot in meta line L741 | Part of recipe/master data | 28 |
| Container master and tare | Container and tare L741-742 | Container master data | 29 |
| Live weight | `now` driven by the simulator L787-800 | DUM-2 `GET /api/scales/:id/weight` | 16 |
| Tare command | Re-tare L558 | DUM-2 `POST /api/scales/:id/tare` | none |
| Scale selection | Static `scale` per component | Rule in application (FR-11) | 15 |
| Batch card scan | Scan prompt L450-456 | DUM-3 | none |
| Operator identity | Operator chip L444 | Auth standard | 37 |
| Supervisor override | Button L560 | Supervisor PIN (FR-26) | 33 |
| Write consumption | "Written to OrgaTEX CONFIRMED" L577 | DUM-1 `POST /api/batches/:id/consumption` | 11, 13 |
| Ticket print | Print ticket L584, ticket L590-610 | DUM-4 `POST /api/tickets` | 18 |
| Device status | Strip L618-627 | Dummy device status endpoints | 6 (OrgaTEX link only) |

## 10. Business rules embedded in the JavaScript

| # | Rule | Lines | Treatment in the product |
|---|------|-------|--------------------------|
| 1 | Zone classification with inclusive band and a 90% "near" threshold | L729-735 | Replaced by FR-20 and FR-21 (D-4): three results; "approaching" is a configurable hint |
| 2 | OK enabled only when `ok` | L779 | Extended by FR-24 (identity, lot, container, stability, scale health) and enforced on the server |
| 3 | Tolerance is symmetric (+/-) | L763-764 | Kept (D-3), values from the recipe |
| 4 | Scale is a fixed property of each component | L677-683 | Replaced by the rule in FR-11 (D-2) |
| 5 | Unit (g or kg) is a fixed property of each component; decimals 1 for g and 3 for kg | L692-693 | **Replaced** by D-1: always kg, decimals per scale resolution |
| 6 | Bar full-scale value is a hand-set number per component (1600, 520, 125, 32, 14) | L677-683, L751 | Needs a rule (UQ to settle at design); see section 12 |
| 7 | Next component after OK is the **first pending in array order** | L818 | Replaced by D-5 (free choice, next suggested) |
| 8 | All components done leads to the Confirm & print screen | L820 | Kept, with FR-30 (server enforces) |
| 9 | Selecting a component resets the weight and returns the previous active to pending | L720-722 | Kept (FR-07) |
| 10 | Status wording per zone; surplus shown as `now - target` | L770-776 | Kept as a basis for FR-22, FR-28 |
| 11 | Surplus panel recalculates only the remaining auxiliaries (24.000 to 24.624 kg, 9.600 to 9.850 kg, factor 1.026) | L545-548 | **Not adopted**; overshoot policy is open until Step 24 (D-13, UQ-1) |
| 12 | Simulator: fast then easing, step = max(0.4% of target, 5.5% of remaining) every 34 ms; "ok" lands at target + 0.4 tol; "over" lands at target + 4.8 tol | L787-808 | Becomes the behaviour of the Dummy Scale simulator (DUM-2) |
| 13 | Count of weighed components | L715 | Kept (FR-06) |
| 14 | Reduced-motion users get no animation or transitions | L338, L791 | Keep as an accessibility requirement |

## 11. Assumptions represented by the prototype

1. Weight is read **continuously** from the scale, not only as a final value (pin 16, A-2).
2. The operator weighs **one component at a time**, against a queue owned by the production system.
3. Scale selection is automatic and tied to component size.
4. Each component has its own container with a known tare (small dyes in a 214 g container, auxiliaries in 1.850 kg drums).
5. Each component has a pre-assigned lot; the operator does not choose it.
6. One signed-in operator, one station, shift A.
7. Over-dose can be "compensated" by recalculating the remaining components (pin 25).
8. A supervisor can override a tolerance failure (pin 33).
9. The batch status changes to WEIGHING once weighing starts.
10. The consumption write-back is immediate and succeeds, with a confirmation time.
11. The ticket content is invented (the page says so, L612).
12. The interface language is English (pin 35).
13. A 15-inch touch terminal with hardware function keys F1-F4.

## 12. Questions the prototype cannot answer

| # | Question | Relates to |
|---|----------|------------|
| 1 | What does the screen show when the scale, scanner, printer or OrgaTEX is unavailable? | FR-34, FR-36, FR-38, FR-40 |
| 2 | How does an operator sign in, and how is a supervisor PIN entered? | FR-26, FR-41 |
| 3 | What does Re-tare do exactly: re-zero the net reading, or tare the container? | FR-18 |
| 4 | What does Quit do: abandon the component, the batch, or the session? | FR-27 |
| 5 | How does the operator verify the dyestuff, confirm lot and container, or scan a different container? | FR-08 to FR-10 |
| 6 | How is a settling reading shown, and when is a reading stable? | FR-16 |
| 7 | Where does the override form appear, and what does an overridden component look like in the rail and on the ticket? | FR-26, FR-35 |
| 8 | How do disabled (QUEUED) batches look, and what reason text appears? | FR-02 |
| 9 | Does the progress bar show net or gross weight, and how is its full-scale value chosen? The band can be as thin as 0.6% of the bar width (L760), which is hard to see for precise dyes | FR-17 |
| 10 | How are completed batches reviewed, reprinted or resumed? What do the supervisor view and the period report look like? | FR-32, FR-37, FR-44 to FR-46 |
| 11 | What happens to the surplus and the remaining components when an over-dose is accepted? | UQ-1 |
| 12 | What are the written-back values and the PENDING write-back state? | FR-33, FR-34 |
| 13 | What does the screen do on a small viewport? (Responsive rules exist, L194, L243, L356, but only for the demo page) | NFR-07 |

## 13. Mockup versus approved decisions

| Topic | Mockup | Approved decision | Resolution |
|-------|--------|-------------------|------------|
| Units on screen | g for dyes, kg for auxiliaries | D-1: always kg, decimals per scale | Follow D-1; the mockup's grams values become kg (94.0 g = 0.0940 kg) |
| Scale names | "3 kg precision", "32 kg floor" | D-1: Precision Scale, Heavy-Duty Scale | Follow D-1 |
| Weight states | under / near (90%) / ok / over | D-4: UNDER / ACCEPTABLE / OVER + "Target achieved" + "Approaching" | Follow D-4; "near" becomes the configurable "Approaching" hint |
| Batch eligibility | QUEUED rows look selectable; no handlers | D-6: only RELEASED and WEIGHING selectable, others disabled with reason | Follow D-6 |
| Next component | First pending in array order | D-5: free choice, next suggested | Follow D-5 |
| Confirm gating | Zone only | FR-24: plus identity, lot, container, stability, scale health | Follow FR-24 |
| Supervisor override | Stub that only changes text | D-7: PIN + reason, result OVERRIDDEN | Follow D-7 |
| Re-tare and Quit | Identical reset | FR-18, FR-27 distinct behaviours | Follow FR-18, FR-27 |
| Overshoot | Static recalculation panel | D-13: policy open until Step 24 | Do not copy; show surplus only until Step 24 |
| Ticket and summary | Static text, "ALL WITHIN TOLERANCE" fixed | FR-31, FR-35 derived from records, override-aware | Follow the requirements |
| Device strip, clock, queue time | Static | FR-40 live from device status | Follow FR-40 |
| Operator | Fixed "R. Karim . Shift A" | FR-41 sign-in; shifts not modelled (A-9) | Follow FR-41 |

## 14. Coverage: requirements with no mockup counterpart

These need a screen or control designed **in the mockup's visual language** (colours, mono type, key style, status strip) because the mockup has none: FR-08 (identity scan prompt), FR-09 and FR-10 (lot and container confirmation), FR-13 (calibration block), FR-16 (settling indicator), FR-26 (override form), FR-27 (quit confirmation), FR-32 (read-only review), FR-34 and FR-36 (PENDING and failure banners), FR-37 (reprint), FR-38 (scale unavailable), FR-41 (sign-in), FR-44 (resume), FR-45 and FR-46 (supervisor screens).

## 15. Reusable design tokens and patterns (from the mockup)

Device palette: panel `#12161c`, surfaces `#1a2029` / `#212936`, line `#2c3644`, text `#e9eef4`, muted `#8998a9`. Zone colours: ok `#2fbf6b`, warn `#f0a726`, over `#e8503a`, steel `#5b8cc4` (L18-30). Monospace for numbers (tabular figures), sans for labels. Action keys are at least 62 px high (L300). The progress bar is `role="progressbar"` with `aria-valuenow` (L531, L754). Focus rings and reduced-motion handling exist (L143-145, L338).
