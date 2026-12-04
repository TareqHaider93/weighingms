---
stage: implement
bolt: 012-orgatex-integration
created: 2026-12-04T06:19:42Z
---

## Implementation Walkthrough: orgatex-integration (bolt 012: the OrgaTEX write-back)

### Summary

The write side of unit 005. The OrgaTEX adapter learned to post a consumption and to move a
batch's status on; the station learned to keep a write-back that the outside system could not
accept and to retry it later. The rule the whole bolt obeys is that the operator's work is never
blocked by the outside system: a batch that was weighed is weighed, and a write-back that could
not be made is PENDING with a Retry, never a failed batch.

### Structure Overview

The bolt has two halves, and the boundary between them is the port.

On the outside, `src/api/src/orgatex/` holds the adapter. It speaks the outside system's wire
format and nothing else does. The read side (bolt 011) is untouched; the write side is a new file
beside it, so the existing promise about `OrgatexPort` stands.

On the inside, `src/api/src/writeback/` holds the station's rules. It knows about the session, the
idempotency key, the pending item and the two states the operator sees, and it knows nothing about
HTTP, headers or status codes. It depends on the adapter through the port and on the pending store
through an interface, so both can be replaced without touching the rules.

### Completed Work

- [x] `src/api/src/orgatex/orgatex-write-port.ts` - the write side of the port: `OrgatexWritePort`,
      which extends the read port with the two write calls and changes nothing that is already there.
- [x] `src/api/src/orgatex/orgatex-write-types.ts` - the adapter's business types for the write side:
      the consumption, its components, the two states the station writes and the answer it gets back.
- [x] `src/api/src/orgatex/orgatex-client.ts` - the client learned the two write calls: it posts the
      consumption with the idempotency key in the header, patches the batch status, and translates the
      answers. The read methods are unchanged in behaviour.
- [x] `src/api/src/writeback/writeback-types.ts` - the station's own types: the write-back state, the
      result the operator sees, the weighed component and the pending item.
- [x] `src/api/src/writeback/idempotency-key.ts` - the derivation of the idempotency key from the
      session and the batch, as a versioned digest.
- [x] `src/api/src/writeback/pending-writeback-repository.ts` - the storage boundary for the one
      pending item a batch may have.
- [x] `src/api/src/writeback/testing/in-memory-pending-writeback-repository.ts` - the in-memory
      implementation of that boundary, used by the tests and by the running API.
- [x] `src/api/src/writeback/writeback-service.ts` - the business logic: posting, retrying, reading
      the state and moving the batch status on.
- [x] `src/api/src/writeback/writeback-routes.ts` - the routes the operator's UI drives.
- [x] `src/api/src/app.ts` - the write-back routes are mounted when the service is given.
- [x] `src/api/src/main.ts` - the write-back service is built and handed to the app.
- [x] `tests/live/writeback.live.ts` - a manual check of the whole cycle against a running Dummy
      OrgaTEX, including the outage and the recovery.
- [x] `.gitignore` - the state file the live script writes between its two halves.

### Key Decisions

- **The read port is not changed.** `OrgatexPort` keeps its three read methods byte-for-byte. The
  write calls live in a new interface that extends it. Bolt 017 fakes the read port in two test
  files, and adding to it would have broken both and edited another bolt's files.
- **The idempotency key is a digest of the session and the batch.** The session makes two weighings
  of the same batch different postings; the batch makes two batches different postings; the version
  tag makes a later derivation produce different keys instead of silently re-using old ones. The
  session id itself never leaves the API — only the digest goes to OrgaTEX.
- **A failed posting is a result, not an exception.** The write-back service catches the failure,
  stores the pending item and answers PENDING. The operator's batch is already weighed, so a
  failure must not stop it. The one thing that is raised is a status transition the outside system
  refuses, because there the local state genuinely must not change.
- **A retry repeats the stored posting, not a new one.** The stored item carries the components and
  the key, so a retry is the same posting under the same key. That is what makes a retry after a
  lost answer safe.
- **The pending item carries everything a retry needs.** Session, components, key, reason, time and
  attempt count. Nothing is lost when a retry fails again.
- **The unit of a component's actual weight follows the kind of the component.** The outside system
  states dyes in grams and auxiliaries in kilograms, so the adapter writes the actual weight the
  same way. The station itself only ever sees milligrams.
- **"No pending write-back" is a typed error, not a result.** It is a failure of the request, so it
  raises `WRITEBACK_NOT_PENDING` with a 404, in line with the house rule that expected outcomes are
  values and failures are typed errors.

### Deviations from Plan

- **The consumption component carries its kind.** The plan did not mention it, but the outside
  system states quantities by component kind, and without it the adapter would have to guess the
  unit from the magnitude. The kind is a fact about the component, not a unit on the quantity.
- **The write-back's own types live in a folder of their own.** The plan named the files; the
  folder `src/api/src/writeback/` follows the shape of `src/api/src/batches/` and
  `src/api/src/orgatex/`.
- **The pending store is in memory.** As the plan said. The interface is in place for the durable
  store, which the next bolt adds. A station that restarts during an outage would lose the pending
  item; this is a real gap and it is recorded rather than hidden.

### Dependencies Added

None. The key is hashed with the platform's `node:crypto`; the store is a plain map. No package was
installed.

### Developer Notes

- **The port that bolt 011 and bolt 017 depend on is unchanged.** If a later bolt needs to write
  through the read port, it must use `OrgatexWritePort` instead of widening `OrgatexPort`.
- **The live script writes `writeback-state.json`** between its `down` and `up` phases, so the
  process can be stopped while the outside system is down. The file is in `.gitignore`.
- **A JSON body of `null` is refused by Express's own body parser** before the route sees it, and
  the app's error handler answers 500. That is the app's existing behaviour and this bolt did not
  change it; an array body does reach the route and is refused with a 400.
- **The write-back routes need a signed-in operator**, because the session is what the idempotency
  key is derived from.
- **`main.ts` uses the in-memory pending store.** When the durable store arrives, only that one
  line changes.
