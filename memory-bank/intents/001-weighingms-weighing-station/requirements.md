---
intent: 001-weighingms-weighing-station
phase: inception
status: units-defined
created: 2026-12-01T12:19:08Z
updated: 2026-12-01T12:36:28Z
---

# Requirements: WeighingMS Weighing Station

> **Status: approved at Checkpoint 2 (APPROVE REQUIREMENTS, 2026-12-01T12:36:28Z).** The Intent (approved at Checkpoint 1) is kept at the top. Requirements are separated into **confirmed requirements**, **decisions**, **assumptions**, **unresolved questions** and **training-only dummy behaviour**. No real OrgaTEX, scale, scanner or printer contract is invented.

## Intent Overview

WeighingMS is an assisted dyestuff / chemical weighing station for the dyeing department of an RMG (ready-made garments) factory. An operator selects a dyeing batch released by the production system (OrgaTEX), receives its recipe, and is guided through weighing each chemical against its target on the automatically selected scale. The system shows the live weight, classifies it as underweight, within range or overweight against an explicit tolerance, lets the operator confirm only a valid result, records every confirmed weighing for traceability, writes the actual consumption back to the production system, and prints a weighing ticket.

It is a **precision-weighing management system, not an automated dispensing system.** Operators still dispense by hand (PDF §1; BRD §2, C-03).

**Delivery model:** the real OrgaTEX, scales, scanner and printer are not available. The product is built and demonstrated against **Dummy APIs** for each. They are part of the product, consumed over HTTP behind replaceable integration boundaries, never hard-coded UI data.

**Primary user:** the weighing operator. **Secondary:** dyehouse supervisor, lab/QA, store/inventory, FCI IT.

**Business problem (BRD §2, assumed A-13):** weighing is manual and unrecorded, so a shade failure cannot be attributed to a bad recipe or a bad weighing.

**Acceptance principle (PDF §12):** the complete workflow working end to end matters more than screens resembling the mockup.

## Source Artifacts

| Source | Status | Notes |
|--------|--------|-------|
| `docs/brief.md` | Present | Actually Business Requirements Document v1.1 (draft) for FCI / OrgaTEX. Nothing in it is confirmed by FCI. |
| `docs/customize-weighing-station.html` | Present | 3-screen mockup (Select batch, Weigh, Confirm & print). Data and logic are hard-coded; about 15 question pins. |
| `docs/Project Requirement.pdf` | Present | Assignment and acceptance bar. Adds "target achieved", "authorized exception", job summary, configurable thresholds. |
| `Workbook for claude.md` | Local only | Process rules. |
| Original product brief (Q1-Q41) | **MISSING** | Not in repository. Proceeding without it. |
| `addendum.md` | **MISSING** | Not in repository. |
| `weighing-flow-diagrams.md` | **MISSING** | Not in repository. |

Source tags used below: **PDF** (Project Requirement.pdf), **BRD** (brief.md ids), **MK** (mockup), **D-n** (decision recorded at Requirements Checkpoint 1).

## Business Goals

| Goal | Success Metric | Priority |
|------|----------------|----------|
| Guide the operator through every chemical in a batch | A batch completes end to end through the UI against the Dummy APIs | Must |
| Prevent out-of-tolerance weights being recorded as successful | Confirm impossible outside range without an authorized exception | Must |
| Choose the scale automatically | No manual scale decision in the normal workflow | Must |
| Make every confirmed weighing traceable | Each record has job, chemical, target, actual, scale, result, timestamp, operator, lot | Must |
| Write consumption back to the production system | Completed batch posts consumption to the Dummy OrgaTEX | Must |
| Provide a weighing ticket | Ticket produced through the Dummy Printer on completion | Must |
| Keep integration boundaries replaceable | Real systems replace the dummies with no business-logic change | Must |
| Make progress and exceptions visible | Progress, current item and failure states are visible | Should |

Baselines for BRD business objectives (shade failure rate, time per batch) are unknown (A-14) and not claimed.

## Decisions Recorded at Requirements Checkpoint 1

