---
id: 004-recipe-rail
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 028-weighingms-weighing-station-ui
implemented: true
---

# Story: 004-recipe-rail

## User Story

**As a** weighing operator
**I want** a list of all chemicals with status and progress
**So that** I can see what is done, current and outstanding

## Acceptance Criteria

- [ ] **Given** the five B-24187 components, **When** the rail is shown, **Then** each has name, code, target in kg, selected scale and status
- [ ] **Given** a component is confirmed, **When** the rail updates, **Then** its row shows WEIGHED and the actual, and the count rises
- [ ] **Given** components are PENDING, ACTIVE or WEIGHED, **When** they are shown, **Then** the three states are visually distinct, with OVERRIDDEN marked

## Requirements

- FR-06 Recipe list
- FR-29 Progress
- FR-07 Select a chemical

## UI/UX Impact

Rail head ("n of N weighed") and component rows with swatch, name, code and scale, target, state; the suggested next row marked.

Mockup elements: E4 Recipe rail head; E5 Component row (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: recipe, session state

## Test Expectations

- Component tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Swatch colour comes from data, not UI code.

## Dependencies

### Requires
- 009-weighing-session/002-select-chemical
- 001-weighing-rules/002-select-scale-by-target

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| A row selected while another is ACTIVE | Selection moves and the measurement resets |

## Out of Scope

- Reordering.
