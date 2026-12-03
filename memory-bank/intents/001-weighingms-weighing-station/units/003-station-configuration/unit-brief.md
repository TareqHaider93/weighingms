---
unit: 003-station-configuration
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: complete
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Station Configuration

## Purpose
Hold, as data, everything the weighing rules need and everything that changes with the factory's equipment: scales, thresholds, default tolerances and the container master, so none of it is hard-coded.

## Scope
### In Scope
- Scale definitions: name, class, capacity, resolution, calibration due
- Scale selection threshold (3 kg), default tolerance per scale (percentage with absolute minimum), "approaching" percentage
- Container master: id, type, tare, in-service flag; lookup by tag; rejection of unknown or out-of-service containers
- Seed data for the training scenario
### Out of Scope
- The rules themselves (001), live scale state (006), operator records (002)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-10 | Container and tare | Must |
| FR-47 | Configurable rules | Must |

Supporting: FR-11, FR-19, FR-21, FR-13. NFR-11 is owned here.

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| ScaleDefinition | Configured scale | scaleId, name, class, capacityMg, resolutionMg, calibrationDueAt |
| RuleConfiguration | Global rule values | thresholdMg, approachingPercent |
| DefaultTolerance | Fallback tolerance per scale | scaleId, percent, minimumMg |
| Container | A weighing container | containerId, type, tareMg, inService |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| getRuleConfiguration | Read all rule inputs | none | scales, thresholds, defaults |
| updateConfiguration | Change values without redeploy | new values | stored configuration |
| resolveContainer | Look up and validate a container | tag or id | Container or refusal |

## Story Summary

- **Total Stories**: 4
- **Must Have**: 4
- **Should Have**: 0
- **Could Have**: 0

### Stories

- [ ] **001-scale-and-rule-configuration**: scale and rule configuration - Must - Planned
- [ ] **002-configuration-updates-without-redeploy**: configuration updates without redeploy - Must - Planned
- [ ] **003-default-tolerance-per-scale**: default tolerance per scale - Must - Planned
- [ ] **004-container-master-and-lookup**: container master and lookup - Must - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 001-weighing-rules | Types for scale profiles and quantities |
### Depended By
009 (rule inputs, container), 011 (reads configuration for display).
### External Dependencies
None.

## Technical Context
- Location: `src/api` configuration module; MongoDB through Prisma behind repositories.
- Values in milligrams; configuration changes take effect on the next evaluation.

## Constraints
- No scale or tolerance value may live in code (PDF section 5.3).
- Changing the threshold to 4 kg must make a 3.500 kg target use the Precision Scale with no code change.

## Success Criteria
### Functional
- [ ] Threshold change from 3 kg to 4 kg changes scale selection with no code change
- [ ] Unknown or out-of-service container rejected; container id and tare available for the record
### Non-Functional
- [ ] Configuration read adds no more than a few ms (cached)
### Quality
- [ ] Unit tests first; 90% on the application layer

## Planned Bolts

- **005-station-configuration** (Simple): 001-scale-and-rule-configuration, 002-configuration-updates-without-redeploy, 003-default-tolerance-per-scale. Station configuration data: scales, threshold, approaching percentage, default tolerance, updates without redeploy.
- **006-station-configuration** (Simple): 004-container-master-and-lookup. Container master and lookup with tare.

## Notes
Tolerance defaults in the seed (about 0.5%) are placeholders taken from the mockup (A-8).
