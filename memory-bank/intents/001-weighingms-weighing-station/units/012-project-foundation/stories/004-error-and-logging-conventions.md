---
id: 004-error-and-logging-conventions
unit: 012-project-foundation
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T13:08:48Z'
assigned_bolt: 034-project-foundation
implemented: true
---

# Story: 004-error-and-logging-conventions

## User Story

**As a** developer
**I want** the shared error type, global error handler and structured logging
**So that** all units report errors and log events consistently

## Acceptance Criteria

- [ ] **Given** a domain error with a code, **When** it is thrown in a request, **Then** the response is `{ error: { code, message, details } }` with the matching HTTP status
- [ ] **Given** a request completes, **When** it is logged, **Then** method, path, status, duration and a request id are recorded
- [ ] **Given** a PIN or token appears in logged data, **When** it is logged, **Then** it is redacted
- [ ] **Given** the environment is production, **When** an unexpected error occurs, **Then** no stack trace is returned to the client

## Requirements

- NFR-15
- NFR-09

## UI/UX Impact

None.

## API Dependencies

- WeighingMS API: error response format

## Test Expectations

- Unit tests for AppError and the handler; log redaction tests
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Coding standard: custom `AppError`; pino with redaction; stack traces only in development.

## Dependencies

### Requires
- 012-project-foundation/001-workspace-and-tooling

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Unknown error type | 500 with a generic code, details logged |

## Out of Scope

- Audit events (unit 002).
