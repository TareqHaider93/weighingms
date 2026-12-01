---
id: 002-local-stack-with-docker-compose
unit: 012-project-foundation
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T13:08:48Z'
assigned_bolt: 034-project-foundation
implemented: true
---

# Story: 002-local-stack-with-docker-compose

## User Story

**As a** developer
**I want** one command to start MongoDB as a single-node replica set
**So that** transactions work and every bolt has the same local database

## Acceptance Criteria

- [ ] **Given** Docker Compose is started, **When** the database service comes up, **Then** MongoDB runs as a single-node replica set and reports healthy
- [ ] **Given** a multi-document transaction, **When** it is attempted, **Then** it is accepted by the database
- [ ] **Given** the repository, **When** it is inspected, **Then** connection settings come from an example environment file with no real secrets

## Requirements

- NFR-06

## UI/UX Impact

None.

## API Dependencies

- None

## Test Expectations

- Compose file validated; health of the replica set checked once Docker is approved
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Starting Docker needs your approval at the time (global rule). Services for the API and the dummy services are added by their own bolts.

## Dependencies

### Requires
- 012-project-foundation/001-workspace-and-tooling

### Enables
- 012-project-foundation/003-database-connection-and-repository-base

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Port already in use | Documented override in the example environment file |

## Out of Scope

- Production deployment.
