---
id: 003-verify-dyestuff-identity
unit: 009-weighing-session
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: 2026-12-01T12:56:46Z
assigned_bolt: 022-weighing-session
implemented: true
---

# Story: 003-verify-dyestuff-identity

## User Story

**As a** weighing operator
**I want** to scan the dyestuff and have it checked against the recipe
**So that** I cannot weigh the wrong chemical

## Acceptance Criteria

- [ ] **Given** the active component, **When** its dyestuff barcode is scanned, **Then** identity is VERIFIED
- [ ] **Given** a different chemical is scanned, **When** it is checked, **Then** a mismatch error is shown and confirmation stays blocked
- [ ] **Given** identity is unverified, **When** confirmation is attempted, **Then** it is refused

## Requirements

- FR-08 Dyestuff identity verification

## UI/UX Impact

An identity prompt and result in the weighing header area.

Mockup elements: E6 Weigh header and scale badge (see `ui-analysis.md` section 2).

## API Dependencies

- WeighingMS API: verify identity
- Scanner events

## Test Expectations

- Vitest unit tests (domain); API tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Behaviour with the scanner unavailable is open (UQ-7).

## Dependencies

### Requires
- 009-weighing-session/002-select-chemical
- 006-device-integration/006-scanner-events

### Enables
- 009-weighing-session/006-gate-confirmation
- 011-weighingms-weighing-station-ui/005-weighing-header-and-preconditions

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Verified identity then switch component | Verification resets |

## Out of Scope

- Manual attestation.
