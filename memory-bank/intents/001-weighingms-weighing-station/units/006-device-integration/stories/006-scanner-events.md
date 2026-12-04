---
id: 006-scanner-events
unit: 006-device-integration
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 015-device-integration
implemented: true
---

# Story: 006-scanner-events

## User Story

**As a** weighing operator
**I want** my scans to be recognised as a batch card, dyestuff barcode, badge or container tag
**So that** I can work without typing

## Acceptance Criteria

- [ ] **Given** a scan of each of the four types, **When** it arrives, **Then** it is delivered with its type and code
- [ ] **Given** an unknown or unreadable code, **When** it arrives, **Then** an error is reported and nothing else changes

## Requirements

- FR-39 Scanner events

## UI/UX Impact

A scan triggers the scan prompt's action; an unknown code shows an error.

Mockup elements: E2 Scan prompt (see `ui-analysis.md` section 2).

## API Dependencies

- Dummy: scanner events (proposed)

## Test Expectations

- Adapter tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

How a real keyboard-wedge scanner would reach the app is an open design item.

## Dependencies

### Requires
- 004-dummy-services/006-dummy-scanner-and-printer

### Enables
- 008-batch-and-recipe/003-select-batch
- 009-weighing-session/003-verify-dyestuff-identity

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Two scans in quick succession | Delivered in order |

## Out of Scope

- What each scan means in the workflow (units 002, 003, 008, 009).
