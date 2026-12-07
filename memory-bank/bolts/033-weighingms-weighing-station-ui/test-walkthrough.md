---
stage: test
bolt: 033-weighingms-weighing-station-ui
created: 2026-12-04T19:35:00Z
---

## Test Walkthrough: bolt 033 — the supervisor screens

### Summary

The web package gains **eight test files and ninety-one tests**, all passing. The repository's whole
suite is **189 files and 3028 tests, all passing**. The web type check, the lint and the format
check are clean.

The three rules the user singled out are each proved at the level where they matter, and the fourth
— the one added to the plan — is proved in **three** places:

1. **The only role check is the session's own.** `supervision-role.test.ts` asserts that the rule
   reads `operator.role` and nothing else.
2. **An operator's session causes zero API calls — not even a started one.**
   `expect(client.calls).toEqual([])`, in the hook test *and* in the screen test.
3. **A 403 is a refusal and never signs the operator out.** The session store is asserted to still
   hold the operator and the token after the refusal.
4. **An invalid or inverted range surfaces the API's rejection and is visually distinct from the
   genuine empty-range case.** Asserted at the hook level, at the panel level and at the screen
   level.

**One real defect was found by the tests and fixed in the production code:** the report panel
rendered the report whenever `report !== null`, even when an error was on the screen. A report
beside a refusal would be read as the answer to the range that was just asked for. The panel now
renders the report only when there is no failure.

### What Was Run

| Check | Command | Result |
|---|---|---|
| The whole repository's suite | `pnpm exec vitest run --project shared --project api --project web --reporter=dot` | 189 files, 3028 tests, all passing |
| The supervisor suite | `pnpm exec vitest run --project web src/web/src/features/supervisor src/web/src/api/supervision.test.ts --reporter=dot` | 8 files, 91 tests, all passing |
| The web type check | `pnpm --filter @weighingms/web run typecheck` | clean |
| Lint | `pnpm exec eslint .` | clean |
| Format check | `pnpm exec prettier --check .` | "All matched files use Prettier code style!" |

**Vitest 5 note.** The `basic` reporter does not exist in Vitest 5, so `dot` is used throughout.

### The Test Files

| File | Tests | What it covers |
|---|---|---|
| `src/web/src/api/supervision.test.ts` | 8 | The two paths, the query parameters, the empty list, the counts, the unaudited count. |
| `src/web/src/features/supervisor/supervision-role.test.ts` | 4 | Supervisor yes, operator no, nobody no, and that the rule reads the session and nothing else. |
| `src/web/src/features/supervisor/supervisor-format.test.ts` | 14 | The kilograms, the tolerance band, the dates, the default range, the calendar-day shape, the inverted range. |
| `src/web/src/features/supervisor/use-supervisor-progress.test.tsx` | 12 | The read on open, the refresh, no polling, a failed read, a 403, the API's reason, and no call at all. |
| `src/web/src/features/supervisor/use-supervisor-report.test.tsx` | 11 | Nothing asked until a range is given, the range sent verbatim, the empty report as an answer, the refused range, the other failures, and no call at all. |
| `src/web/src/features/supervisor/SupervisorProgressTable.test.tsx` | 8 | The caption, one row per batch, the "n of N", the write-back's state and reason, the batch's state, no rows. |
| `src/web/src/features/supervisor/SupervisorReportPanel.test.tsx` | 14 | The default range, the asked range, the counts, the empty state, the unaudited notice, the refusal's shape, and no report after a refusal. |
| `src/web/src/features/supervisor/SupervisorScreen.test.tsx` | 20 | AC1, AC2, AC3, the 403, the invalid range, and the report's table. |
| **Total new** | **91** | in 8 files |

### The Criterion the Tests Exist For: The Operator Is Not Offered, and Causes No Call

The story says "Given an `OPERATOR` session, when the screens are requested, then they are not
offered". The requirement the user tightened is stronger than "no call resolves": **no call is even
*started***. So the assertion is on the client's call log, and it is `toEqual([])` — not a count of
zero on a resolved promise.

At the hook level:

```
it("starts no call at all", async () => {
  const client = clientAnswering();

  const { result } = renderHook(() =>
    useSupervisorProgress({ client, isEnabled: false }),
  );

  await act(async () => {
    await Promise.resolve();
  });
  expect(client.calls).toEqual([]);
  expect(result.current.batches).toEqual([]);
});
```

And again at the screen level, where the role check, the two hooks and the rendering are all in
play at once:

