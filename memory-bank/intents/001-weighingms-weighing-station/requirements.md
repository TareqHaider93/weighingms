---
intent: 001-weighingms-weighing-station
phase: inception
status: draft
created: 2026-12-01T12:19:08Z
updated: 2026-12-01T12:19:08Z
---

# Requirements: WeighingMS Weighing Station

> **Status of this document: INTENT (Checkpoint 1, workbook Step 6).** It records the goal, scope, sources and unknowns. Detailed functional and non-functional requirements are deliberately **not** written yet. They are elaborated in Step 7 after this Intent is approved.

## Intent Overview

WeighingMS is an assisted dyestuff / chemical weighing station for the dyeing department of an RMG (ready-made garments) factory. An operator selects a dyeing batch released by the production system (OrgaTEX), receives its recipe, and is guided through weighing each chemical against its target on the automatically selected scale. The system shows the live weight, classifies it as underweight, within range or overweight against an explicit tolerance, lets the operator confirm only a valid result, records every confirmed weighing for traceability, writes the actual consumption back to the production system, and prints a weighing ticket.

It is a **precision-weighing management system, not an automated dispensing system.** Operators still handle and dispense the chemicals by hand; the application guides and monitors the weighing (PDF §1; BRD §2, C-03).

**Delivery model for this build:** the real OrgaTEX, weighing scales, barcode scanner and ticket printer are not available. The product is built and demonstrated against **Dummy APIs** for each of the four (OrgaTEX, scales, scanner, printer). They are part of the product, not hard-coded UI data. The UI must consume them over HTTP, behind clear integration boundaries so that real systems can replace them later.

**Primary user:** the weighing operator. **Secondary:** the dyehouse supervisor (override authority, progress), lab/QA (weighed-vs-recipe record), store/inventory (actual consumption), FCI IT.

**Business problem (BRD §2, assumed A-13):** today's weighing step is manual and unrecorded. When a batch fails shade approval, nothing distinguishes a bad recipe from a bad weighing, so the cause cannot be attributed and the error recurs.

**Desired outcome (PDF §12):** a complete, working end-to-end demonstration. A user selects a dyeing batch, reviews its recipe, weighs each chemical on the automatically selected scale, observes the measured weight, understands whether it is acceptable, confirms the result, and completes the batch, with a record, a write-back to the production system and a ticket.

**Acceptance principle (PDF §12):** the complete workflow working end to end matters more than the screens resembling the mockup. The UI must still reproduce the functional experience of the supplied mockup.

## Source Artifacts

| Source | Status | Role | Notes |
|--------|--------|------|-------|
| `docs/brief.md` | Present | Business intent and rules | The workbook calls it the "Product Brief", but it is actually **Business Requirements Document v1.1 (draft)** for client FCI and OrgaTEX. It states it was derived from three other documents (below) and assumes answers to 41 open questions (assumptions A-01 to A-15). **Nothing in it is confirmed by FCI.** |
| `docs/customize-weighing-station.html` | Present | Intended visual experience and interaction | Clickable mockup, 3 screens: 1 Select batch, 2 Weigh, 3 Confirm & print. Data and logic are hard-coded in its JavaScript. It carries about 15 numbered question pins that the build must not silently answer. |
| `docs/Project Requirement.pdf` | Present | Assignment and acceptance bar | A third source beyond the two the workbook names. It adds rules the other two lack (a "Target achieved" result, "explicit, authorized exception", completed-job summary, configurable scale thresholds). |
| `Workbook for claude.md` | Present, local only (not committed) | Process rules | Defines the AI-DLC steps and checkpoints, not product content. |
| Original product brief (with open questions Q1-Q41) | **MISSING** | Source of the BRD | Not in the repository. Decision: proceed without it; revise if found. |
| `addendum.md` | **MISSING** | Listed as a BRD source | Not in the repository. |
| `weighing-flow-diagrams.md` | **MISSING** | Listed as a BRD source | Not in the repository. |

The three missing documents are recorded as missing sources. Only about 15 of the 41 questions survive, as tooltip text in the mockup's pins. The rest are unknown.

## Business Goals

| Goal | Success Metric | Priority |
|------|----------------|----------|
| Guide the operator through every chemical in a batch recipe, in a clear and controlled sequence | A batch can be completed end to end through the UI against the Dummy APIs | Must |
| Stop out-of-tolerance weights from being recorded as successful | Confirm is impossible outside the acceptable range without an explicit, authorized exception | Must |
| Choose the correct scale automatically, per chemical | No manual scale decision in the normal workflow; selection follows a configurable rule | Must |
| Make every confirmed weighing traceable | Every confirmed weighing has job, chemical, target, actual, scale, result, timestamp (and operator and lot as the BRD requires) | Must |
| Write actual consumption back to the production system | A completed batch posts its consumption to the Dummy OrgaTEX | Must |
| Provide a weighing ticket for the container | A ticket is generated through the Dummy Printer on batch completion | Must |
| Keep integration boundaries replaceable | Real OrgaTEX, scale, scanner and printer integrations can replace the dummies without changing business logic | Must |
| Make operational progress and exceptions visible | Progress, current item, and failure states are visible on screen | Should |

