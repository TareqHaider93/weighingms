---
bolt: 026-weighing-session
created: 2026-12-04T17:30:00Z
status: accepted
amends: 023-weighing-session/adr-4-the-record-is-written-before-the-session-says-weighed.md
superseded_by:
---

# ADR-2: The result vocabulary of an overridden record is the measurement, not the decision

## Context

**ADR-4 of bolt 023** ("The record is written before the session says WEIGHED") pins the order of
the two writes: the record is appended first, the component is marked `WEIGHED` with the record's
id second, the answer is sent third. That order is right and this ADR does not touch it.

What ADR-4 says about the **result vocabulary** is a different matter. Its "Next bolts" section
reads:

> **Next bolts**: 024 (the supervisor override writes a record with a result of `OVERRIDDEN` and
> must follow the same order), 026 (the completion reads the components' states, and therefore
> depends on a `WEIGHED` component always having a record)

The sentence about bolt 024 turns on one word: **"a result of `OVERRIDDEN`"**. It says the
overridden weighing's record carries `OVERRIDDEN` in its `result` field. Bolt 024 did not write a
record at all, so the sentence described work that had not been done, and when bolt 026 — the first
bolt to need the record — picked it up, it found a genuine contradiction:

- The record's `result` holds the shared kernel's `WeightClassification`, which has exactly three
  values: `UNDER`, `ACCEPTABLE`, `OVER`.
- `OVERRIDDEN` is not one of them.
- The shared kernel is the single source of truth that **both the API and the UI classify against**
  (ADR-1 of bolt 001, the quantity brand, exists for that reason). Adding a fourth value to it
  would change a shared enum that the classifier, the confirmation gate, the surplus report of bolt
  025, the ticket and the supervision reports of bolt 032 all read.
- FR-26 says "the record result is `OVERRIDDEN` with the supervisor, reason and time" — but it also
  wants the supervisor, the reason and the time, which do not fit in a three-value enum of
  *measurements*.

So ADR-4's wording and the shared kernel cannot both be right as written. **ADR-1 of this bolt**
resolves it: the record carries the authorisation as its own `override` field and keeps its
three-valued `result`. The product accepted that on 2026-12-04.

What is left is the memory bank's own consistency. ADR-4 is `accepted` and it still says a record
has "a result of `OVERRIDDEN`", and ADR-4 is the ADR a later bolt reads when it writes a record.

## Decision

**ADR-4 stands in full except for one word in its "Next bolts" section.**

- The **order** ADR-4 pins — record first, session second, answer third, no transaction — is
  unchanged and still governs every path that writes a weighing record, including the supervisor
  override.
- The **result vocabulary** is corrected: an overridden weighing's record has a `result` that is the
  **measurement** — the classification of the authorised reading, `UNDER` or `OVER` — and its
  `override` field carries the **decision**: the supervisor, the reason and the time.
- `WEIGHING_RESULTS` and the shared kernel's `WeightClassification` keep exactly three values.
  `OVERRIDDEN` is not one of them and is not added.

This ADR amends ADR-4's *wording about the result*. It does **not** amend ADR-4's decision, and it
does not say ADR-4 was wrong: ADR-4's decision is about **when** to write, and it is right about
that. Only the vocabulary it used to describe a downstream bolt's record was off, because it had
been written before anyone had to decide the shape of that record.

### The shape

```ts
interface WeighingRecord {
  // … the weighing itself …
  result: "ACCEPTABLE" | "UNDER" | "OVER",   // the measurement — unchanged

  // the decision, kept off the measurement axis
  override?: {
    supervisorId, supervisorName,
    reason, authorizedAt,
  },
}
```

The record is **append-only and immutable**, exactly as it is today: the `override` is written once,
with the record, and a correction is a new record that names the original.

### Why the two axes are kept apart

`UNDER`, `ACCEPTABLE` and `OVER` answer **where did the weight fall relative to the band**.
`OVERRIDDEN` answers **how was this weighing accepted**. They are different kinds of fact and
neither implies the other: an out-of-tolerance weighing is either under or over, and bolt 024's own
gate reports the real classification (`UNDER` or `OVER`) alongside the result `OVERRIDDEN` — its
story's edge case says an override of an `UNDER` weight is "allowed, shown as such".

