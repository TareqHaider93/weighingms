---
id: 003-database-connection-and-repository-base
unit: 012-project-foundation
intent: 001-weighingms-weighing-station
status: complete
priority: must
created: '2026-12-01T13:08:48Z'
assigned_bolt: 034-project-foundation
implemented: true
---

# Story: 003-database-connection-and-repository-base

## User Story

**As a** developer
**I want** a Prisma connection and a base repository pattern
**So that** every domain unit stores data the same way and records can be made immutable

## Acceptance Criteria

- [ ] **Given** the MongoDB datasource, **When** the Prisma schema is generated, **Then** the client connects and a health check reports ok
- [ ] **Given** a repository, **When** it is created from the base, **Then** business logic depends on the repository interface, not on Prisma
- [ ] **Given** the immutable-record helper, **When** an update or delete is attempted on a protected record, **Then** it is rejected

## Requirements

- NFR-05
- NFR-06

## UI/UX Impact

None.

## API Dependencies

- WeighingMS API: health

## Test Expectations

- Unit tests for the repository base; a connection health check when Docker is approved
- Written test-first (coding standard); business logic covered by unit tests.

## Technical Notes

Data-stack standard: Prisma 6.19.x behind repositories (amended, decision DS-1: Prisma 7 does not support MongoDB); no migrations (db push).

## Dependencies

### Requires
- 012-project-foundation/001-workspace-and-tooling
- 012-project-foundation/002-local-stack-with-docker-compose

### Enables
- None

## Edge Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| Database unavailable at start | Health reports unavailable; no crash loop |

## Out of Scope

- Domain schemas (each unit adds its own).