Baselines for the BRD's business objectives (shade-failure rate, time per batch, and similar) are not established (assumption A-14) and are **not** claimed here.

## Scope

### In scope (the 20 areas the workbook requires, to be elaborated in Step 7)

1. Batch queue
2. Batch selection
3. Recipe loading
4. Component identification
5. Dyestuff lot
6. Container
7. Tare
8. Scale selection
9. Live weight
10. Target quantity
11. Remaining quantity
12. Tolerance
13. Confirmation
14. Overshoot
15. Component progression
16. Batch completion
17. OrgaTEX write-back
18. Ticket generation
19. Operator traceability
20. Scale, scanner and printer failure

Plus the four Dummy APIs (OrgaTEX, scales, scanner, printer) and the weighing records for traceability.

### Out of scope (PDF §1; BRD §5.2)

- Any connection to, or control of, a dispensing machine or automated dyestuff kitchen
- Automated transport of weighed containers
- Dissolving stations, liquid chemical dosing, salt and soda bulk systems
- Recipe authoring or modification (recipes belong to the production system)
- Replacing or modifying any OrgaTEX functionality
- Laboratory colour matching or shade approval
- Procurement, purchasing or supplier management
- Machine-side dyeing control
- Real third-party integrations. No real OrgaTEX contract is invented.

### Candidate items not yet decided (resolve in Step 7, do not assume)

These appear in the BRD but not in the workbook's 20 areas. Each needs an explicit in-scope or deferred decision:

- Offline operation with deferred synchronisation (BRD FR-30 to FR-33, A-03)
- Supervisor remote visibility of batch progress and period reporting (BR-22, BR-23)
- Scale calibration status and blocking on expiry (FR-12, BR-24)
- Configurable label and ticket layout, ticket reprint (FR-27, FR-28, IR-16)
- Multi-language interface (BR-21, NFR-11)
- Retention rules and audit export (DR-01, NFR-13)

## Functional Requirements

*Not yet elaborated. Step 7 (Requirements, Checkpoint 2) produces them, separating confirmed requirements, assumptions, unresolved questions and training-only dummy behaviour.*

## Non-Functional Requirements

*Not yet elaborated. Step 7.*

## Constraints

### Technical Constraints

**Project-wide standards**: loaded from `memory-bank/standards/` (tech-stack, data-stack, coding-standards).

**Intent-specific constraints**:
- Real OrgaTEX, scales, scanner and printer do not exist for this build. Dummy APIs must be used.
- Training API contracts are **not** claims about the real OrgaTEX interface.
- The UI must obtain batch, recipe, weight, consumption and ticket data through the APIs, not from data embedded in components.
- The scale rule (3 kg threshold), scale assignments and tolerance rules must be configurable rather than hard-coded (PDF §5.3, §6 step 6).
- Quantities are integer milligrams with a unit suffix in names (coding standard; BRD NFR-16).

### Business Constraints
- The system must not control dispensing equipment (BRD C-03).
- Recipes remain owned by the production system. The station consumes them read-only (BRD C-01, BR-04).
- Operators may have limited computer literacy and work with gloves in a dusty environment (BRD C-04, C-05).

## Assumptions

| Assumption | Risk if Invalid | Mitigation |
|------------|-----------------|------------|
| OrgaTEX exposes batch, recipe and tolerance data, and accepts consumption write-back, through an API (BRD A-01, A-02) | Severe. Real integration may not exist, or use another technology | Training uses Dummy APIs behind an adapter boundary; no real contract is invented |
| Scales stream weight continuously with a stability flag (BRD A-05) | Severe. If only stabilised values exist, the live readout and progress bar change shape | Model the dummy scale as a stream; record the assumption; keep the reading source behind an interface |
| Scale selection depends on target quantity with a 3 kg boundary (PDF §5.3; BRD A-06) | Moderate. The boundary behaviour and tare effect need FCI's rule | Make threshold and assignments configurable; resolve the tare question in Step 7 |
| Tolerance is per component, percentage with an absolute floor, from the production system (BRD A-07) | Moderate | Make tolerance rules configurable data, not code |
| "Surplus compensation" means proportional recalculation of remaining components (BRD A-08) | High. The BRD calls this the most likely misunderstanding | Do not copy the mockup's calculation. Decide the training rule explicitly (workbook Step 24) |
| Today's process is paper-based, unguided and unrecorded (BRD A-13) | High for the business case only | Not needed for the training build; record as an assumption |
| One station at one site, powder dyestuffs and dry auxiliaries only (BRD A-11, A-12) | Low for this build | Architecture should not preclude more stations |

