---
unit: 006-device-integration
intent: 001-weighingms-weighing-station
unit_type: backend
default_bolt_type: simple-construction-bolt
phase: inception
status: stories-defined
created: 2026-12-01T12:49:02Z
updated: 2026-12-01T13:08:48Z
---

# Unit Brief: Device Integration (scales and scanner)

## Purpose
Turn physical devices into trustworthy inputs: a live net weight with a stable flag, tare, calibration state, scan events, and an honest picture of which devices are working.

## Scope
### In Scope
- Scale adapter port and training implementation: list scales, status, live weight, tare
- Live weight delivery to the browser, fast enough for the 200 ms goal (transport chosen at design)
- Stability (settling versus stable); scale-unavailable detection within 2 seconds; calibration-due state
- Scanner adapter port and training implementation: batch card, dyestuff barcode, operator badge, container tag; unknown code handling
- Device status aggregate for the status strip: both scales, scanner, printer, OrgaTEX link
### Out of Scope
- Classifying the weight (001), deciding what a scan means in the workflow (008, 009, 002, 003), the dummies (004)

## Assigned Requirements
| FR | Requirement | Priority |
|----|-------------|----------|
| FR-13 | Scale calibration status | Should |
| FR-15 | Live weight | Must |
| FR-16 | Reading stability | Should |
| FR-18 | Re-tare | Must |
| FR-38 | Scale unavailable | Must |
| FR-39 | Scanner events | Must |
| FR-40 | Device status | Should |

Supporting: FR-24 (gating inputs), FR-08, FR-03, FR-10, FR-41 (scan consumers). NFR-01 is owned here (with 011).

## Domain Concepts
### Key Entities
| Entity | Description | Attributes |
|--------|-------------|------------|
| Reading | One scale reading | scaleId, netMg, stable, timestamp |
| ScaleStatus | Scale health | connected, calibrationDueAt, outOfCalibration |
| ScanEvent | One scan | type (BATCH_CARD, DYESTUFF, BADGE, CONTAINER), code, timestamp |
| DeviceStatus | Strip data | per device: ok, degraded, unavailable, lastSeen |
### Key Operations
| Operation | Description | Inputs | Outputs |
|-----------|-------------|--------|---------|
| streamWeight | Latest net reading, repeated | scaleId | Reading stream |
| tare | Zero the net reading | scaleId | confirmation via next reading |
| getScaleStatus | Health and calibration | scaleId | ScaleStatus |
| onScan | Deliver scan events | none | ScanEvent stream |
| getDeviceStatus | All devices | none | DeviceStatus list |

## Story Summary

- **Total Stories**: 7
- **Must Have**: 4
- **Should Have**: 3
- **Could Have**: 0

### Stories

- [ ] **001-live-weight-stream**: live weight stream - Must - Planned
- [ ] **002-reading-stability**: reading stability - Should - Planned
- [ ] **003-tare-command**: tare command - Must - Planned
- [ ] **004-scale-unavailable-detection**: scale unavailable detection - Must - Planned
- [ ] **005-scale-calibration-status**: scale calibration status - Should - Planned
- [ ] **006-scanner-events**: scanner events - Must - Planned
- [ ] **007-device-status-aggregate**: device status aggregate - Should - Planned

## Dependencies
### Depends On
| Unit | Reason |
|------|--------|
| 001-weighing-rules | Quantity type |
| 004-dummy-services | Training implementation target |
### Depended By
009 (readings, status, scans), 011 (live weight, status strip).
### External Dependencies
| System | Purpose | Risk |
|--------|---------|------|
| Real scale indicators and scanner (future) | Readings, scans | Severe: continuous stream unconfirmed (A-2, UQ-3); confined to adapters |

## Technical Context
- Location: `src/api` device module; training implementations call the Dummy services over HTTP.
- Open design item: live weight transport (polling, server-sent events, WebSocket) to meet NFR-01.

## Constraints
- A stale or missing reading is never shown as live; the device is reported unavailable (FR-38).
- Readings use each scale's resolution; the stable flag comes from the device.

## Success Criteria
### Functional
- [ ] Displayed weight follows the dummy scale; only the selected scale's reading is used
- [ ] Disconnecting the scale shows "Scale unavailable" within 2 s and recovers on reconnect
- [ ] The four scan types are delivered; an unknown code yields an error and no side effect
### Non-Functional
- [ ] Displayed weight lags the reading by at most 200 ms (NFR-01)
### Quality
- [ ] Tests against the running dummy; logic unit tests written first

## Planned Bolts

- **013-device-integration** (Simple): 001-live-weight-stream, 003-tare-command. Scale adapter: live weight stream and tare.
- **014-device-integration** (Simple): 002-reading-stability, 004-scale-unavailable-detection, 005-scale-calibration-status. Stability, scale-unavailable detection and calibration status.
- **015-device-integration** (Simple): 006-scanner-events, 007-device-status-aggregate. Scanner adapter events and the device status aggregate.

## Notes
Workbook Step 21 (connect the scale API) lands here.
