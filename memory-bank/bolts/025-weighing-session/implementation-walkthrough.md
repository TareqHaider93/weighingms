---
stage: implement
bolt: 025-weighing-session
created: 2026-12-04T16:20:00Z
---

## Implementation Walkthrough: weighing-session (bolt 025: the overshoot block and the surplus report)

### Summary

The station can now say, in words and in numbers, **that the operator has gone over the target
and by how much** — and the confirmation is refused while they have.

The bolt is deliberately narrow. It adds one read to the API and one pure module beside the gate
that bolt 022 built. It adds **no state**: the surplus is *derived* from the live reading every
time it is asked for, so the story's edge case — the operator removes material and the weight comes
back into range — holds by construction rather than by a rule someone has to remember to write.
The aggregate, the Prisma repository and the database schema are all untouched.

The arithmetic is not re-derived. The shared kernel's own `classify` produces the classification, the
hints and the surplus, and the kernel's own `acceptableRange` produces the band. The API only turns
those answers into the shape the browser reads.

### Structure Overview

Three files changed, one file was added and the aggregate was left alone.

**`weighing-session-gate.ts` (changed).** Bolt 022's pure gate gained the one place in the API that
turns a reading and a component into a judgement:

```ts
export function judgeReading(
  component: SessionComponent | null,
  scale: ScaleProfile | null,
  netMg: number | null,
  approachingPercent: number,
): WeightJudgement | null
```

The gate and the surplus report both call it, so they can never disagree about the same reading: the
browser can never be shown a surplus for a reading the gate considers acceptable. The gate's own
`ConfirmationVerdict` gained a `surplus` field, so the confirmation refusal now carries the surplus
along with the reason.

**`weighing-session-overshoot.ts` (new).** The pure module that turns a judgement into the two
things the browser reads: the `OvershootState` (is it overshooting, by how much, what to do about
it) and the `SurplusReport` (the band, the scale, and the state). It is a function of facts and
writes nothing, like the gate beside it.

**`weighing-session-service.ts` (changed).** The service gained one use case, `getOvershoot`, and
one exported conversion, `approachingPercentFromBasisPoints`. The conversion is the API's edge: the
configuration holds basis points, the kernel works in whole percent, and the crossing happens here
and nowhere else.

**`weighing-session-routes.ts` (changed).** One new route,
`GET /weighing-session/sessions/:sessionId/overshoot?netMg=96400`, and one new boundary helper,
`readingFromQuery`.

### Completed Work

- [x] `src/api/src/weighing-session/weighing-session-gate.ts` — `WeightJudgement` and
      `judgeReading`; `ConfirmationVerdict.surplus`; `GateSessionFacts.approachingPercent`.
- [x] `src/api/src/weighing-session/weighing-session-overshoot.ts` — the new pure module:
      `OvershootState`, `SurplusReport`, `OvershootFacts`, `evaluateOvershoot`,
      `evaluateSurplusReport`.
- [x] `src/api/src/weighing-session/weighing-session-service.ts` —
      `approachingPercentFromBasisPoints`; `readApproachingPercent`; `overshoot`; the
      `getOvershoot` use case on the service interface and on the returned object.
- [x] `src/api/src/weighing-session/weighing-session-routes.ts` — `readingFromQuery`; the
      `GET /sessions/:sessionId/overshoot` route with `cache-control: no-store`.
- [x] `src/api/src/weighing-session/weighing-session-overshoot.test.ts` — the pure module's rules.
- [x] `src/api/src/weighing-session/weighing-session-overshoot-service.test.ts` — the service's
      use case, the conversion, and the fact that the report writes nothing.
- [x] `src/api/src/weighing-session/weighing-session-overshoot-routes.test.ts` — the HTTP surface.
- [x] `src/api/src/weighing-session/weighing-session-gate.test.ts` — extended with the gate's
      surplus reporting and the shared judgement.
- [x] `memory-bank/standards/decision-index.md` — ADR-4 registered.

**Not touched, on purpose:** `weighing-session.ts` (the aggregate), the Prisma repository,
`src/api/prisma/schema.prisma`, `app.ts`. There is no migration, because there is no new stored
state.

### Key Decisions

- **The surplus is derived, never stored.** The story's edge case — remove material, the weight
  comes back into range, the result returns to `ACCEPTABLE` — is the reason. A stored overshoot
  would need a rule that clears it, and a rule that clears it is a rule someone has to get right.
  A derived surplus cannot be stale, because it is recomputed from the reading that was asked
  about. This is bolt 022's derived-gate precedent applied to the surplus.