| ID | Decision | Applies to |
|----|----------|-----------|
| D-1 | All quantities are integer milligrams internally. On screen, **always kg**. Decimal places follow each scale's resolution (Precision Scale 4 decimals = 0.1 g, Heavy-Duty Scale 3 decimals = 1 g). Scales are named **Precision Scale** and **Heavy-Duty Scale**; capacities (3 kg, 32 kg) are configurable data. | FR-06, FR-17, FR-47 |
| D-2 | Scale selection uses the **net target only**: target <= 3.000 kg selects Precision, above selects Heavy-Duty. Scale capacity is assumed to apply to net material (see A-4). Threshold and capacities are configurable. | FR-11, FR-47 |
| D-3 | Tolerance is the **value supplied by the recipe per component**; if absent, a **configurable default per scale** (percentage with an absolute minimum) applies. Range is symmetric and **inclusive** at both ends. | FR-19 |
| D-4 | Rule results are **UNDER / ACCEPTABLE / OVER**. Two visual hints on top: **Target achieved** (within one scale resolution step of target) and **Approaching** (amber, below the range within a configurable percentage of target). Only the three results gate confirmation. | FR-20, FR-21 |
| D-5 | **Free component choice**; the next pending component in recipe order is highlighted as suggested. | FR-07 |
| D-6 | The queue lists **all** batches; only **RELEASED** and **WEIGHING** (resume) can be selected; others are shown disabled with a reason. | FR-01, FR-02 |
| D-7 | An out-of-tolerance weighing can be confirmed only through a **supervisor override**: fresh supervisor PIN plus mandatory reason; result **OVERRIDDEN**. | FR-26 |
| D-8 | If OrgaTEX is unreachable at completion: the batch **completes locally**, write-back is **PENDING**, with a **retry** that is **idempotent**. | FR-34 |
| D-9 | The Dummy Scanner supports four scan types: **batch card, dyestuff barcode, operator badge, container tag**. | FR-03, FR-08, FR-10, FR-41 |
| D-10 | **Lot and container are proposed by the system and confirmed by the operator** on screen; a container tag scan may select a different container. | FR-09, FR-10 |
| D-11 | Extra capabilities **in**: ticket reprint (marked REPRINT), resume interrupted batch, scale calibration status, supervisor progress view and period reports. Deferred: full offline queue, multi-language UI, History screen, audit export. | FR-13, FR-37, FR-44 to FR-46 |
| D-12 | **Review** of completed batches: WEIGHED batches stay in the queue and open the Confirm & Print summary read-only. | FR-32 |
| D-13 | **Overshoot policy is not decided here.** Over-tolerance is blocked from normal confirmation; compensation/recalculation or other recovery is decided at workbook Step 24. | FR-28 |

## Functional Requirements

Priority: Must / Should / Could. Every acceptance criterion is binary (pass/fail).

### Batch queue and selection

### FR-01: Batch queue
- **Description**: The queue screen retrieves batches from the Dummy OrgaTEX (`GET /api/batches`) and lists, for each: batch id, production order reference, machine, fabric/item, shade, component count, scheduled processing information, associated recipe reference and processing status. (PDF §4.1; MK screen 1; D-6)
- **Acceptance Criteria**: (1) All four seed batches (B-24187, B-24188, B-24190, B-24191) are displayed with every listed field. (2) No batch data is defined in UI code; with the API unavailable the list is empty with an error, not a stale default. (3) The list updates after a status change without reloading.
- **Priority**: Must
- **Related Stories**: TBD

### FR-02: Batch eligibility
- **Description**: Only batches with status RELEASED or WEIGHING can be selected. QUEUED, WEIGHED and CANCELLED are shown but selectable only as noted (WEIGHED opens read-only review, FR-32). Disabled rows show the reason. (PDF §6 step 1; BRD FR-03; D-6)
- **Acceptance Criteria**: (1) Selecting a QUEUED batch starts no weighing and shows "Not released". (2) The server also rejects starting a non-eligible batch (`409`). (3) The seed data contains at least two RELEASED batches and at least one QUEUED batch.
- **Priority**: Must
- **Related Stories**: TBD

### FR-03: Select a batch
- **Description**: The operator selects a batch by touching its row or by scanning its batch card. The selected batch and its recipe stay associated for the whole weighing process. (PDF §6 step 2; BRD BR-02, FR-02; D-9)
- **Acceptance Criteria**: (1) Touch and scan select the same batch. (2) Scanning an unknown batch id shows an error and changes nothing. (3) Scanning a non-eligible batch shows the reason (FR-02). (4) The batch id stays visible in the top bar throughout.
- **Priority**: Must
- **Related Stories**: TBD

### FR-04: Batch context
- **Description**: While weighing, a header shows batch id, order, machine, shade and the signed-in operator. (MK top bar)
- **Acceptance Criteria**: Header values match the selected batch's API data and the signed-in operator on every screen.
- **Priority**: Must
- **Related Stories**: TBD

### Recipe

### FR-05: Recipe loading
- **Description**: On selection the app retrieves the recipe (`GET /api/batches/:batchId/recipe`) and its component list, each with chemical id, name, required quantity, unit and tolerance if provided. (PDF §4.2, §6 step 2; BRD FR-05)
- **Acceptance Criteria**: (1) The recipe for B-24187 loads with its five components. (2) Recipe displayed within 3 seconds of selection against the running dummy (NFR-02). (3) A recipe failure shows an error and blocks weighing; no partial list.
- **Priority**: Must
- **Related Stories**: TBD

### FR-06: Recipe list
- **Description**: The recipe rail lists every component with chemical name, code, required quantity in kg, selected scale and current status: PENDING, ACTIVE, WEIGHED or OVERRIDDEN (weighed by exception). Weighed components show the actual quantity. Quantities use the decimals of D-1. (PDF §6 step 3; MK rail; D-1)
- **Acceptance Criteria**: (1) All five B-24187 components are listed with scale and status. (2) The heading reads "n of N components weighed" and updates on each confirmation. (3) Completed, current and outstanding components are visually distinct.
- **Priority**: Must
- **Related Stories**: TBD

