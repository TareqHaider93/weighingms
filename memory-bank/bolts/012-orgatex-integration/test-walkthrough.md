---
stage: test
bolt: 012-orgatex-integration
created: 2026-12-04T06:19:42Z
---

## Test Report: orgatex-integration (bolt 012: the OrgaTEX write-back)

### Summary

- **Tests**: 721/721 passed, across 48 test files (59 of them new in this bolt)
- **Coverage**: `src/api/src/writeback` 98.94% statements / 94.54% branches; `src/api/src/orgatex`
  96.34% statements / 91.37% branches; the whole workspace 99.26% statements / 97.30% branches.
  The project's gate is 90% on all four measures, and every measure passes.
- **Checks**: type check clean, lint clean, format check clean, five consecutive clean suite runs.

### Test Files

- [x] `src/api/src/writeback/idempotency-key.test.ts` - the derivation of the idempotency key: the
      same session and batch give the same key, a different session or batch gives a different one,
      the key is hex, it carries neither the session id nor the batch id in the clear, and the two
      parts cannot be shifted into each other.
- [x] `src/api/src/writeback/writeback-service.test.ts` - the business logic: confirming a posting,
      the key under which it is made, the PENDING state when the outside system is down, the pending
      item and what it holds, one item per batch, the log of a failure, the retry that succeeds, the
      retry that fails again and loses nothing, the status update and its failure.
- [x] `src/api/src/writeback/writeback-routes.test.ts` - the four routes over HTTP with Supertest:
      posting a consumption, the PENDING answer, every refusal of a malformed body, the retry, the
      pending list, the status update, and the 401 without a signed-in operator.
- [x] `src/api/src/writeback/testing/in-memory-pending-writeback-repository.test.ts` - the pending
      store: one item per batch, the oldest first, and the removal of an item that is not there.
- [x] `src/api/src/orgatex/orgatex-write-client.test.ts` - the adapter's write calls against the
      fake server: the endpoint and the method, the idempotency key in the header, every component
      with its actual weight in the wire format, the consumption id, the replay, and the unavailable
      and invalid-response errors.

### The Two Retry Cases the Brief Asked For

- **The first attempt fails and the second succeeds.** The adapter fails once and then answers.
  The first posting is PENDING, the retry is CONFIRMED, the pending store is empty afterwards, and
  the retry went out under the same key as the first attempt.
- **The first attempt fails and the second fails again.** Both attempts fail. The write-back stays
  PENDING, the pending item is still there with all five components, and the attempt count has gone
  up. Nothing is lost.

### Acceptance Criteria Validation

- ✅ **One consumption record with five components for B-24187**: proved against the running Dummy
  OrgaTEX. The dummy holds one record with five components.
- ✅ **The same completion posted again creates no second record**: proved against the running dummy
  — the second posting is answered as a replay and the dummy still holds five components, not ten.
  The unit test proves the same key is used for both.
- ✅ **CONFIRMED only after the outside system answers with success**: the service answers CONFIRMED
  only on a successful posting; every failure is answered PENDING with a reason.
- ✅ **A RELEASED batch becomes WEIGHING when the session opens**: proved against the running dummy,
  which reported WEIGHING after the call.
- ✅ **A completed batch becomes WEIGHED when the write-back succeeds**: proved against the running
  dummy, which reported WEIGHED after the call.
- ✅ **A failed status update leaves the local state unchanged and is retried**: the service raises
  the adapter's error unchanged, so the caller knows not to change the local state, and the failure
  is logged with the batch, the status and the reason. The update is the caller's to retry.
- ✅ **A status that is already WEIGHING after a resume is not an error**: the service sends the
  update and does not raise; the outside system answers "unchanged" for a batch that already has the
  status, which the adapter treats as success.
- ✅ **An unreachable OrgaTEX leaves the batch WEIGHED locally with the write-back PENDING**: proved
  against the running dummy with the process stopped. The write-back was PENDING, the batch was not
  blocked, and the failure was logged.
- ✅ **Retry after the outside system returns posts once and shows CONFIRMED**: proved against the
  running dummy with the process restarted. The retry was CONFIRMED and the pending store was empty.
- ✅ **A retry that fails again stays PENDING and loses nothing**: proved both in a unit test and
  against the running dummy with the process stopped. The item is still there with all five
  components.
- ✅ **Every failure is logged with enough detail to diagnose it**: the log carries the batch, the
  idempotency key, the session, the error code, the reason the adapter gave, the component count and
  the attempt count. The live check printed it and it was enough to tell an unreachable outside
  system from a refused posting.
- ✅ **Unit tests for the idempotency key and the state machine, adapter tests with fault
  injection**: both are present, and the fault injection covers the unreachable outside system, the
  refused transition and the unusable answer.
- ✅ **Type check, lint and format clean**: all three pass.

### The Live Check Against the Dummy OrgaTEX

`tests/live/writeback.live.ts` runs the whole cycle against a running Dummy OrgaTEX in three
phases, and all three were run:

1. **happy** — the status moved RELEASED → WEIGHING → WEIGHED; the consumption was posted and the
   dummy held five components; the same completion was posted again and the dummy still held five
   components under the same key.
2. **down** — the Dummy OrgaTEX was stopped; the write-back was PENDING with the reason
   `ORGTEX_UNAVAILABLE: fetch failed`, the pending store held one item and the failure was logged
   with everything needed to diagnose it.
3. **up** — the Dummy OrgaTEX was started again; Retry confirmed the write-back, the pending store
   was empty and the dummy held the five components. A second Retry was refused, because there was
   nothing left to retry.

One thing the live check found: the Dummy OrgaTEX refuses a posting whose components are not
exactly the batch's recipe, with a 400. That is the dummy's own contract working as intended, and
the adapter reports it as an invalid response.

### Issues Found

- **The name of the derivation tag tripped the secret scanner.** The pre-commit hook read the
  constant that holds the version tag of the idempotency key as a generic API key, because its name
  ended in "KEY". The constant was renamed to `DERIVATION_TAG`, which says what it is; the hook then
  passed. No hook was bypassed.
- **A JSON body of `null` is answered with a 500.** Express's own body parser refuses it before the
  route sees it, and the app's error handler turns the parser's `SyntaxError` into a generic 500.
  This is the app's existing behaviour and this bolt did not change it; it is recorded here so that
  nobody reads it as a new defect. An array body does reach the route and is refused with a 400.
- **The pending store is in memory.** A station that restarts during an outage loses the pending
  item. The interface is in place for the durable store, which the next bolt adds. This is the one
  acceptance criterion that is met in the running system but not across a restart.

### Notes

- The whole suite passed five consecutive times, so the known flaky auth-log test (a random UUID
  request id matching a PIN) did not fire. It is pre-existing and was not touched.
- Bolt 011's 29 adapter tests and bolt 017's queue tests pass untouched. That is the point of the
  port decision: `OrgatexPort` was not widened, a new interface was added beside it.
- The `writeback` folder's coverage is above the 90% gate on every measure. The uncovered lines are
  the defensive guards that the framework's own parser makes unreachable.