- **The judgement lives in the gate module and is shared.** The first cut put `judgeReading` in the
  overshoot module and had the gate import it, which would have made the gate depend on the thing
  it should not know about. It is now in the gate module, and the overshoot module imports the
  *type* from it — a one-way dependency with no cycle. The gate is the more fundamental of the two:
  it was there first, and it is the one that decides whether a weighing may be confirmed.
- **The conversion crosses downwards, and a value that cannot cross is refused.** The configuration
  holds basis points; the kernel's `classify` takes a whole percent and throws on anything else.
  The conversion is therefore `basisPoints / 100`, and a configured value that is not a whole
  percent — 1250 basis points is 12.5 % — is **refused**, not rounded. Rounding it would run a rule
  the supervisor did not configure. This is ADR-4.
- **Only the approaching percentage crosses, and the tolerance does not.** The kernel's
  `resolveTolerance` can derive a tolerance from a configured default percentage, and that default
  is expressed in basis points too. But the recipe always carries the tolerance for a component, so
  `resolveTolerance` is never reached in the API's production path — the default tolerance is not
  crossed in this bolt, and only the approaching percentage is. The two percentages are not
  interchangeable, so they are not converted together.
- **The gate passes an approaching percentage of zero.** The gate asks about the *conditions*, not
  about the hints, and the kernel guarantees structurally that the hints never change the
  classification. Passing zero keeps the two call sites agreeing about the number that matters —
  the classification — without the gate having to read the configuration for a hint it does not use.
- **The route is a `GET` with the reading in the query, and it is never cached.** The browser asks
  this on every streamed reading, so it is a read. The response carries `cache-control: no-store`:
  a cached surplus shown as a live one would be worse than no surplus at all.
- **A malformed reading is refused at the boundary.** `readingFromQuery` accepts a whole number of
  milligrams of zero or more and refuses anything else with `INVALID_WEIGHT` (400). A reading that
  cannot be read cannot be judged either, so it is refused rather than guessed at.
- **Another operator's session answers 404, not 409.** The route is a read, and a read of someone
  else's session is a session that does not exist as far as the caller is concerned. This matches
  bolt 022's other read routes.
- **The message names the surplus and the way out, and offers no action of its own.** The message
  says how much to remove and names the three ways the operator can act — remove material, quit the
  component, ask a supervisor for an override — but the bolt **implements none of them**. Re-tare
  belongs to bolt 015 (FR-18), Quit to bolt 023, and the supervisor override to bolt 024. The
  message names them because the operator has to know they exist; it does not pretend to do them.
- **The route table is asserted to hold no path that changes a target.** The story's second
  criterion — an overshoot changes no other component's target — is pinned by walking the module's
  whole route table and asserting that no path contains "target", "recalculate" or "compensate".
  The aggregate has no such operation either.

### Deviations from Plan

- **The design artifact's "the aggregate is not extended" held.** No field, no operation, no
  migration. The design named this as the expectation and the implementation matched it.
- **`judgeReading` moved from the overshoot module to the gate module.** The design artifact said
  the shared judgement would be extracted into the gate module; the first draft of the code put it
  in the overshoot module and had the gate import it. The implementation follows the design.
- **The surplus was added to the gate's verdict.** The design listed it among the design decisions;
  the implementation added `ConfirmationVerdict.surplus` so the confirmation refusal carries the
  surplus with it. The reason the gate does not use it — it judges conditions, not hints — is
  unchanged.

### Dependencies Added

None. No package was installed. The module uses the shared kernel that bolt 002 already wrote.

### Developer Notes

- **`weighing-session-overshoot.ts` imports `WeightJudgement` from `weighing-session-gate.ts`.**
  The import is a *type-only* import and it points one way. Do not make the gate import the
  overshoot module; that would close a cycle.
- **`approachingPercentFromBasisPoints` throws `AppError` with code `INVALID_APPROACHING_PERCENT`.**
  It refuses rather than rounds. If a future configuration can hold a fraction of a percent, the
  kernel has to change first — see ADR-4's "Consequences".
- **`getOvershoot` writes nothing.** It does not mark the component, does not record an event and
  does not touch the repository's save path. If you add a write here, the story's edge case breaks:
  the report has to be able to return to `ACCEPTABLE` without anything having to clear it.
- **The `OvershootState.surplus` is present exactly when the classification is `OVER`.** It is
  absent otherwise — never a surplus of zero — so the browser can tell "no surplus" from "a
  surplus of nothing".
- **The gate's `approachingPercent` is optional and defaults to zero.** A zero gap means the
  "approaching" hint never appears, and the hints never change the classification in any case, so
  the default is neutral rather than wrong.
- **The `Cache-Control: no-store` header is set on the overshoot route only.** The other read
  routes do not set it, because their answers do not change with every reading.

### Checkpoint

The human checkpoints of this bolt were pre-authorised away for a single autonomous run. The
implementation is presented for review and the tests proceeded.