### Component selection and identification

### FR-07: Select a chemical
- **Description**: The operator selects any PENDING component. The next pending one in recipe order is highlighted as suggested. Selecting another component resets the live measurement state for the new one. WEIGHED components cannot be reselected. (PDF §6 step 4; BRD FR-06; D-5)
- **Acceptance Criteria**: (1) Any pending component can be chosen in any order. (2) Exactly one component is ACTIVE at a time. (3) Selecting a WEIGHED component does nothing. (4) The suggested component is marked.
- **Priority**: Must
- **Related Stories**: TBD

### FR-08: Dyestuff identity verification
- **Description**: Before weighing starts, the operator scans the dyestuff barcode. It must match the active component. (BRD BR-10, FR-09; D-9)
- **Acceptance Criteria**: (1) A matching scan marks identity VERIFIED and enables weighing. (2) A scan of a different chemical shows a mismatch error and keeps confirmation blocked. (3) Confirmation is impossible while identity is unverified.
- **Priority**: Must
- **Related Stories**: TBD

### FR-09: Dyestuff lot
- **Description**: The system proposes the lot for the active dyestuff; the operator confirms it on screen. The confirmed lot is recorded. (BRD FR-10, BR-11; D-10)
- **Acceptance Criteria**: (1) The proposed lot is shown (e.g. 2026-0387 for Yellow RGB). (2) Confirmation is blocked until the lot is confirmed. (3) The lot is stored in the weighing record.
- **Priority**: Must
- **Related Stories**: TBD

### FR-10: Container and tare
- **Description**: The system proposes a container (from a container master) with its known tare; the operator confirms it, or scans a container tag to select a different container. The tare is applied so readings are net material. The container id and tare are recorded. (BRD FR-11; MK header "CONTAINER C-12, TARE 214 g"; D-10)
- **Acceptance Criteria**: (1) Container id and tare are displayed. (2) A scanned container tag replaces the proposal. (3) An unknown or out-of-service container is rejected. (4) Container id and tare are in the weighing record.
- **Priority**: Must
- **Related Stories**: TBD

### Scale selection and live weight

### FR-11: Automatic scale selection
- **Description**: For the active component the app selects the scale from the required quantity: up to and including 3.000 kg uses the Precision Scale, above uses the Heavy-Duty Scale. The selection is shown as "Scale selected: ... (automatic)". The operator makes no scale choice in the normal workflow. (PDF §5.3, §6 step 4; BRD BR-05, FR-07; D-2)
- **Acceptance Criteria**: (1) 1.500 kg selects Precision; 5.000 kg selects Heavy-Duty. (2) Exactly 3.000 kg selects Precision; 3.001 kg selects Heavy-Duty. (3) Yellow RGB (0.0940 kg) selects Precision; Sodium Sulphate (24.000 kg) selects Heavy-Duty. (4) The scale is shown in the recipe list and on the weighing screen.
- **Priority**: Must
- **Related Stories**: TBD

### FR-12: Scale-specific evaluation
- **Description**: The comparison uses the precision, resolution and tolerance rules of the selected scale and chemical. (PDF §6 step 6, §7)
- **Acceptance Criteria**: The same weight evaluates differently when a different scale resolution or tolerance applies, shown by unit tests with two scale configurations.
- **Priority**: Must
- **Related Stories**: TBD

### FR-13: Scale calibration status
- **Description**: Each Dummy Scale reports a calibration due date. A scale past due is shown as out of calibration and weighing on it is blocked. (BRD FR-12, BR-24, AC-14; D-11)
- **Acceptance Criteria**: (1) The status strip shows each scale's state. (2) With a scale set past due, confirmation for components on that scale is blocked with a clear message. (3) Other scale remains usable.
- **Priority**: Should
- **Related Stories**: TBD

### FR-14: No manual scale choice
- **Description**: In the normal workflow the operator cannot choose or change the scale; the automatic selection of FR-11 is final. Supervisor-authorised manual reselection (BRD FR-08) is **deferred** and not part of this build. (PDF §5.3; BRD FR-08, deferred)
- **Acceptance Criteria**: The weighing screen has no control that changes the scale for a component, and the server rejects any request that supplies a different scale than the rule selects.
- **Priority**: Must
- **Related Stories**: TBD

### FR-15: Live weight
- **Description**: The weighing screen displays the live net weight received from the selected scale API (`GET /api/scales/:scaleId/weight`), updating as new readings arrive. (PDF §6 step 5; BRD FR-13, A-05)
- **Acceptance Criteria**: (1) The displayed weight changes as the dummy scale's value changes. (2) Each displayed value is no more than 200 ms behind the latest reading (NFR-01). (3) Only the selected scale's reading is used.
- **Priority**: Must
- **Related Stories**: TBD