```
it("makes no API call at all", async () => {
  // The requirement is stronger than "no call resolves": not a single request may be started.
  const client = clientAnswering();

  renderScreen(client, OPERATOR);

  await waitFor(() => {
    expect(screen.getByText("These screens are for supervisors.")).toBeInTheDocument();
  });
  expect(client.calls).toEqual([]);
});
```

**The refresh is proved too**, because a hook that refuses to start a read on open could still
start one when the supervisor presses the key: "starts no call when the supervisor asks for a
refresh either".

**The role rule itself is proved to read the session and nothing else:**

```
it("reads the role the session already holds, and nothing else", () => {
  // The rule takes the operator the session holds and compares one field of it. It has no token,
  // no store and no call of its own: there is no second auth mechanism here.
  const operator = { ...OPERATOR };
  expect(maySeeSupervisorScreens(operator)).toBe(false);

  const promoted = { ...operator, role: "SUPERVISOR" as const };
  expect(maySeeSupervisorScreens(promoted)).toBe(true);
});
```

There is **no second sign-in** in the screen and the tests would not notice one if there were —
which is exactly why the rule is a pure function in one file with one test file of its own.

### A 403 Is a Refusal, and It Never Signs the Operator Out

The API answers **403**, not 401, on purpose: the person is signed in at the station and must not
be confused with being signed out. The screen's session is therefore asserted to be **intact**
after the refusal:

```
it("is not signed out by the refusal", async () => {
  // The screen refuses the view; it does not end the session. The API's own comment says the
  // person is signed in and must not be confused with being signed out.
  const client = clientAnswering();
  const { session } = renderScreen(client, OPERATOR);

  await waitFor(() => {
    expect(screen.getByText("These screens are for supervisors.")).toBeInTheDocument();
  });
  expect(session.getOperator()).not.toBeNull();
  expect(session.getToken()).toBe("token-123");
});
```

The same is proved for a **supervisor** whose session the server refuses mid-use, because that is
the case where a naive implementation would clear the session:

```
it("is shown as a refusal and does not sign the supervisor out", async () => {
  const client = clientAnswering({ progressForbidden: true });
  const { session } = renderScreen(client, SUPERVISOR);

  await waitFor(() => {
    expect(screen.getByText("These screens are for supervisors.")).toBeInTheDocument();
  });
  expect(session.getOperator()).not.toBeNull();
  expect(session.getToken()).toBe("token-123");
});
```

**A 403 is also proved not to look like an empty period**, because that is the other way a refusal
can be misread:

```
it("is not shown as an empty period", async () => {
  // A refusal and a period that holds nothing must never look the same.
  ...
  expect(
    screen.queryByText("There are no exceptions in this period."),
  ).not.toBeInTheDocument();
});
```

### The Added Requirement: An Impossible Range Is Not an Empty Period

This is the risk the user named: *"Conflating 'you asked for something impossible' with 'nothing
happened' is the risk on this screen."* It is proved in three places.

**At the hook level**, the empty report is an **answer**:

```
it("shows an empty report as an answer, and not as a failure", async () => {
  // The story's edge case: "No data in the range → Empty state". A good range that holds
  // nothing is an answer, and the screen must not dress it as a refusal.
  ...
  expect(result.current.report).not.toBeNull();
  expect(result.current.report?.exceptions).toEqual([]);
  expect(result.current.error).toBeNull();
});
```

And the refused range is a **failure** that leaves no report behind:

```
it("leaves no report behind when a later range is refused", async () => {
  // A report that stayed on the screen after a refusal would be read as the answer to the range
  // that was just asked for, and it was not.
  ...
  expect(result.current.error).toBe("invalidRange");
  expect(result.current.report).toBeNull();
});
```

**The API's own rejection is surfaced, with the API's own reason.** The server answers an
impossible range with **400 `SUPERVISOR_DATE_RANGE_INVALID`** and puts the reason in
`details.reason`; the screen shows that reason rather than re-deriving the rule:

```
it("surfaces the API's own refusal of the range", async () => {
  const client = clientAnswering(undefined, {
    error: {
      code: "SUPERVISOR_DATE_RANGE_INVALID",
      message: "The date range is not valid",
      details: { reason: "the range must not end before it starts" },
    },
    status: 400,
  });

  const { result } = renderHook(() => useSupervisorReport({ client }));
  await act(async () => {
    await result.current.requestReport("2026-12-01", "2026-12-03");
  });

  expect(result.current.error).toBe("invalidRange");
  expect(result.current.reason).toBe("the range must not end before it starts");
  // The refusal is not an empty period: there is no report at all.
  expect(result.current.report).toBeNull();
});
```

