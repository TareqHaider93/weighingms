---
id: 001-app-shell-and-status-strip
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 019-weighingms-weighing-station-ui
implemented: true
---

# Story: 001-app-shell-and-status-strip

## User Story

**As a** weighing operator
**I want** a persistent header and a status strip
**So that** I always know the batch, who I am, and whether devices work

## Acceptance Criteria

- [x] **Given** a batch is open, **When** the screen is shown, **Then** the header matches the batch and the signed-in operator
- [x] **Given** devices change state, **When** 5 seconds pass, **Then** the strip shows the change
- [x] **Given** any visible text, **When** it is inspected, **Then** it comes from a text table, not literals in logic

## Requirements

- FR-04 Batch context
- FR-40 Device status
- NFR-13

## UI/UX Impact

Top bar (brand, station, batch/order/machine, operator) and status strip (two scales, scanner, printer, OrgaTEX link, language, clock).

Mockup elements: E1 Top bar; E15 Status strip (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: current context, device status

## Test Expectations

- Vitest component tests; Playwright (when approved)
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Mockup palette and monospace figures (UI analysis section 15). Prototype chrome is excluded.

## Dependencies

### Requires
- 006-device-integration/007-device-status-aggregate

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| No batch selected | Header shows the station only |

## Out of Scope

- Screen switcher from the mockup (prototype only).