### FR-16: Reading stability
- **Description**: A reading carries a stable/settling flag, and Confirm requires a stable reading. (BRD IR-11; assumption A-5)
- **Acceptance Criteria**: (1) A settling reading shows "settling" and keeps Confirm disabled. (2) Confirm enables only after the reading is stable and ACCEPTABLE.
- **Priority**: Should
- **Related Stories**: TBD

### FR-17: Weighing display
- **Description**: The screen shows weighed-now, still-to-weigh (never negative), target, the tolerance range as minimum and maximum, and a progress bar with the acceptable band and a target marker. The target and the acceptable range are shown as distinct values. (PDF §7, §8; MK weighing screen)
- **Acceptance Criteria**: (1) For Yellow RGB the screen shows target 0.0940 kg and range 0.0935 - 0.0945 kg. (2) Still-to-weigh is 0 once the target is exceeded. (3) The bar marks both the band and the target.
- **Priority**: Must
- **Related Stories**: TBD

### FR-18: Re-tare
- **Description**: A Re-tare action asks the selected scale to tare (`POST /api/scales/:scaleId/tare`) and resets the live measurement for the active component. (MK; workbook Step 16, Step 30)
- **Acceptance Criteria**: After Re-tare the displayed net weight returns to zero and the status returns to UNDER.
- **Priority**: Must
- **Related Stories**: TBD

### Tolerance and classification

### FR-19: Acceptable range
- **Description**: For each component the minimum and maximum acceptable weights are target minus and plus tolerance, inclusive. The tolerance is the recipe-supplied value, else the configurable default for the selected scale (a percentage with an absolute minimum). Tolerance and range are snapshotted onto the weighing record. (PDF §7; BRD A-07, TOLERANCE_RULE; D-3)
- **Acceptance Criteria**: (1) Target 1.000 kg with +/-0.010 kg gives 0.990 - 1.010 kg. (2) A component without a recipe tolerance uses the configured default. (3) Changing the default changes the next evaluation with no code change.
- **Priority**: Must
- **Related Stories**: TBD

### FR-20: Classification
- **Description**: The measured weight is classified: below the minimum is **UNDER**, from the minimum to the maximum inclusive is **ACCEPTABLE**, above the maximum is **OVER**. Evaluation is continuous as the weight changes. (PDF §6 step 6, §7; D-4)
- **Acceptance Criteria**: (1) For Yellow RGB (94.0 g, +/-0.5 g): 93.4 g UNDER, 93.5 g ACCEPTABLE, 94.0 g ACCEPTABLE, 94.5 g ACCEPTABLE, 94.6 g OVER. (2) For the PDF example (1.000 kg, +/-0.010 kg): 0.980 UNDER, 0.995 ACCEPTABLE, 1.000 ACCEPTABLE, 1.008 ACCEPTABLE, 1.020 OVER. (3) Integer-milligram arithmetic only.
- **Priority**: Must
- **Related Stories**: TBD

### FR-21: Visual hints
- **Description**: "Target achieved" shows when the weight is within one resolution step of the scale of the target. "Approaching" shows (amber) while UNDER and at or above target multiplied by (1 minus a configurable percentage, default 10%). Hints never change the three results. (PDF §7; MK near zone; D-4)
- **Acceptance Criteria**: (1) 1.000 kg on a 0.0001 kg-resolution scale shows "Target achieved". (2) A weight at 91% of target shows "Approaching" while still UNDER. (3) Confirm availability depends only on the three results.
- **Priority**: Should
- **Related Stories**: TBD

### FR-22: Status messages
- **Description**: UNDER shows that more chemical is required and how much remains. ACCEPTABLE shows that the requirement is satisfied and prompts the operator to confirm. OVER shows a warning that the quantity is excessive and the surplus. (PDF §6 step 6; MK status line)
- **Acceptance Criteria**: Each result shows its own message, and the next action is always visible.
- **Priority**: Must
- **Related Stories**: TBD

### FR-23: Visual indicators
- **Description**: UNDER, ACCEPTABLE and OVER are shown with clearly different colours **and** text labels or icons, so colour is never the only cue. The weight readout is legible at 1.5 m. (PDF §8; BRD NFR-08)
- **Acceptance Criteria**: All three states are distinguishable in greyscale. The readout is at least the mockup's size (52 px at the reference layout).
- **Priority**: Must
- **Related Stories**: TBD

### Confirmation

### FR-24: Confirm gating
- **Description**: Confirm is enabled only when all hold: result ACCEPTABLE, reading stable (FR-16), dyestuff identity verified (FR-08), lot confirmed (FR-09), container confirmed (FR-10), selected scale connected and in calibration (FR-13, FR-38). The server rechecks and rejects an invalid confirmation. (PDF §6 step 7; BRD FR-18)
- **Acceptance Criteria**: (1) Confirm is disabled in UNDER and OVER. (2) A direct API confirmation of 94.6 g for Yellow RGB is rejected with `WEIGHT_OUT_OF_TOLERANCE`. (3) With the scale disconnected Confirm is disabled.
- **Priority**: Must
- **Related Stories**: TBD

