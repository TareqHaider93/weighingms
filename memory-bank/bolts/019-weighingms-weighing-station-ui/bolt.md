---
id: 019-weighingms-weighing-station-ui
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-app-shell-and-status-strip
  - 002-operator-sign-in-screen
created: 2026-12-01T13:08:48Z
started: 2026-12-04T08:09:44Z
completed: 2026-12-04T15:15:00Z
current_stage: complete
stages_completed: [plan, implement, test]

requires_bolts: [003-operator-and-audit, 015-device-integration]
enables_bolts: [021-weighingms-weighing-station-ui]
requires_units: [operator-and-audit, device-integration]
blocks: false

complexity:
  avg_complexity: 1
  avg_uncertainty: 1
  max_dependencies: 2
  testing_scope: 3
---

# Bolt: 019-weighingms-weighing-station-ui

## Overview

UI app shell, status strip and sign-in screen.

## Objective

Deliver 2 stories of unit `011-weighingms-weighing-station-ui`: app shell and status strip; operator sign in screen.

## Stories Included

- **001-app-shell-and-status-strip**: app shell and status strip (Must)
- **002-operator-sign-in-screen**: operator sign in screen (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Written -> implementation-plan.md (approved 2026-12-04)
- [x] **2. implement**: Complete -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete -> tests + test-walkthrough.md

## Expected Outcome

- React + Vite app, API client, header, status strip, sign-in screen

## Test Expectations

- Component tests
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- 003-operator-and-audit
- 015-device-integration

### Enables
- 021-weighingms-weighing-station-ui

### Units that must exist
- operator-and-audit
- device-integration

## Success Criteria

- [x] All stories implemented and their acceptance criteria met
- [x] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 7. Workbook steps: Step 19. First UI bolt.

The bolt delivers the station's frame, its status strip and its sign-in screen in `src/web`, which was an
empty package before it. `src/web` gains 22 source files and 15 test files; the API is not touched.

**One open point, and it is a decision for a human.** All three of the API's scan routes are behind
`requireSession`, and the sign-in screen is shown exactly when there is no session — so the badge scan cannot
arrive over the API while the operator is signing in. The scan feed was therefore put behind a port
(`src/web/src/api/badge-scan.ts`), which the sign-in screen depends on instead of the route. Until the API
grows an unauthenticated route that reports only `OPERATOR_BADGE` codes, the screen shows the manual badge
field and says the reader is not working, which is the story's own edge case. The port means the change
would be one factory rather than a change of the screen. The widening belongs to bolt 015, which owns the
scanner.

**The device `label` the API sends is deliberately not rendered.** The strip maps the device id onto the
text table's own label, because a label that comes from the server is a string that cannot be translated.
The id is the contract; the label is presentation.

**The interrupted draft's badge-scan poll had a stale closure** that made a badge scanned during PIN entry
replace the badge and discard the PIN being typed. The poll now lives in `useSignIn` and reads the live step
through a ref; the test that found it is in `SignInScreen.test.tsx`.

