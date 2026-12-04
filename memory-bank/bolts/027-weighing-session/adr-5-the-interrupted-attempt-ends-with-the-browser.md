---
bolt: 027-weighing-session
created: 2026-12-04T14:00:00Z
status: accepted
superseded_by:
---

# ADR-5: The interrupted attempt ends with the browser

## Context

Bolt 027 adds the **resume**: the operator closed the browser mid-batch and comes back. ADR-3
decided that the preconditions of a weighing — the verified identity, the confirmed lot, the
confirmed container — belong to the **attempt**, and are reset when the operator switches away from
a component. Bolt 023's quit (FR-27) then applied the same rule explicitly: a quit ends the
attempt, so the preconditions go with it.

ADR-3's own wording names the two ways an attempt ends: the operator switches to another component,
or the operator quits. A third way now exists, and ADR-3 did not consider it: **the browser was
closed**. The attempt is not abandoned on purpose and not replaced on purpose; it was simply cut
off.

The question this forces: after a resume, does the interrupted component still carry the evidence
that was gathered before the browser closed?

- **Per attempt** — the interrupted attempt ends with the browser. The preconditions and the live
  measurement are discarded, and the operator re-establishes them.
- **Per component** — the preconditions survive the interruption. The operator comes back to a
  component that is already verified, confirmed and ready.

The choice matters because the preconditions are exactly what the confirmation gate asks about
(ADR-3). Bolt 023 writes the weighing record from the session's state, and the record is what
carries the lot and the container into the batch's history.

There is also a question about the **measurement**, and about the **operator**. A different operator
may resume the batch (the story's edge case), and the two questions are separate: the measurement
is a fact about the scale, while the preconditions are evidence about the material.

## Decision

The interrupted attempt **ends with the browser**. A resume is, in the domain, a **quit of the
interrupted attempt followed by a re-selection of the same component**, with the difference that the
component is left `ACTIVE` so the operator is put back on the chemical they were working on.

- The live measurement is **cleared**. It belongs to the attempt, exactly as it is cleared by
  `selectComponent` and by `quitComponent`.
- The preconditions are **cleared**, exactly as ADR-3 and the quit require.
- The component is left **active** — the same component, a new attempt.
- No weighing record is written. A record is a fact about a completed weighing, and an interrupted
  attempt is not one.
- The component's **identity** in the recipe — which chemical it is — survives. The operator's sense
  of "where was I?" is not evidence and does not go stale.

## Rationale

ADR-3's argument applies with more force here, not less. ADR-3 reasoned that a verification is
evidence about *the material in front of the operator*, and that between two visits to a component
the operator may have set the bag down and come back to a bag somebody else has moved. An
interruption is a **stronger** version of that gap than a component switch:

- A component switch is a few seconds of the operator's own attention. The operator is right there.
- An interruption may be minutes or hours. The station may have been unattended. Another operator
  may have taken the batch over in the meantime — which the story explicitly allows.
- The physical argument is sharper after a handover: the material in front of the resuming operator
  may be a **different bag** from the one the first operator scanned.

The opposite reading — that the preconditions should survive — was rejected for a second reason
that is specific to the handover: if the preconditions survive and another operator resumes, then
the **second** operator confirms a weighing on the **first** operator's evidence, and the weighing
record — which carries the lot and the container — would name a lot that the confirming operator
never saw. That is not a record of a weighing; it is a record of somebody else's weighing.

The measurement's case is simpler and absolute: an interrupted weighing's weight is not a fact about
anything. The bag may have been moved, the scale may have been re-zeroed, and no reading was ever
confirmed. ADR-3's rule that the live measurement is reset when the active component changes has no
reading that would say "keep it" here.

The decision that the component **stays active** is the one place this ADR departs from a plain
quit-then-re-select. The reason is that the story's UI note says "a WEIGHING batch in the queue
opens at the component in progress". If the resume returned the component to `PENDING`, the operator
would land on the queue's *suggestion* instead — which, with several pending components, may be a
**different** component from the one they were working on. Keeping the component active is what
makes the story's UI sentence true at the API level.

### Alternatives Considered

| Alternative | Pros | Cons | Why Rejected |
|-------------|------|------|--------------|
| The preconditions survive the interruption (per component) | The operator does not re-scan or re-confirm after a resume | A verification outlives the attempt it was made for; after a handover, the confirming operator acts on somebody else's evidence | ADR-3's physical argument applies more strongly after an interruption than after a switch; a handover makes the record name a lot the confirmer never saw |
| The preconditions survive only when the **same** operator resumes, and are cleared when another operator does | The same operator's own work is not thrown away | Two rules for one situation, and the operator who re-scans is not the operator whose name is on the record either way | The same operator is not the only one who may touch the material: the bag may have been moved while the browser was closed. The rule would be more complex and no safer |
| The measurement survives the interruption | The operator sees the last reading when they come back | A reading against a bag that may have moved, on a scale that may have been re-zeroed, is not a reading about anything | A live measurement is a moment, not a fact. It is cleared by every other path out of an attempt |
| The resume ends the attempt and returns the component to `PENDING` | A plain quit followed by a plain selection — two existing operations and no new one | The operator lands on the queue's suggestion rather than on the component they were working on | The story's UI note says the batch opens at the component in progress. The API contract has to make that sentence true |

## Consequences

### Positive

- The confirmation gate judges facts that are about the attempt being confirmed, and nothing else
  (ADR-3's rule, honoured without exception).
- A handover cannot produce a record that names a lot or a container the confirming operator never
  saw. The record always describes what the confirming operator actually established.
- The station cannot record a weight that was never confirmed. The interrupted attempt contributes
  nothing to the record but the operator's time.
- The reset cannot be forgotten: it is inside the aggregate's `resume` operation, which is the only
  way a session is resumed.

### Negative

- The operator has to re-scan the dyestuff and re-confirm the lot and container after every
  resume, exactly as ADR-3's per-attempt rule asks after every component switch. This is the same
  cost ADR-3 accepted, and it is larger here: a resume happens less often than a switch, but it
  costs the same three actions.
- The UI must show the precondition state as **not yet established** after a resume, or the
  operator will be told to scan something they have already scanned and will not understand why the
  Confirm key is disabled. This is ADR-3's negative consequence again, and it is a **later UI
  bolt's** work.

### Risks

- **The operator finds the re-scan annoying and works around it.** Mitigation: the UI shows the
  precondition state and the reason it is missing, so the re-scan is a visible step rather than a
  mystery. The choice is a deliberate trade: a station that is slightly slower is better than one
  that confirms a weighing on stale evidence.
- **A future bolt might be tempted to keep the preconditions across a resume**, for the sake of a
  smoother flow. Mitigation: the aggregate is the boundary, and the rule lives in one place — the
  `resume` operation. A bolt that wants a different rule changes that operation and its ADR, and
  not a second store that keeps a parallel copy.

## Related

- **Stories**: 013-resume-interrupted-session
- **Requirements**: FR-44
- **Previous ADRs**: ADR-3 (the preconditions belong to the attempt), ADR-4 (the record is written
  before the session says WEIGHED)