### FR-25: Weighing record
- **Description**: Confirming creates an immutable weighing record: batch, recipe, chemical id and name, target, actual, tolerance minimum and maximum (snapshot), scale, result, lot, container and tare, operator, and confirmation timestamp. The component becomes WEIGHED. (PDF §6 step 7, §10; BRD BR-11, DR-02)
- **Acceptance Criteria**: (1) Every listed field is stored. (2) The record exists before the UI shows the component as WEIGHED. (3) A second confirmation of the same component creates no second record. (4) No update or delete of a confirmed record is possible; a correction is a new record referencing the original.
- **Priority**: Must
- **Related Stories**: TBD

### FR-26: Supervisor override
- **Description**: An UNDER or OVER weight can be confirmed only by a supervisor override: the supervisor enters a fresh PIN and a mandatory reason. The record result is OVERRIDDEN with the supervisor, reason and time, and the override appears in the completion summary and ticket. (PDF §6 step 7; BRD BR-07, BR-13, FR-23, AC-06; D-7)
- **Acceptance Criteria**: (1) An operator PIN is rejected. (2) An empty reason is rejected. (3) A valid supervisor PIN and reason confirm the weight and produce an OVERRIDDEN record. (4) An audit event OVERRIDE is stored. (5) An unsuccessful attempt is never recorded as ACCEPTABLE.
- **Priority**: Must
- **Related Stories**: TBD

### FR-27: Quit a component
- **Description**: Quit abandons the current attempt on the active component. No weighing record is created, and the component stays PENDING. The abandon is logged as an audit event. (MK Quit; BRD FR-19)
- **Acceptance Criteria**: After Quit the component is PENDING, the measurement is reset, no record exists, and an ABANDON audit event exists.
- **Priority**: Must
- **Related Stories**: TBD

### Overshoot

### FR-28: Overshoot handling
- **Description**: When the weight is OVER, the screen shows the surplus (kg and percent of target), blocks normal confirmation, and offers: Re-tare, Quit (re-weigh) and Supervisor override. **Any further recovery behaviour, in particular recalculating the remaining components, is not defined here** and is decided at workbook Step 24. (PDF §6 step 6; MK surplus panel; D-13)
- **Acceptance Criteria**: (1) For Yellow RGB at 96.4 g the surplus +2.4 g (+2.55%) is shown, with Confirm disabled. (2) No remaining component's target changes automatically. (3) The surplus values are computed from the live weight, not fixed text.
- **Priority**: Must
- **Related Stories**: TBD

### Progression and completion

### FR-29: Progress
- **Description**: The interface shows completed items, the current item and outstanding items, and the overall progress (n of N). (PDF §6 step 8, §8)
- **Acceptance Criteria**: After each confirmation the counts and item states update; the operator can always see what to do next.
- **Priority**: Must
- **Related Stories**: TBD

### FR-30: Batch completion
- **Description**: When every component is WEIGHED (including overridden), the weighing session is COMPLETED and the batch status becomes WEIGHED. A batch with any PENDING or ACTIVE component cannot be completed. (PDF §6 step 9; workbook Step 23)
- **Acceptance Criteria**: (1) After the fifth confirmation the completion screen appears. (2) Completing with four of five components weighed is impossible (UI and API). (3) The batch status shows WEIGHED in the queue.
- **Priority**: Must
- **Related Stories**: TBD

### FR-31: Completion summary
- **Description**: The summary shows components weighed (n of N), whether all were within tolerance, total dispensed, elapsed time, operator, the required quantity, actual quantity and final status per component, any overrides, and the OrgaTEX write-back status. (PDF §6 step 9; MK screen 3)
- **Acceptance Criteria**: All fields shown are derived from stored records; for B-24187 the five components show their required and actual quantities and statuses.
- **Priority**: Must
- **Related Stories**: TBD

### FR-32: Review completed batches
- **Description**: WEIGHED batches stay in the queue and open the same summary read-only, including the records for the job. (PDF §6 step 9, §10; D-12)
- **Acceptance Criteria**: (1) Selecting a WEIGHED batch shows its stored summary. (2) No weighing action is possible there. (3) The record survives a restart of the application.
- **Priority**: Must
- **Related Stories**: TBD

### Integrations

### FR-33: OrgaTEX write-back and status
- **Description**: On completion the app posts the actual consumption per component (`POST /api/batches/:batchId/consumption`) to the Dummy OrgaTEX and shows "Written to OrgaTEX: CONFIRMED hh:mm:ss". The batch status is advanced to WEIGHING when weighing starts and to WEIGHED on completion. The posting is idempotent. (PDF §10; BRD BR-12, FR-26, IR-05, IR-06, IR-08)
- **Acceptance Criteria**: (1) The dummy stores one consumption record for B-24187 with five components. (2) A repeated posting of the same completion does not create a second record. (3) The UI shows CONFIRMED only after the dummy returns success.
- **Priority**: Must
- **Related Stories**: TBD