## Conflicts Between Sources (to resolve in Step 7)

| Topic | PDF | BRD / mockup | Needs |
|-------|-----|--------------|-------|
| Scale names | Precision Scale / Heavy-Duty Scale | "3 kg precision" / "32 kg floor" | One naming set |
| Units | All quantities in kg | Small dyes in grams (1240 g), auxiliaries in kg | Normalise units before applying the 3 kg rule |
| Weight states | Underweight / within range / overweight, plus a separate "target achieved" | Mockup adds a "near" (amber) zone at 90% of target | A defined state model |
| Tolerance | Illustrative absolute +/-0.010 kg | About +/-0.5% per component in the mockup; BRD assumes percentage with an absolute floor | A configurable tolerance rule model |
| Component order | Operator selects any chemical | BRD FR-06 says recipe sequence; mockup allows any pending component | Free or enforced order |
| Batch eligibility | "Jobs ready for chemical preparation" | Mockup lists QUEUED batches as selectable; BRD FR-03 allows only RELEASED | Which statuses can be selected, and seed data to match |
| Failed weighing | "Explicit, authorized exception" | BRD: supervisor override with a recorded reason | Confirm they mean the same thing |
| Scope breadth | Core workflow, records, summary | BRD adds offline sync, reporting, calibration, labels, language | See "Candidate items" above |

## Open Questions

Unresolved questions are **not** answered here. They carry through to Step 7 as unresolved questions or recorded assumptions.

| Question | Owner | Due Date | Resolution |
|----------|-------|----------|------------|
| Mockup Q6-Q13: what exactly can be read from OrgaTEX (batches, recipe, dyestuff master, tolerances, tare, lots), can it accept consumption write-back, and does weighing continue offline if it is unreachable? | FCI / SETEX (real system); product owner (training) | Step 7 | Pending. Training uses Dummy APIs |
| Q15: make, model and protocol of each scale; the auto-selection threshold and the behaviour for targets near 3 kg | FCI (real); product owner (training) | Step 7 | Pending |
| Q16: can weight be read continuously, or only as a stabilised final value? | FCI (real); product owner (training) | Step 7 | Pending. Model the dummy scale as a stream |
| Q18: which ticket printer, and what exactly is printed (fields, barcode symbology, size, language)? | FCI (real); product owner (training) | Step 7 | Pending. Mockup label content is invented |
| Q24: how are tolerances defined (fixed percentage, per dyestuff, per quantity band), who sets them, and do they come from OrgaTEX? | FCI production | Step 7 | Pending |
| Q25 / Q26: what does "surplus compensation" mean (recalculate remaining components, or only display the excess), and what happens when an overdose cannot be compensated? | Product owner | Step 24 (workbook) | Pending. A decision is required, not a copy of the mockup |
| Q28: how are dyestuff lot numbers captured? | FCI | Step 7 | Pending |
| Q29: does one container hold one component or a whole recipe, and how are containers identified and tared? | FCI | Step 7 | Pending |
| Q33: who may override a tolerance failure, must it be logged, does it need approval? | FCI / product owner | Step 7 | Pending. Relates to the PDF's "authorized exception" |
| Q35: what language must the interface use? | FCI | Step 7 | Pending. Mockup is English |
| Q37: do operators log in individually, and is per-operator traceability required? | FCI | Step 7 | Pending. Standards assume badge ID + PIN |
| Original brief questions not visible in the mockup (the other Q1-Q41) | Unknown | n/a | Not recoverable without the missing documents |
| Does the mockup's surplus panel preserve the dye ratio? As drawn it adjusts only the remaining auxiliaries, while the dyes are already weighed | Product owner | Step 24 | Pending (design observation) |
| Does the 3 kg precision scale rule account for container tare and tolerance? For example 2.800 kg plus a 214 g container exceeds 3 kg | Product owner | Step 7 | Pending (design observation) |
| What are the progress-bar full-scale value and the "near" threshold per scale? The mockup hard-codes a different maximum per component and 90% | Product owner | Step 7 | Pending (design observation) |
| What are the Dummy Scanner's endpoints? The workbook requires a scanner but lists no endpoints | Product owner | Step 7 | Pending |
