---
bolt: 026-weighing-session
created: 2026-12-04T15:00:00Z
status: accepted
accepted_at: 2026-12-04T17:30:00Z
superseded_by:
---

# ADR-1: The record carries the override as its own field

## Context

Bolt 026 builds the completion summary, and the summary is a **read model over the stored weighing
records**. That makes every question about a record a question this bolt has to answer.

One of them was left open by the bolts before it.

- **Bolt 023** wrote the immutable weighing record. Its `result` field holds the shared kernel's
  `WeightClassification`, which has exactly three values: `UNDER`, `ACCEPTABLE`, `OVER`.
- **Bolt 023's ADR-4** said that bolt 024 "writes a record with a result of `OVERRIDDEN`".
- **Bolt 024** wrote the supervisor override onto the **component** — the state becomes
  `OVERRIDDEN` and the authorisation (supervisor, reason, time, authorised reading) is stored there —
  and wrote **no record at all**.
- **The requirements** (FR-26, D-7) say "the record result is `OVERRIDDEN` with the supervisor,
  reason and time", and the unit brief's `WeighingRecord` attribute list includes an `override`.

So there is a gap: a component can be `OVERRIDDEN` with no record behind it. ADR-4 stated the
invariant "a `WEIGHED` component always has a record" and this bolt's completion depends on it —
extended to `OVERRIDDEN`. Without a record, an overridden component is **invisible to the summary**,
which is built from the records, and the story's "shows … per component: required, actual and status
… plus … overrides" cannot be met.

The question is therefore not *whether* an overridden weighing gets a record — it must — but **what
the record looks like**.

### The two candidate shapes

- **(a) A separate `override` field on the record.** The `result` stays one of the three
  `WeightClassification` values, and the record gains an `override` carrying the supervisor, the
  reason, the time and the authorised reading.
- **(b) A fourth `WEIGHING_RESULTS` value, `OVERRIDDEN`.** The `result` field itself becomes the
  decision, and the record has no separate authorisation field (or a reduced one).

### Why the two are not the same thing

`UNDER`, `ACCEPTABLE` and `OVER` answer the question **where did the weight fall relative to the
band**. `OVERRIDDEN` answers a different question: **how was this weighing accepted**.

The information is not redundant and neither one implies the other. An out-of-tolerance weighing is
either under or over — bolt 024's own gate reports the real classification (`UNDER` or `OVER`)
alongside the result `OVERRIDDEN`, and the story's edge case for bolt 024 says an override of an
`UNDER` weight is "allowed, shown as such".

FR-26 needs **both** facts about the same weighing: the record has to say the material was short
(`UNDER`), *and* that a supervisor accepted it. Under shape (b) the single `result` field can only
hold one of them, so the classification has to be lost or moved somewhere else.

## Decision

**The record carries the override as its own field. The shared kernel is not changed.**

*Accepted by the product on 2026-12-04, after this ADR was put forward as `proposed` for exactly
this decision.*

- `WeighingRecord` gains an `override` field: `supervisorId`, `supervisorName`, `reason` and
  `authorizedAt`, or `null` for a weighing accepted on its weight.
- `WEIGHING_RESULTS` stays exactly as it is — `ACCEPTABLE`, `UNDER`, `OVER` — and so does the shared
  kernel's `WeightClassification`. **No fourth classification value is invented.**
- An overridden weighing's record has `result` equal to the **classification of the authorised
  reading** (`UNDER` or `OVER`) and an `override` that is not null. It is never `ACCEPTABLE`.
- A record is "an overridden record" exactly when its `override` is not null. That is the rule the
  summary, the ticket's status line and the "all within tolerance" answer all read.

The record's `override` is part of the **immutable snapshot**: it is written once, with the record,
and a correction is a new record that names the original — exactly as every other field of the
record behaves.

### The authorised reading is not carried twice

The authorised reading is **already** on the record, as `actualMg` — it is the reading that was
weighed, and the override authorised *that* reading. Carrying it a second time inside `override`
would put the same number in two places, and two places that could disagree. The authorisation
therefore carries only what the record does not already say: **who** authorised it, **why** and
**when**.

This is also why the record's `override` says nothing about the weight: the weight is the
measurement, and the measurement is `actualMg` and `result`.

### Why the shared kernel is not touched

