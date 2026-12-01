---
intent: 001-weighingms-weighing-station
phase: inception
status: stories-created
updated: 2026-12-01T13:08:48Z
---

# Stories Coverage and Traceability

Generated with the stories (workbook Step 11). Every check below was computed from the story files, not written by hand.

## Summary

| Metric | Value |
|--------|-------|
| Stories | 71 |
| Must | 62 |
| Should | 9 |
| FRs with at least one story | 47 of 47 |
| FRs with a story in their owner unit | 47 of 47 |
| DUM requirements covered | 6 of 6 |
| Mockup UI elements covered | 15 of 15 |
| Story dependency cycles | 0 |

## Stories per Unit

| Unit | Stories | Must | Should |
|------|---------|------|--------|
| 001-weighing-rules | 5 | 4 | 1 |
| 002-operator-and-audit | 4 | 4 | 0 |
| 003-station-configuration | 4 | 4 | 0 |
| 004-dummy-services | 7 | 7 | 0 |
| 005-orgatex-integration | 4 | 4 | 0 |
| 006-device-integration | 7 | 4 | 3 |
| 007-ticket-and-printing | 3 | 2 | 1 |
| 008-batch-and-recipe | 4 | 4 | 0 |
| 009-weighing-session | 13 | 12 | 1 |
| 010-supervision-and-reports | 2 | 0 | 2 |
| 011-weighingms-weighing-station-ui | 14 | 13 | 1 |
| 012-project-foundation | 4 | 4 | 0 |

## Functional Requirement to Story

| FR | Requirement | Stories |
|----|-------------|---------|
| FR-01 | Batch queue | 005/001-orgatex-adapter-reads, 008/001-batch-queue-listing, 011/003-batch-queue-screen |
| FR-02 | Batch eligibility | 008/002-batch-eligibility-rule, 011/003-batch-queue-screen |
| FR-03 | Select a batch | 008/003-select-batch, 011/003-batch-queue-screen |
| FR-04 | Batch context | 011/001-app-shell-and-status-strip |
| FR-05 | Recipe loading | 005/001-orgatex-adapter-reads, 008/004-load-recipe |
| FR-06 | Recipe list | 011/004-recipe-rail |
| FR-07 | Select a chemical | 009/001-start-weighing-session, 009/002-select-chemical, 011/004-recipe-rail |
| FR-08 | Dyestuff identity verification | 009/003-verify-dyestuff-identity, 011/005-weighing-header-and-preconditions |
| FR-09 | Dyestuff lot | 009/004-confirm-lot-and-container, 011/005-weighing-header-and-preconditions |
| FR-10 | Container and tare | 003/004-container-master-and-lookup, 009/004-confirm-lot-and-container, 011/005-weighing-header-and-preconditions |
| FR-11 | Automatic scale selection | 001/002-select-scale-by-target, 011/005-weighing-header-and-preconditions |
| FR-12 | Scale-specific evaluation | 001/004-classify-weight |
| FR-13 | Scale calibration status | 006/005-scale-calibration-status, 011/012-error-and-degraded-states |
| FR-14 | No manual scale choice | 009/005-enforce-automatic-scale, 011/005-weighing-header-and-preconditions |
| FR-15 | Live weight | 006/001-live-weight-stream, 011/006-live-readout-and-band-bar |
| FR-16 | Reading stability | 006/002-reading-stability, 011/007-status-messages-and-indicators |
| FR-17 | Weighing display | 011/006-live-readout-and-band-bar |
| FR-18 | Re-tare | 006/003-tare-command, 011/008-weighing-action-keys |
| FR-19 | Acceptable range | 001/003-tolerance-and-acceptable-range, 003/003-default-tolerance-per-scale |
| FR-20 | Classification | 001/004-classify-weight |
| FR-21 | Visual hints | 001/005-hints-and-surplus, 011/007-status-messages-and-indicators |
| FR-22 | Status messages | 011/007-status-messages-and-indicators |
| FR-23 | Visual indicators | 011/007-status-messages-and-indicators |
| FR-24 | Confirm gating | 009/006-gate-confirmation, 011/008-weighing-action-keys |
| FR-25 | Weighing record | 009/007-record-confirmed-weighing |
| FR-26 | Supervisor override | 002/003-supervisor-authorization, 009/008-supervisor-override, 011/009-overshoot-panel-and-override-form |
| FR-27 | Quit a component | 009/009-quit-component, 011/008-weighing-action-keys |
| FR-28 | Overshoot handling | 001/005-hints-and-surplus, 009/010-block-overshoot-and-report-surplus, 011/009-overshoot-panel-and-override-form |
| FR-29 | Progress | 011/004-recipe-rail |
| FR-30 | Batch completion | 009/001-start-weighing-session, 009/011-complete-batch, 011/010-completion-screen-and-ticket |
| FR-31 | Completion summary | 009/012-completion-summary-and-review, 011/010-completion-screen-and-ticket |
| FR-32 | Review completed batches | 009/012-completion-summary-and-review, 011/011-review-completed-batch |
| FR-33 | OrgaTEX write-back and status | 005/002-post-consumption-idempotently, 005/003-update-batch-status, 011/010-completion-screen-and-ticket |
| FR-34 | OrgaTEX unavailable | 005/004-pending-writeback-and-retry, 011/012-error-and-degraded-states |
| FR-35 | Ticket generation | 007/001-build-weighing-ticket, 007/002-print-ticket-with-retry, 011/010-completion-screen-and-ticket |
| FR-36 | Printer unavailable | 007/002-print-ticket-with-retry, 011/012-error-and-degraded-states |
| FR-37 | Ticket reprint | 007/003-reprint-ticket, 011/010-completion-screen-and-ticket |
| FR-38 | Scale unavailable | 006/004-scale-unavailable-detection, 011/012-error-and-degraded-states |
| FR-39 | Scanner events | 006/006-scanner-events, 011/012-error-and-degraded-states |
| FR-40 | Device status | 006/007-device-status-aggregate, 011/001-app-shell-and-status-strip |
| FR-41 | Operator identification | 002/001-operator-sign-in, 011/002-operator-sign-in-screen |
| FR-42 | Privileged actions | 002/002-role-guard-and-session-expiry, 002/003-supervisor-authorization |
| FR-43 | Audit trail | 002/004-audit-event-trail |
| FR-44 | Resume an interrupted batch | 009/013-resume-interrupted-session, 011/003-batch-queue-screen |
| FR-45 | Supervisor progress view | 010/001-supervisor-progress-view, 011/013-supervisor-screens |
| FR-46 | Period report | 010/002-period-exception-report, 011/013-supervisor-screens |
| FR-47 | Configurable rules | 003/001-scale-and-rule-configuration, 003/002-configuration-updates-without-redeploy, 003/003-default-tolerance-per-scale |

