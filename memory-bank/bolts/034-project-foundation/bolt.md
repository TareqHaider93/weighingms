---
id: 034-project-foundation
unit: 012-project-foundation
intent: 001-weighingms-weighing-station
type: simple-construction-bolt
status: complete
stories:
  - 001-workspace-and-tooling
  - 002-local-stack-with-docker-compose
  - 003-database-connection-and-repository-base
  - 004-error-and-logging-conventions
created: '2026-12-01T13:08:48Z'
started: '2026-12-01T13:13:52Z'
completed: '2026-12-01T14:42:19Z'
current_stage: null
stages_completed:
  - name: plan
    completed: '2026-12-01T13:16:29Z'
    artifact: implementation-plan.md
  - name: implement
    completed: '2026-12-01T14:34:39Z'
    artifact: implementation-walkthrough.md
  - name: test
    completed: '2026-12-01T14:42:19Z'
    artifact: test-walkthrough.md
requires_bolts: []
enables_bolts:
  - 001-weighing-rules
  - 003-operator-and-audit
requires_units: []
blocks: false
complexity:
  avg_complexity: 2
  avg_uncertainty: 2
  max_dependencies: 3
  testing_scope: 2
---

# Bolt: 034-project-foundation

## Overview

Project foundation: workspace and tooling, local MongoDB replica set, database connection and repository base, error and logging conventions.

## Objective

Deliver 4 stories of unit `012-project-foundation`: workspace and tooling; local stack with docker compose; database connection and repository base; error and logging conventions.

## Stories Included

- **001-workspace-and-tooling**: workspace and tooling (Must)
- **002-local-stack-with-docker-compose**: local stack with docker compose (Must)
- **003-database-connection-and-repository-base**: database connection and repository base (Must)
- **004-error-and-logging-conventions**: error and logging conventions (Must)

## Bolt Type

**Type**: Simple Construction Bolt
**Definition**: `.specsmd/aidlc/templates/construction/bolt-types/simple-construction-bolt.md`

## Stages

- [x] **1. plan**: Complete (2026-12-01T13:16:29Z) -> implementation-plan.md
- [x] **2. implement**: Complete (2026-12-01T14:34:39Z) -> source code + implementation-walkthrough.md
- [x] **3. test**: Complete (2026-12-01T14:42:19Z) -> tests + test-walkthrough.md

## Expected Outcome

- pnpm workspace (shared, api, web), strict TypeScript, ESLint, Prettier, Vitest
- docker-compose.yml with MongoDB replica set and example environment file
- Prisma connection, health check, repository base, protected-record helper
- AppError, global error handler, pino logging with redaction

## Test Expectations

- Lint, format and test commands defined; a sample unit test; unit tests for AppError, the handler and redaction (run only with your approval)
- Docker and database health checks need your approval
- Written test-first; unit tests for all business logic (coding standard). Per the project rule, tests run only after the plan states it and you approve (Checkpoint 5).

## Dependencies

### Requires
- None (can start immediately)

### Enables
- 001-weighing-rules
- 003-operator-and-audit

### Units that must exist
- None

## Success Criteria

- [ ] All stories implemented and their acceptance criteria met
- [ ] Tests passing (run only with your approval)
- [ ] Code reviewed and merged by pull request (one PR per bolt)

## Notes

Build wave 1 (can start first). Workbook steps: Prerequisite for every other bolt (decision U-3); Part of Step 0 of Construction. Appended by replan; its number is 034 but it runs first.