`WeightClassification` is the outcome of comparing a reading against a target and a tolerance. The
classifier has no notion of "overridden": a reading is exactly one of under, acceptable or over,
and that stays true. Bolting `OVERRIDDEN` onto the enum would make the kernel claim a fourth
possible *measurement*, and it would force every consumer of the classification — the gate, the
surplus report of bolt 025, the ticket — to reason about a value that is not a measurement.

The decision and the measurement are different kinds of fact, and the record is a wide enough place
to keep both.

## Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| (a) A separate `override` field on the record (chosen) | Keeps the classification and the authorisation both; the shared kernel is untouched; the ticket, the summary and the "all within tolerance" rule all read one fact | One more column on the record | — |
| (b) A fourth `WEIGHING_RESULTS` value `OVERRIDDEN` | Matches ADR-4's wording literally; one field | Loses the classification, so the record can no longer say the material was short; changes a shared kernel enum that the classifier, the gate and the surplus report all read | FR-26 needs both facts and one field cannot hold both |
| (c) No record for an overridden weighing, and the summary reads the session's components | Nothing changes in the record; the summary would read the session | The summary would no longer be a read model over the records — it would read working state, and a recipe edited after the weighing would change the summary; the summary's story says "all fields shown are derived from stored records" | FR-31 says the summary is derived from stored records; ADR-4's invariant would have to be abandoned |
| (d) A separate **override record** — a second immutable record type for the authorisation | Keeps the weighing record exactly as it is; the authorisation is its own fact | Two records to join for every read of an overridden weighing; the repository, the summary's rule and the ticket's status line all have to join them; the record store's port grows a second append for one case | The override belongs to the weighing it authorised, exactly as the container and the lot belong to the record's snapshot |
| (e) An `OVERRIDDEN` classification **only** in the API layer, mapped onto the stored `result` | The kernel stays clean | The stored record loses the classification; the mapping is invisible and lies in the wrong layer | The stored fact is what the summary must show |

## Consequences

### Positive

- The shared kernel is untouched: `WeightClassification` stays a three-value enum and the classifier
  is unaffected.
- An overridden weighing's record says everything about it: the target, the actual, the band, **the
  measurement** (`UNDER`/`OVER`) and **the authorisation** (who, why, when).
- The summary, the ticket's status line and the "all within tolerance" answer all read **one** fact:
  the presence of an override.
- The record stays a single immutable snapshot, so ADR-4's persist-before-report order applies to the
  override exactly as it applies to a confirmation.

### Negative

- The record has one more field, and the Prisma model one more column.
- ADR-4's wording — "a record with a result of `OVERRIDDEN`" — is **not** literally true. The
  record's result is the classification; the record is marked as overridden by its `override` field.
  ADR-2 of this bolt amends ADR-4's wording; the **order** ADR-4 pins is untouched and still
  right.

### Risks

- **The product may prefer shape (b).** The change is small: `WEIGHING_RESULTS` gains
  `OVERRIDDEN`, the repository's validation gains it, the override path writes `OVERRIDDEN` as the
  result instead of the classification, and the record's `override` field becomes redundant. The
  summary's shape, the routes and the orchestration do not change; only the rule "a record is
  overridden" moves from the field's presence to the result's value.
  **This risk has been retired: the product chose shape (a) on 2026-12-04 and this ADR is
  `accepted`. The steps above are kept for the record.**

## Related

- **Stories**: 011-complete-batch, 012-completion-summary-and-review (both need an overridden
  component to be visible in the summary), 008-supervisor-override (the record it was supposed to
  write)
- **Requirements**: FR-26 (the record result is `OVERRIDDEN` with the supervisor, reason and time),
  FR-31 (all fields shown are derived from stored records), D-7
- **Following ADRs**: ADR-2 of this bolt (the amendment of ADR-4's result vocabulary — the order
  stands, the wording about the result does not)
- **Standards**: coding standards (typed errors, the repository pattern); data-stack standard (the
  record is a self-contained, immutable snapshot; the protected-model guard)
- **Previous ADRs**: ADR-1 (the quantity brand — every quantity on the record is whole milligrams);
  ADR-3 (the preconditions belong to the attempt); ADR-4 (the record is written before the session
  says weighed — this bolt extends its invariant from `WEIGHED` to `OVERRIDDEN`)
- **Next bolts**: 027 (the resume of an interrupted session), 030 and 032 (the UI's completion screen
  and the supervision reports, which read this summary)