**The screen refuses the range it can see is impossible, without asking the server** — an inverted
range and a range that is not a pair of calendar days both cost no round trip:

```
it("refuses an inverted range without asking the server", async () => {
  ...
  expect(result.current.error).toBe("invalidRange");
  // No report is shown, so a refusal can never be read as an empty period.
  expect(result.current.report).toBeNull();
  expect(client.calls).toEqual([]);
});
```

**At the panel level**, the two are told apart by **shape**, which is what tells them apart at a
glance:

```
it("shows the refusal of a range in the error shape", () => {
  ...
  const alert = screen.getByRole("alert");
  expect(alert.className).toContain("supervisor-range-error");
});
```

and the panel **shows no report at all** when the range was refused:

```
it("shows no report at all when the range was refused", () => {
  ...
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});
```

**At the screen level**, the refusal and the empty state are never on the screen together:

```
it("is shown as a refusal, and not as a period that held nothing", async () => {
  // The risk on this screen: conflating "you asked for something impossible" with "nothing
  // happened". The two are shown in different words and in different shapes.
  ...
  expect(
    screen.queryByText("There are no exceptions in this period."),
  ).not.toBeInTheDocument();
});
```

```
it("is shown in the error shape, and not in the empty state's shape", async () => {
  // The empty state is a notice; the refusal of a range is an error. The shapes are what tell
  // the two apart at a glance.
  ...
  const alert = await screen.findByRole("alert");
  expect(alert.className).toContain("supervisor-range-error");
  expect(alert.className).not.toContain("supervisor-empty");
});
```

### The Defect the Tests Found

**The report panel rendered a report beside a refusal.** The panel's guard was
`report !== null ? (...) : null`, so a report that was still on the screen after a failure would
have been shown next to the error. The hook already cleared the report in the catch, so the two
could not normally be on the screen together — but the rule is the important one, and the rule
belongs in the view as well as in the flow:

```
{report === null || error !== null ? null : (
  // the counts, the unaudited notice, the empty notice and the table
)}
```

The test that found it is "shows no report at all when the range was refused", and the fix is the
honest one: the rule is now stated twice, once where the state is kept and once where it is drawn.

### The Tests That Were Wrong

**Six supervisor screen tests failed on the first run, and all six were wrong in the same way.**

`userEvent.type()` does not work on `<input type="date">` in jsdom: the field stayed empty, the
local shape check refused the empty range, the request never reached the API, and the assertions
about the report found nothing.

**The fix was not to weaken the check.** The screen was given a **`now?: Date` prop** — threaded
through `SupervisorScreen` → `SupervisorReportPanel` — so the form opens on a known day, and the
test sets the fields the way a browser does, with `fireEvent.change`, rather than by typing
characters into a date field:

```
function setRange(from: string, to: string): void {
  fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("To"), { target: { value: to } });
}
```

The form opening on **today's date, twice** is then proved:

```
it("opens the form on a range that is already a question", async () => {
  // The form opens on today's day, twice: one day is a perfectly good question, and a form that
  // opened empty would ask for nothing at all.
  ...
  expect(screen.getByLabelText("From")).toHaveValue("2026-12-04");
  expect(screen.getByLabelText("To")).toHaveValue("2026-12-04");
});
```

**One assertion was ambiguous and was scoped.** "Found multiple elements with the text: JET-04" —
both test batches share a machine and a shade. The assertion was scoped to the first row with
`closest("tr")` and `within(row)`, which is also what a supervisor's eye does.

### The Range Is the Server's Rule

The range is sent **exactly as it was written**, and the test asserts the exact query string:

```
expect(client.calls).toEqual([
  {
    method: "GET",
    path: "/supervisor/report?from=2026-12-01&to=2026-12-03",
  },
]);
```

**A same-day range is not an inverted range**, and that is proved in the format test, because a
range that ended before it starts is a different fault from a range of one day:

```
it("is not a range whose two days are the same", () => {
  // One day is a perfectly good question.
  expect(isInvertedRange("2026-12-01", "2026-12-01")).toBe(false);
});
```

**The report is not asked for until a range is given**, because a report for a range nobody has
named is not a question:

```
it("asks for nothing until a range is given", async () => {
  // A report for a range nobody has named is not a question.
  ...
  expect(client.calls).toEqual([]);
  expect(result.current.report).toBeNull();
});
```

### The Weight Is in Kilograms, and the Column Says So

The report's exception carries milligrams and no `kind`, so the screen shows the station-wide unit
(D-1) and **names it in the column's own header**:

```
it("shows the weight in kilograms, and names the unit in the column", async () => {
  // The report's exception carries milligrams and no `kind`, so the screen shows the
  // station-wide unit (D-1) and puts the unit in the column's own name.
  ...
  expect(screen.getByText("1.252")).toBeInTheDocument();
  expect(screen.getByText("1.240 – 1.246")).toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "Actual (kg)" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "Tolerance (kg)" }),
  ).toBeInTheDocument();
});
```

**This is the assumption, and the test is where it is visible.** The API type was **not** widened
with a `kind` the server does not send.

### The Server Is the Authority, and the Tests Show It

**The "n of N" is the server's arithmetic and is not re-derived** — the hook test asserts the
values the API sent, and says so:

```
it("shows the batches as the API answered them", async () => {
  ...
  // The "n of N" is the server's arithmetic and is not re-derived here.
  expect(result.current.batches[0]?.weighed).toBe(3);
  expect(result.current.batches[0]?.total).toBe(5);
  expect(result.current.batches[0]?.writeback.state).toBe("PENDING");
});
```

**The counts are the server's too**, and the empty report is an answer with zero counts rather
than a failure.

**A failed progress read clears the rows**, because a stale list is worse than an empty one:

```
it("leaves no stale rows when a later read fails", async () => {
  ...
  expect(result.current.batches).toEqual([]);
  expect(result.current.error).toBe("failed");
});
```

**The progress is not polled**, because the API's progress route reads through the outside system
on every call and a terminal left on all shift should not carry a second always-on timer:

```
it("does not poll the progress", async () => {
  ...
  expect(client.countOf("/supervisor/progress")).toBe(1);
});
```

**The unaudited notice is proved in both directions** — it appears when the count is above zero and
does not appear when every override left an audit event, so a supervisor is never shown a notice
about a gap that is not there.

### The Failure Modes Are Told Apart

Four failures have four words, and each is proved:

| Failure | What the screen says | Proved by |
|---|---|---|
| The station cannot be reached | "unavailable" | the hook test and the screen test |
| Anything else that failed | "failed" | the hook test |
| The session's role was refused (403) | "forbidden" — a refusal, not a sign-out | the hook test and the screen test |
| The range cannot be answered | "invalidRange" — with the server's reason | the hook test, the panel test and the screen test |

**The reason the API gave is shown**, because the server puts the *reason* in `details.reason` and
the *sentence* in the message:

```
it("shows the reason the API gave", async () => {
  ...
  expect(result.current.reason).toBe("The outside system is down");
});
```

### Notes

- **The tests were written test-first**, per the coding standard, and run only after the plan
  stated that they would and the user approved.
- **No package was installed, no container was built and no database was touched.** The screen
  reads the API bolt 032 built; nothing about the server changed.
- **`src/api/**` is not modified.** This bolt is the web half of the supervisor screens, and the
  server half was bolt 032's.
- **No test waits and none of them can be flaky.** There is no `sleep` and no `Date.now()` in any
  of them: the date is injected through the `now` prop, and the fake client's answers are fixed.
- **The no-literals rule is proved by the repository's own test**, and it was **not** weakened: the
  six technical strings the new code needed were added to `ALLOWED_STRINGS` and every *word* went
  into `en.ts`.
- **The API's typecheck failures on `main` are pre-existing and outside this bolt** — the
  `weighing-session-resume-service.test.ts` and Prisma `weighingSession` errors. They were
  confirmed on the main checkout and are reported rather than silently fixed.

### The Open Point

**The report's exceptions carry no chemical kind, so the weight is shown in kilograms whatever the
chemical is.** The station-wide unit is kilograms (D-1), and the column names it, so nothing on
the screen is ambiguous. But a dye weighed in grams is shown in kilograms, and a supervisor reading
a dyehouse's report has to do that conversion in their head. This is a gap in the **API's**
report, not in the screen: `SupervisorException` has no `kind`, and this bolt did not invent one.
If a later bolt adds the kind to the report, the formatting can be widened additively then, beside
`kilogramsText` — the way every other widening in this repository was done. It is recorded here
rather than carried silently.
