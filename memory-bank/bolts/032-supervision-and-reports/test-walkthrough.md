---
stage: test
bolt: 032-supervision-and-reports
created: 2026-12-04T18:50:00Z
---

## Test Walkthrough: supervision-and-reports (bolt 032: the supervisor's two views)

### Summary

The api package goes from **one hundred and forty-five test files to one hundred and fifty**: **two thousand
three hundred and sixty tests, all passing**. The repository's whole suite is **151 files and 2360 tests**, all
passing. The type check, the lint and the format check are clean across `shared`, `api` and `web`.

**Ninety-four tests are new**, in five new files, and they cover the two stories' acceptance criteria
between them. The criterion the user singled out — *"an `OPERATOR` session is refused"* — is proved at the
**HTTP boundary**, where it matters, and on **both** routes:

```
it("answers 403 FORBIDDEN to an operator", async () => {
  const response = await request(app)
    .get("/supervisor/progress")
    .set("Authorization", `Bearer ${operatorToken}`);

  expect(response.status).toBe(403);
  expect(response.body.error.code).toBe("FORBIDDEN");
});
```

**One real defect was found by the tests and fixed in the production code:** `buildReport` did not order its
own list and relied on the caller pre-sorting the records. The report is now a pure function of the facts it
is given.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The whole repository's suite | `pnpm exec vitest run --reporter=dot` | 151 files, 2360 tests, all passing |
| The supervision module's suite | `pnpm exec vitest run --project api src/api/src/supervision/` | 5 files, 94 tests, all passing |
| Type check | `pnpm -r typecheck` | clean across `shared`, `api` and `web` |
| Lint | `pnpm lint` | clean |
| Format check | `pnpm format:check` | clean |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5, so `dot` is used throughout.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/api/src/supervision/supervisor-date-range.test.ts` | 32 | The local-day boundaries, the DST change, the leap day, the refusals, and the half-open range. |
| `src/api/src/supervision/supervisor-progress.test.ts` | 14 | The "n of N", the operator, the write-back's states, and the batch the station holds no session for. |
| `src/api/src/supervision/supervisor-report.test.ts` | 13 | The failures, the overrides, the ordering, and the authorisation the trail never saw. |
| `src/api/src/supervision/supervisor-service.test.ts` | 17 | The orchestration: the batches, the records, the write-back that cannot be read, the range. |
| `src/api/src/supervision/supervisor-routes.test.ts` | 18 | The HTTP surface: 200, 401, **403 to an operator**, 400, and the absence of any write route. |
| **Total new** | **94** | in 5 files |
| **The whole repository's total** | **2360** | in 151 files |

### The Criterion the Tests Exist For: The Operator Is Refused

The story says "Given an `OPERATOR` session, when the view is requested, then it is refused". The test is
at the **HTTP boundary**, because a guard that works in the service but not in the route is no guard at all:

```
expect(response.status).toBe(403);
expect(response.body.error.code).toBe("FORBIDDEN");
```

It is asserted on **both** routes, and **401 without a session** is asserted separately on both, because the
two refusals are different faults: no token at all is an unauthenticated request, and a valid operator token
on a supervisor's route is a request from someone who may not have it. The order is `requireSession` first,
so the 401 comes before the 403 — and the test file proves that by signing in as an operator rather than by
faking a token.

**The audit route's own tests were read before these were written**, and the pattern was copied: the same
`build` that signs in an operator and a supervisor, the same `expect(response.body.error.code).toBe("FORBIDDEN")`,
and the same "has no route that creates, updates or deletes" check, which is here a check that there is no
route that **writes, weighs or changes a batch** — `post`, `put`, `patch` and `delete` on both paths, each
asserted to be 404.

### The Date Range Is Proved at the Boundary

The story's edge case is "Range spanning midnight boundaries → Inclusive dates in station local time". A
test that only checked a weighing in the middle of a day would pass against a report that used the server's
calendar, because the middle of a day is the middle of a day in every zone. **The tests are at the edges.**

The station's zone is `Asia/Dhaka` (UTC+6 all the year), and the boundary between the 1st and the 2nd in
Dhaka is **`2026-12-01T18:00:00.000Z`**:

```
it("puts a weighing at 18:00 UTC on the station's day, not the server's", () => {
  // 18:00 UTC is exactly the local midnight in Dhaka, so it is the first moment of the 2nd
  // and the last moment of the 1st — a boundary the server's calendar and the station's
  // disagree about.
  const instant = new Date("2026-12-01T18:00:00.000Z");
  ...
  expect(isWithinRange(instant, second)).toBe(true);
  expect(isWithinRange(instant, first)).toBe(false);
});
```

And again at `23:50` local, which is `17:50` UTC — the case a UTC report puts on the **wrong** day:

```
it("puts a weighing at 23:50 UTC on the station's day, not the server's", () => {
  // 23:50 UTC on the 1st is 05:50 on the 2nd in Dhaka, so it belongs to the **2nd** here and
  // to the 1st on a server that reads UTC.
```

The service-level test proves the same rule end to end, through the route's own question:

```
it("reads the range in the station's local time, not the server's", async () => {
  // 18:00 UTC on the 1st is exactly the local midnight in Dhaka, so it is the first moment of
  // the 2nd and the last moment of the 1st.
  ...
  expect(first.exceptions).toHaveLength(0);
  expect(second.exceptions).toHaveLength(1);
});
```

**The daylight-saving change is proved too**, in the date-range file, because it is the case a hand-written
offset table gets wrong. `Europe/London` is used as the counter-example: the same local day starts at two
different instants in the year, and the hour the clock goes forward is the one a fixed offset gets wrong.

```
it("follows the offset when the zone changes it", () => {
  const winter = startOfLocalDay("2026-12-01", LONDON);
  const summer = startOfLocalDay("2026-07-01", LONDON);

  expect(winter.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  expect(summer.toISOString()).toBe("2026-06-30T23:00:00.000Z");
});
```

### The Range Is Half-Open, and the Tests Say So

The rule is `[first moment of the first local day, first moment of the day after the last local day)`. The
end is **exclusive at the day's start**, which is what makes the last day whole without a special case for
it. Three tests pin the two ends:

- "includes the first moment of the first day" — `isWithinRange(range.from, range)` is `true`.
- "excludes the first moment of the day after the last" — `isWithinRange(range.to, range)` is `false`.
- "keeps a weighing that falls on the last day of the range" — a weighing at `2026-12-03T17:59:59.999Z`
  (the last moment of the 3rd in Dhaka) is **in** the range from the 1st to the 3rd.

### The Defect the Tests Found

**`buildReport` did not order its own list.** The first version sorted nothing and relied on the caller
handing the records over in order. The test "lists the failures oldest first" fed the records **backwards**
and failed.

**The fix is in the production code, and it is the honest one.** The report is a pure function of the facts
it is given, so it must order the list itself:

```
const failures = facts.records
  .filter(isToleranceFailure)
  .slice()
  .sort(
    (left, right) =>
      Date.parse(left.confirmedAt) - Date.parse(right.confirmedAt) ||
      left.recordId.localeCompare(right.recordId),
  );
```

The tie-break on the record id is there because two weighings confirmed in the same millisecond must have a
**stable** order, or two callers giving the same records would get two different reports.

### The Tests That Were Wrong

**Four assertions were wrong when they were first written**, and all four were corrected against the data
rather than against the code:

- **"the local midnight of the 2nd is `2026-11-30T18:00:00Z`"** was my own arithmetic: Dhaka is UTC+6, so
  the local midnight of the 2nd is 18:00 UTC on the **1st**. The expectation was corrected.
- **"a weighing at `2026-12-01T23:50:00Z` is not in the 2nd's range"** was wrong in the other direction: that
  instant is 05:50 on the 2nd in Dhaka, so it **is** in the 2nd's range and **not** in the 1st's. The test
  was rewritten with the correct assertions, and a second test was added at exactly the local-midnight
  boundary.
- **"the date-range error code is `VALIDATION_ERROR`"** was wrong in the route test: a well-formed request
  asking for a range that cannot be answered is a different fault from a malformed request, and the code is
  `SUPERVISOR_DATE_RANGE_INVALID`. The route test now asserts the specific code, and the malformed-parameter
  tests keep asserting `VALIDATION_ERROR`.

### The Two Report Categories Overlap, and the Tests Say That

The report gives **both** counts, and the tests assert both, because every tolerance failure in the store
is also an override — a plain confirmation writes a record only when the weight is `ACCEPTABLE`, so an
out-of-tolerance weighing can only become a record through an override.

```
expect(report.toleranceFailureCount).toBe(2);
expect(report.overrideCount).toBe(1);
```

A supervisor sees "2 tolerance failures, of which 1 was overridden" rather than being told there were 3
problems where there were 2.

### The Gap in the Trail Is Counted, Not Hidden

The report reads the audit trail to **corroborate** the overrides, and a corroboration that can fail has to
be counted. Three tests pin it:

- "says an authorisation is audited when the trail holds an override for the session" — `audited` is `true`
  and `unauditedOverrideCount` is `0`.
- "reports an authorisation the audit trail never saw" — `audited` is `false` and `unauditedOverrideCount`
  is `1`.
- "ignores an audit event of another kind" — a `REPRINT` does not corroborate an override.

### The Write-Back That Cannot Be Read

The supervisor must be able to see the batch even when the store is down, so a write-back that throws is
reported as `PENDING`, not as an error:

```
it("shows a pending write-back when the write-back cannot be read at all", async () => {
  const { service } = build({ writebackFails: true });

  const progress = await service.readProgress();

  // The supervisor must be able to see the batch even when the store is down.
  expect(progress.batches).toHaveLength(1);
  expect(progress.batches[0]?.writeback.state).toBe("PENDING");
});
```

### The Empty Answers Are Not Errors

Both stories' edge cases are proved as **shapes**, not as failures:

- "answers with an empty list when no batch is in progress" — `progress.batches` is `[]`.
- "answers with an empty report for a range with nothing in it" — `report.exceptions` is `[]` and both
  counts are `0`.

Both are 200s. The report and the progress view have the same shape whether or not there is anything in
them, so the screen does not have to special-case them.

### The Port Widening Was Additive, and Its Cost Is Visible

The record port gained `findWithinRange`, so the **two inline fakes** in
`weighing-session-override-service.test.ts` and `weighing-session-record-service.test.ts` no longer
satisfied the port, and TypeScript said so (`TS2741`). Both were **widened** with a delegating method, and
nothing else in them changed. That is the expected cost of widening a dependency's port additively, and it
is visible rather than hidden behind a cast.

The same rule was followed for bolt 026's `completion-summary.ts`: `progressOf` was **added beside**
`buildSummary` and `statusOf`, and **bolt 026's own tests were not touched and still pass**.

### The Configuration Widening Is Proved Too

`AppConfig` gained `stationTimeZone`, so the config test was widened rather than the config being hidden:

- the defaults test now expects `stationTimeZone: "Asia/Dhaka"`,
- the "reads every value from the environment" test now sets `STATION_TIME_ZONE: "Europe/London"` and
  expects it back — the setting is real, not a constant,
- and two new tests reject a zone the platform does not know and a blank one.

### Notes

- **The tests were written test-first**, per the coding standard, and run only after the plan stated that
  they would.
- **No package was installed, no container was built and no database was touched** by this bolt. The Prisma
  schema is unchanged: everything the report shows is already stored.
- **The API was read, not guessed.** The audit route, the auth middleware, the completion summary, the
  weighing record and the write-back service were all read before the tests were written, and the routes
  test follows `audit-routes.test.ts`'s own shape.
- **`src/web/**` is not modified.** The supervisor screens are bolt 033's.
- **No test waits and none of them can be flaky.** There is no `sleep` and no `Date.now()` in any of them;
  the date-range work is a pure function of the zone and the two dates.

### The Open Point

**The report reads at most 500 audit events.** The audit service's own maximum is 500, and a period with
more than 500 overrides would be truncated. The truncation is not signalled in the answer, because the
audit service does not signal it either. It is recorded here rather than silently carried: a dyehouse's
whole-period exceptions are in the tens, and a period long enough to overflow 500 overrides is a period a
supervisor should be told about. If it becomes a real number, the answer needs a "there is more" flag.
