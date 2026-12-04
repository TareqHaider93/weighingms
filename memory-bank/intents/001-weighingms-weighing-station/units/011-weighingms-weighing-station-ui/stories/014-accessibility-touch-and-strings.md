---
id: 014-accessibility-touch-and-strings
unit: 011-weighingms-weighing-station-ui
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 031-weighingms-weighing-station-ui
implemented: true
---

# Story: 014-accessibility-touch-and-strings

## User Story

**As a** weighing operator
**I want** a UI I can use with gloves, at a distance, in a dusty room
**So that** I can work without mistakes or slowdowns

## Acceptance Criteria

- [ ] **Given** the primary actions, **When** they are measured, **Then** each touch target is at least 15 mm
- [ ] **Given** the weight readout, **When** it is compared with the mockup, **Then** it is at least the same size
- [ ] **Given** reduced motion is requested, **When** the screens animate, **Then** transitions and the scan beam are off
- [ ] **Given** text received from an API contains markup, **When** it is displayed, **Then** it is escaped

## Requirements

- NFR-07
- NFR-08
- NFR-13

## UI/UX Impact

Touch targets of at least 15 mm; weight readout at least the mockup's size; reduced-motion support; all text from a table; API text escaped.

## API Dependencies

- None

## Test Expectations

- Component tests; manual check on the terminal
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

The mockup builds rows with innerHTML; this must not carry over.

## Dependencies

### Requires
- 011-weighingms-weighing-station-ui/003-batch-queue-screen

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Very long chemical names | Wrap without hiding the quantity |

## Out of Scope

- Translations (deferred).