FR-26 needs **both** facts about the same weighing: the record has to say the material was short
*and* that a supervisor accepted it. A single `result` field can hold only one of them.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| Amend ADR-4 in place, editing its decision | One ADR to read | Rewrites an accepted decision so that it reads as if it had always been right; loses the fact that the vocabulary was a later correction | An ADR is a record of a decision at a time. The order and the vocabulary were decided at different moments, and the memory bank should show that |
| Supersede ADR-4 entirely with a new ADR | Clean | Throws away the order, which is still right and still needed by every bolt that writes a record | The order is unaffected by the vocabulary. Superseding would discard a correct decision along with the wrong word |
| **Amend one clause, keep the decision (chosen)** | ADR-4 keeps its authority over the order; the correction is visible; the history is honest | Two ADRs to read for the full picture | — |
| Add `OVERRIDDEN` to the shared kernel's `WeightClassification` | ADR-4's sentence becomes literally true | Changes a shared enum that the API **and the UI** classify against; makes the kernel claim a fourth possible *measurement*; forces the gate, the surplus report, the ticket and the supervision report to reason about a value that is not a measurement | A decision must not enter the enum that owns the measurements |
| A fourth value in `WEIGHING_RESULTS` only, leaving the kernel alone | ADR-4's sentence becomes literally true, and the kernel is untouched | Two vocabularies for the same axis; the API's `WEIGHING_RESULTS` and the shared kernel's `WeightClassification` would disagree, and every consumer would have to know which one it is reading | The record's `result` is the shared kernel's classification. A second list of results is a second source of truth |

## Consequences

### Positive

- The memory bank no longer contradicts itself: a bolt that reads ADR-4 for the **order** and ADR-2
  for the **vocabulary** gets the right answer from both.
- The shared kernel stays the single source of truth for the classification, so the API and the UI
  cannot drift apart on what `UNDER` means.
- The record says everything about an overridden weighing: the measurement (`UNDER`/`OVER`), the
  authorisation (who, why, when) and the weight itself (`actualMg`).
- The summary can answer "all within tolerance" with **NO** for a batch with an override, because it
  reads the presence of the `override` field — which is the story's edge case.

### Negative

- The record has one more field, and the Prisma model one more column.
- FR-26's wording ("the record result is `OVERRIDDEN`") is not literally satisfied by the `result`
  field. The **record** is marked overridden; its `result` field is not. The requirement's intent —
  that the record shows the override with the supervisor, the reason and the time — is met in full
  by the `override` field.

### Risks

- **A later bolt reads ADR-4's sentence and writes `OVERRIDDEN` as a result.** Mitigation: ADR-4's
  "Next bolts" section now points here, and the decision index's ADR-4 entry carries the amendment
  with it. The shared kernel's enum also makes the mistake a compile error rather than a runtime
  surprise.
- **A consumer of the shared kernel expects four values.** Mitigation: the enum still has three, so
  a consumer that switches on it exhaustively still compiles and still handles every case.

## Related

- **Stories**: 008-supervisor-override (the record it was supposed to write),
  011-complete-batch, 012-completion-summary-and-review
- **Requirements**: FR-26 (the record shows the override with the supervisor, reason and time),
  FR-31 (all fields shown are derived from stored records), D-7
- **Standards**: coding standards (typed errors, the repository pattern); data-stack standard (the
  record is a self-contained, immutable snapshot; the protected-model guard)
- **Previous ADRs**: ADR-1 of this bolt (the record carries the override as its own field — the
  decision this amendment gives effect to); ADR-4 of bolt 023 (the order, which stands);
  ADR-1 of bolt 001 (the shared kernel is the single source of truth for a quantity)
- **Next bolts**: 027 (the resume of an interrupted session), 030 and 032 (the UI's completion
  screen and the supervision reports, which read this summary and therefore read the `override`
  field)