## Dummy Requirements to Story

| Requirement | Stories |
|-------------|---------|
| DUM-1 | 004/002-dummy-orgatex-batches-and-recipes, 004/003-dummy-orgatex-consumption-and-status |
| DUM-2 | 004/004-dummy-scales, 004/005-dummy-scale-scenarios |
| DUM-3 | 004/006-dummy-scanner-and-printer |
| DUM-4 | 004/006-dummy-scanner-and-printer |
| DUM-5 | 004/007-simulator-panel-and-fault-injection |
| DUM-6 | 004/001-dummy-services-skeleton |

## Mockup UI Element to Story

Elements are the components inventoried in `ui-analysis.md` section 2. Screens without a mockup counterpart (sign-in, override form, supervisor screens, error states) are covered by the stories noted in `ui-analysis.md` section 14.

| Element | Stories |
|---------|---------|
| E1 Top bar | 002/001-operator-sign-in, 009/001-start-weighing-session, 011/001-app-shell-and-status-strip, 011/002-operator-sign-in-screen |
| E2 Scan prompt | 006/006-scanner-events, 008/003-select-batch, 011/003-batch-queue-screen |
| E3 Batch table | 005/003-update-batch-status, 008/001-batch-queue-listing, 008/002-batch-eligibility-rule, 008/003-select-batch, 009/013-resume-interrupted-session, 011/003-batch-queue-screen |
| E4 Recipe rail head | 008/004-load-recipe, 011/004-recipe-rail |
| E5 Component row | 008/004-load-recipe, 009/002-select-chemical, 009/007-record-confirmed-weighing, 009/008-supervisor-override, 011/004-recipe-rail |
| E6 Weigh header and scale badge | 001/002-select-scale-by-target, 003/004-container-master-and-lookup, 009/003-verify-dyestuff-identity, 009/004-confirm-lot-and-container, 009/005-enforce-automatic-scale, 011/005-weighing-header-and-preconditions |
| E7 Readout (3 cells) | 001/003-tolerance-and-acceptable-range, 001/004-classify-weight, 006/001-live-weight-stream, 006/004-scale-unavailable-detection, 011/006-live-readout-and-band-bar, 011/012-error-and-degraded-states |
| E8 Progress bar | 001/003-tolerance-and-acceptable-range, 011/006-live-readout-and-band-bar |
| E9 Status line | 001/004-classify-weight, 001/005-hints-and-surplus, 006/002-reading-stability, 011/007-status-messages-and-indicators |
| E10 Surplus panel | 001/005-hints-and-surplus, 009/008-supervisor-override, 009/010-block-overshoot-and-report-surplus, 011/009-overshoot-panel-and-override-form |
| E11 Action keys | 006/003-tare-command, 009/006-gate-confirmation, 009/009-quit-component, 011/008-weighing-action-keys, 011/009-overshoot-panel-and-override-form |
| E12 Summary list | 005/002-post-consumption-idempotently, 005/004-pending-writeback-and-retry, 009/011-complete-batch, 009/012-completion-summary-and-review, 011/010-completion-screen-and-ticket, 011/011-review-completed-batch |
| E13 Ticket | 007/001-build-weighing-ticket, 011/010-completion-screen-and-ticket, 011/011-review-completed-batch |
| E14 Done actions | 007/002-print-ticket-with-retry, 007/003-reprint-ticket, 011/010-completion-screen-and-ticket |
| E15 Status strip | 006/004-scale-unavailable-detection, 006/005-scale-calibration-status, 006/007-device-status-aggregate, 011/001-app-shell-and-status-strip, 011/012-error-and-degraded-states |

## Requirements with no mockup counterpart: where they are delivered

| Area | Story |
|------|-------|
| FR-41 sign-in screen | 011/002-operator-sign-in-screen |
| FR-08 to FR-10 checks | 011/005-weighing-header-and-preconditions |
| FR-26 override form | 011/009-overshoot-panel-and-override-form |
| FR-34, FR-36, FR-38, FR-13, FR-39 failure states | 011/012-error-and-degraded-states |
| FR-32 review | 011/011-review-completed-batch |
| FR-45, FR-46 supervisor screens | 011/013-supervisor-screens |
| FR-37 reprint | 011/010-completion-screen-and-ticket |
| FR-44 resume | 011/003-batch-queue-screen |

## INVEST Check

Each story is: independent where possible with explicit dependencies, negotiable (details in the bolt), valuable to the stated role, estimable, small (one behaviour), and testable (criteria are Given/When/Then and binary). Stories needing a decision still open are noted in their Technical Notes (overshoot at Step 24, scanner contract UQ-9).
