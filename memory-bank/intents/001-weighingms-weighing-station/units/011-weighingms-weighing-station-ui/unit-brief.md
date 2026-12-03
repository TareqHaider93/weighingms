---
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
unit_type: frontend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: WeighingMS Weighing Station UI

## Purpose
The operator terminal, reproducing the functional experience of the supplied mockup: one place where the operator sees the batch queue, the recipe, the live weight against its band, and what to do next. **Presentation only**: every rule is enforced on the server.

## Scope
### In Scope
- Screens: batch queue, weighing (recipe rail, live readout, band bar, status line, actions), completion and ticket, sign-in, supervisor override form, supervisor progress and report views
- Error, empty, loading and degraded states (scale unavailable, OrgaTEX unavailable or PENDING, printer failure, scanner unavailable)
- Status strip for the five devices, header, progress
- Feature folders: batch-queue, weighing, completion-and-ticket, sign-in, supervisor
- Accessibility: states not colour-only, readable at 1.5 m, touch targets of at least 15 mm, reduced motion
### Out of Scope
- Any business rule or scenario data; the simulator panel (004); the mockup's screen switcher, simulate buttons and pins (UI analysis section 0)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-04 | Batch context header | Must |
| FR-06 | Recipe list | Must |
| FR-17 | Weighing display and band | Must |
| FR-22 | Status messages | Must |
| FR-23 | Visual indicators | Must |
| FR-29 | Progress | Must |

**Supporting (renders, does not own):** FR-01 to FR-03, FR-05, FR-07 to FR-11, FR-13 to FR-16, FR-18 to FR-21, FR-24, FR-26 to FR-28, FR-30 to FR-35, FR-37, FR-38, FR-40 to FR-42, FR-44 to FR-46. NFR-07, NFR-08 and NFR-13 are owned here.

## Domain Concepts
### Key Entities (client state)
| Entity | Description | Attributes |
|--------|-------------|------------|
| QueueView | Batch list | rows, selectable flags, reasons |
| WeighingView | The active component | name, target, band, live weight, result, hints, scale, preconditions |
| CompletionView | Summary and ticket | per-component results, write-back status, ticket |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| API client | Calls the WeighingMS API only | requests | typed responses |
| Live weight subscription | Receives readings | stream | rendered weight |
| Formatting | kg with decimals per scale | quantity, scale profile | text (using 001) |

## Story Summary

- **Total Stories**: 14
- **Must Have**: 13
- **Should Have**: 1
- **Could Have**: 0

### Stories

- [ ] **001-app-shell-and-status-strip**: app shell and status strip - Must - Planned
- [ ] **002-operator-sign-in-screen**: operator sign in screen - Must - Planned
- [ ] **003-batch-queue-screen**: batch queue screen - Must - Planned
- [ ] **004-recipe-rail**: recipe rail - Must - Planned
- [ ] **005-weighing-header-and-preconditions**: weighing header and preconditions - Must - Planned
- [ ] **006-live-readout-and-band-bar**: live readout and band bar - Must - Planned
- [ ] **007-status-messages-and-indicators**: status messages and indicators - Must - Planned
- [ ] **008-weighing-action-keys**: weighing action keys - Must - Planned
- [ ] **009-overshoot-panel-and-override-form**: overshoot panel and override form - Must - Planned
- [ ] **010-completion-screen-and-ticket**: completion screen and ticket - Must - Planned
- [ ] **011-review-completed-batch**: review completed batch - Must - Planned
- [ ] **012-error-and-degraded-states**: error and degraded states - Must - Planned
- [ ] **013-supervisor-screens**: supervisor screens - Should - Planned
- [ ] **014-accessibility-touch-and-strings**: accessibility touch and strings - Must - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| All backend units' APIs (002, 003, 006, 007, 008, 009, 010) | Data and actions |
| 001-weighing-rules | Display classification and formatting (same code as the server) |
### Depended By
None.
### External Dependencies
None.

## Technical Context
- Location: `src/web`, React + Vite single-page app, TypeScript; Vitest for logic, Playwright for the end-to-end flow.
- Visual language from the mockup: dark device palette, monospace figures, zone colours (UI analysis section 15).
- Calls only the WeighingMS API; never a dummy service.

## Constraints
- No batch, recipe, weight, consumption or ticket data in UI code (workbook Rule 5).
- Escape all text received from APIs (the mockup uses `innerHTML`).
- The three mockup screens are reached by workflow, not by a switcher.

## Success Criteria
### Functional
- [ ] The five-component B-24187 flow can be completed through the UI against the dummies (workbook Step 29)
- [ ] All three results are distinguishable in greyscale
- [ ] Confirm is disabled whenever the server would refuse it
### Non-Functional
- [ ] Weight readout at least the mockup's size; touch targets at least 15 mm
### Quality
- [ ] Logic tests first; Playwright end-to-end suite for the whole workflow

## Planned Bolts

- **019-weighingms-weighing-station-ui** (Simple): 001-app-shell-and-status-strip, 002-operator-sign-in-screen. UI app shell, status strip and sign-in screen.
- **021-weighingms-weighing-station-ui** (Simple): 003-batch-queue-screen. Batch queue screen, including resume entry.
- **028-weighingms-weighing-station-ui** (Simple): 004-recipe-rail, 006-live-readout-and-band-bar, 007-status-messages-and-indicators. Recipe rail, live readout with band bar, and status messages and indicators.
- **029-weighingms-weighing-station-ui** (Simple): 005-weighing-header-and-preconditions, 008-weighing-action-keys, 009-overshoot-panel-and-override-form. Preconditions UI, action keys, overshoot panel and override form.
- **030-weighingms-weighing-station-ui** (Simple): 010-completion-screen-and-ticket, 011-review-completed-batch. Completion screen, ticket, and review of completed batches.
- **031-weighingms-weighing-station-ui** (Simple): 012-error-and-degraded-states, 014-accessibility-touch-and-strings. Error and degraded states, and accessibility, touch and strings.
- **033-weighingms-weighing-station-ui** (Simple): 013-supervisor-screens. Supervisor screens.

## Notes
Workbook Steps 19, 20, 22, 23, 28 land here. Requirements with no mockup counterpart need new screens in the mockup's visual language (UI analysis section 14).