### FR-34: OrgaTEX unavailable
- **Description**: If the Dummy OrgaTEX is unreachable when the batch completes, the batch still completes locally, the write-back is PENDING with a visible Retry, and a retry never double-posts. PENDING is visible on the summary and queue. (D-8; BRD IR-08, IR-09)
- **Acceptance Criteria**: (1) With OrgaTEX down, completion succeeds and shows PENDING. (2) After OrgaTEX returns, Retry posts once and shows CONFIRMED. (3) The failure is logged with enough detail to diagnose.
- **Priority**: Must
- **Related Stories**: TBD

### FR-35: Ticket generation
- **Description**: On completion the app generates a weighing ticket through the Dummy Printer (`POST /api/tickets`) and shows it. The ticket carries batch, order, machine, shade, date, operator, each component's target and actual, an overall status line (including any override), and a barcode of the batch id. (PDF §6; MK screen 3; BRD FR-27)
- **Acceptance Criteria**: (1) The ticket for B-24187 lists all five components with target and actual. (2) A batch containing an override is not labelled "ALL WITHIN TOLERANCE". (3) The printer response is stored with the batch. Label content is invented for training.
- **Priority**: Must
- **Related Stories**: TBD

### FR-36: Printer unavailable
- **Description**: If the Dummy Printer is unavailable, batch completion is not blocked, the failure is shown, and printing can be retried. (workbook Step 30)
- **Acceptance Criteria**: With the printer down the batch is still WEIGHED; Print can be retried successfully later.
- **Priority**: Must
- **Related Stories**: TBD

### FR-37: Ticket reprint
- **Description**: A ticket can be reprinted; the reprint is clearly marked REPRINT and logged as an audit event. (BRD FR-28; D-11)
- **Acceptance Criteria**: A reprinted ticket carries "REPRINT", and a REPRINT audit event is stored.
- **Priority**: Should
- **Related Stories**: TBD

### Devices

### FR-38: Scale unavailable
- **Description**: If the selected scale is unreachable or disconnected, the UI shows that state within 2 seconds and blocks confirmation; it never keeps showing a stale weight as live. Normal operation resumes when the scale returns. (BRD IR-13; error-handling standard)
- **Acceptance Criteria**: (1) With the scale disconnected the live value is replaced by "Scale unavailable" and Confirm is disabled. (2) After reconnect the live value resumes. (3) A confirmation sent during the outage is rejected by the server.
- **Priority**: Must
- **Related Stories**: TBD

### FR-39: Scanner events
- **Description**: The Dummy Scanner delivers the four scan types (batch card, dyestuff barcode, operator badge, container tag) to the app. An invalid or unreadable scan shows an error and changes nothing. (D-9)
- **Acceptance Criteria**: Each of the four scan types triggers its action (FR-03, FR-08, FR-10, FR-41); an unknown code produces an error message only.
- **Priority**: Must
- **Related Stories**: TBD

### FR-40: Device status
- **Description**: A status strip shows the state of both scales, the scanner, the printer and the OrgaTEX link, with last-linked time and a clock. (MK status strip; BRD IR-18)
- **Acceptance Criteria**: Disabling any dummy device changes its indicator within 5 seconds.
- **Priority**: Should
- **Related Stories**: TBD

### Operators and supervisors

### FR-41: Operator identification
- **Description**: An operator signs in by scanning a badge and entering a PIN; the operator is recorded on every weighing record and shown in the header. Roles are OPERATOR and SUPERVISOR. (BRD BR-19, FR-34; D-9; auth standard)
- **Acceptance Criteria**: (1) No weighing is possible without a signed-in operator. (2) A wrong PIN is rejected. (3) The operator id is in every record.
- **Priority**: Must
- **Related Stories**: TBD

### FR-42: Privileged actions
- **Description**: Overrides require a supervisor PIN entered at the time of the action (FR-26). Only SUPERVISOR users can view supervisor screens (FR-45, FR-46). (BRD FR-35)
- **Acceptance Criteria**: An OPERATOR session cannot open the supervisor views or authorise an override.
- **Priority**: Must
- **Related Stories**: TBD

### FR-43: Audit trail
- **Description**: Privileged and exceptional actions are stored as audit events (OVERRIDE, ABANDON, REPRINT, calibration block), each with actor and detail, immutable. (BRD FR-36, NFR-13)
- **Acceptance Criteria**: Each action in FR-26, FR-27 and FR-37 produces one audit event; events cannot be changed or deleted.
- **Priority**: Must
- **Related Stories**: TBD

### Extra capabilities selected (D-11)

