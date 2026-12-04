---
id: 013-resume-interrupted-session
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: should
created: 2026-12-01T12:56:46Z
assigned_bolt: 027-weighing-session
implemented: true
---

# Story: 013-resume-interrupted-session

## User Story

**As a** weighing operator
**I want** to continue a batch after the screen was closed
**So that** no weighed work is lost

## Acceptance Criteria

- [ ] **Given** confirmed components and a closed browser, **When** the batch is reopened, **Then** confirmed components are still WEIGHED
- [ ] **Given** the in-progress component, **When** the batch is reopened, **Then** it restarts cleanly without a record
- [ ] **Given** a resume, **When** it completes, **Then** no duplicate record exists

## Requirements

- FR-44 Resume an interrupted batch

## UI/UX Impact

A WEIGHING batch in the queue opens at the component in progress.

Mockup elements: E3 Batch table (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: resume session

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Relies on the WEIGHING status.

## Dependencies

### Requires
- 009-weighing-session/001-start-weighing-session
- 009-weighing-session/007-record-confirmed-weighing

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Different operator resumes | Allowed after sign-in; recorded |

## Out of Scope

- Resume across stations.