### FR-44: Resume an interrupted batch
- **Description**: If the app is closed or reloaded mid-batch, reopening the WEIGHING batch continues with confirmed components kept and the in-progress component restarted. (BRD NFR-06; D-11)
- **Acceptance Criteria**: After a reload, confirmed components remain WEIGHED, the active component is PENDING or ACTIVE again with no loss, and no duplicate record is created.
- **Priority**: Should
- **Related Stories**: TBD

### FR-45: Supervisor progress view
- **Description**: A supervisor can see, read-only, the batches in progress and completed, with per-component progress, without being at the station. (BRD BR-22; D-11)
- **Acceptance Criteria**: A SUPERVISOR session lists WEIGHING and WEIGHED batches with n of N progress and write-back status; an OPERATOR session cannot open it.
- **Priority**: Should
- **Related Stories**: TBD

### FR-46: Period report
- **Description**: A supervisor can report, for a chosen date range, tolerance failures and overrides: count and list with batch, chemical, operator, supervisor and reason. (BRD BR-23; D-11)
- **Acceptance Criteria**: For a range containing one override, the report lists exactly that override with its reason and authorizer.
- **Priority**: Should
- **Related Stories**: TBD

### Configuration

### FR-47: Configurable rules
- **Description**: The scale threshold (3 kg), scale definitions (name, capacity, resolution, calibration due), default tolerance per scale, and the "approaching" percentage are configuration data, changeable without a code change or redeployment. (PDF §5.3, §6 step 6; BRD NFR-14; D-1 to D-4)
- **Acceptance Criteria**: Changing the threshold to 4 kg in configuration makes a 3.500 kg target use the Precision Scale on the next evaluation, with no code change.
- **Priority**: Must
- **Related Stories**: TBD

## Training-Only Dummy Behaviour

These exist only because the real systems are unavailable. Their contracts are **training contracts, not claims about the real systems.** The UI and business logic reach them only through adapter interfaces.

| ID | Dummy | Behaviour |
|----|-------|-----------|
| DUM-1 | OrgaTEX | `GET /api/batches`, `GET /api/batches/:batchId`, `GET /api/batches/:batchId/recipe`, `POST /api/batches/:batchId/consumption` (idempotent), plus a status update (contract defined at Units). Seed: B-24187 / SO-9931 / JET-04 / Teal 4C with five components (Blue RSPL 1.2400 kg +/-0.0060, Red RB 0.3860 +/-0.0020, Yellow RGB 0.0940 +/-0.0005, Sodium Sulphate 24.000 +/-0.120, Soda Ash 9.600 +/-0.048); B-24188, B-24190, B-24191 from the mockup. Statuses include at least two RELEASED and one QUEUED. |
| DUM-2 | Scales | Two scales: Precision (3 kg, 0.1 g resolution) and Heavy-Duty (32 kg, 1 g resolution). `GET /api/scales`, `/status`, `/weight`, `POST /tare`. Readings carry a stable flag. The simulator supports: gradual increase toward target, stalling below the range, entering the range, exceeding the range, and values appropriate to each scale's resolution. Drive controls (dispense, overshoot, reset) belong to the simulator, not the UI. |
| DUM-3 | Scanner | Delivers the four scan types. A simulator control triggers scans. Its endpoints are not specified by the workbook and are defined at Units. |
| DUM-4 | Printer | `POST /api/tickets` returns the rendered ticket and a print status. |
| DUM-5 | Fault injection | Each dummy can be made unavailable (and the Precision Scale calibration set past due) to demonstrate FR-13, FR-34, FR-36, FR-38. |
| DUM-6 | Boundary | No scenario data is embedded in UI code. Replacing a dummy with a real integration does not change business logic. |

## Non-Functional Requirements

| ID | Category | Requirement | Metric / Target |
|----|----------|-------------|-----------------|
| NFR-01 | Responsiveness | Displayed weight lags the scale reading | <= 200 ms (assumes 10 readings/s; A-5) |
| NFR-02 | Responsiveness | Batch selection to recipe displayed | <= 3 s against the running dummy |
| NFR-03 | Accuracy | Quantities and tolerance maths use integer milligrams, never floating point | Zero floating-point quantity operations |
| NFR-04 | Correctness | Classification at the tolerance boundaries | 100% statement and branch coverage on shared and domain logic; boundary cases tested |
| NFR-05 | Integrity | Confirmed weighing records are immutable; corrections are new records | No update/delete path exists |
| NFR-06 | Durability | A confirmed weighing is persisted before the UI reports it | Verified by an integration test |
| NFR-07 | Usability | Operable on a touchscreen with gloves | Touch targets at least 15 mm; primary actions one touch |
| NFR-08 | Usability | Weight readable at 1.5 m; states not colour-only | Readout size per FR-23 |
| NFR-09 | Security | PINs stored hashed; session tokens short-lived; privileged actions require supervisor authentication | No PIN or token in logs |
| NFR-10 | Auditability | Audit events are immutable and queryable | FR-43 |
| NFR-11 | Maintainability | Scale, tolerance and threshold rules changeable without redeployment | FR-47 |
| NFR-12 | Integration | Mock services separate from business logic; replaceable by real integrations | DUM-6; adapter interfaces; no scenario data in UI |
| NFR-13 | Localisation | UI text is English only but externalised for later translation | No string literals in logic |
| NFR-14 | Testability | Business logic developed test-first; end-to-end five-component flow automated | Coding standards; workbook Step 29 |
| NFR-15 | Observability | Structured logs; integration failures diagnosable | Logging standard |

## Constraints

### Technical Constraints
**Project-wide standards**: `memory-bank/standards/` (tech-stack, data-stack, coding-standards).

**Intent-specific constraints**:
- Real OrgaTEX, scales, scanner and printer are not available; Dummy APIs are used.
- Training API contracts are not claims about real interfaces.
- The UI obtains batches, recipes, weights, consumption and tickets through APIs only.
- Scale threshold, scale assignments and tolerance rules are configurable data.

### Business Constraints
- No control of dispensing equipment (BRD C-03).
- Recipes remain owned by the production system and are read-only to the station (BRD C-01, BR-04).
- Operators may have limited computer literacy and wear gloves (BRD C-04, C-05).

### Out of Scope
Machine control, automated transport, liquid dosing, recipe authoring, replacing OrgaTEX, colour matching, procurement, machine-side control; full offline queue with automatic sync, multi-language UI, a History screen, and audit export (deferred, D-11).

## Assumptions

| ID | Assumption | Risk if Invalid | Mitigation |
|----|------------|-----------------|------------|
| A-1 | OrgaTEX offers batch, recipe, tolerance data and accepts consumption write-back (BRD A-01, A-02) | Severe | Dummy APIs behind an adapter; no real contract invented |
| A-2 | Scales stream readings continuously (>= 10/s) (BRD A-05) | Severe | Model the dummy as a stream; keep the reading source behind an interface |
| A-3 | Kg display decimals follow scale resolution (Precision 4, Heavy-Duty 3) (derived from D-1) | Low | Configurable per scale |
| A-4 | Scale capacity applies to net material (container tare not counted) (D-2) | Moderate. 2.800 kg plus a 0.214 kg container would exceed a 3 kg scale | Recorded limitation; revisit if FCI's rule differs |
| A-5 | Scale readings carry a stable/settling flag (BRD IR-11) | Moderate | If absent, FR-16 is dropped |
| A-6 | One container is used per component (as shown in the mockup) | Low | Container master is data; changeable |
| A-7 | Mockup values (Teal 4C batch, five components, tolerances, lots, containers) are used as seed data | Low | Training data only |
| A-8 | Tolerance defaults per scale are placeholders chosen for the demo (about 0.5%, from the mockup) | Low | Configurable |
| A-9 | The operator signs in once per session; shifts are not modelled | Low | See UQ-8 |
| A-10 | Today's process is paper-based (BRD A-13) | High for the business case only | Not needed for the training build |

## Unresolved Questions

Carried forward; not answered by this document.

| ID | Question | Owner | Resolution |
|----|----------|-------|-----------|
| UQ-1 | **Overshoot policy**: recalculate remaining components (proportional compensation), display the excess only, or require discard and re-weigh? What happens when an overdose cannot be compensated? (Mockup Q25/Q26) | Product owner | Workbook Step 24 |
| UQ-2 | What can the real OrgaTEX provide and accept (Q6-Q13)? | FCI / SETEX | Open; dummies used |
| UQ-3 | Real scales: make, model, protocol, streaming vs stabilised, auto-selection boundary (Q15, Q16) | FCI | Open |
| UQ-4 | Real tolerance rules: who sets them, per dyestuff or per band (Q24) | FCI production | Open |
| UQ-5 | Real label and printer details (Q18) | FCI | Open; ticket content invented |
| UQ-6 | Real lot capture and container semantics (Q28, Q29) | FCI | Open; D-10 is a training choice |
| UQ-7 | Behaviour when the scanner is unavailable for dyestuff identity: block, or allow supervisor-attested manual confirmation? | Product owner | Open |
| UQ-8 | Operator login rules: shift handover, session timeout, PIN lockout (Q37) | FCI | Open |
| UQ-9 | Exact status-update endpoint and scanner endpoints for the training contracts | Product owner | Defined at Units |
| UQ-10 | What happens to a partially weighed batch that is cancelled or abandoned at batch level | Product owner | Open |
| UQ-11 | Who may reprint tickets; retention period of weighing records (BRD DR-01 proposes 5 years) | FCI | Open |
| UQ-12 | The rest of the original brief's questions (Q1-Q41) | Unknown | Not recoverable without the missing documents |
| UQ-13 | Interface language (Q35): English assumed | FCI | Open |

## Requirement Quality Checklist

- [x] All requirements are testable (measurable, not vague)
- [x] Acceptance criteria are binary
- [x] NFRs have specific metrics
- [x] Dependencies identified (Dummy APIs, standards)
- [x] Constraints documented
- [x] Assumptions stated and risks assessed
