---
stage: implement
bolt: 011-orgatex-integration
created: 2026-12-03T19:25:00Z
---

## Implementation Walkthrough: orgatex-integration (bolt 011: the OrgaTEX adapter, read side)

### Summary

Bolt 011 delivers one adapter that reads batches and recipes from the outside OrgaTEX and translates them
into the station's own types. The outside system's wire format stops at the adapter: no other code in the
repository knows that OrgaTEX exists, and no caller can tell whether a quantity arrived in grams or
kilograms.

The adapter is four modules plus a test double, in `src/api/src/orgatex/`:

| File | What it holds |
|---|---|
| `orgatex-types.ts` | The business types: `OrgatexBatchSummary`, `OrgatexRecipe`, `OrgatexComponent`. Milligrams, no unit. |
| `orgatex-port.ts` | The interface the station codes against: `getReleasedBatches()` and `getRecipe(batchId)`. |
| `orgatex-errors.ts` | The adapter's own typed failures: `ORGTEX_UNAVAILABLE` (503) and `ORGTEX_RESPONSE_INVALID` (502). |
| `orgatex-client.ts` | The HTTP client that speaks the wire format and does the translation. |
| `testing/fake-orgatex-server.ts` | A test double that serves the wire format, so the translation is tested without a live process. |

Two files outside that folder changed: `src/api/src/config/config.ts` gained `orgatexBaseUrl`, and
`src/api/src/main.ts` creates the adapter at startup. `src/api/vitest.config.ts` excludes the two type-only
modules from coverage, matching the pattern the repository already uses for its other type-only modules.

No new dependency was added. The client uses the platform's `fetch` and `AbortSignal.timeout`.

### The Translation

This is the heart of the bolt. The outside system sends a **value as text plus a unit** — dyes in grams,
auxiliaries in kilograms — and the station works in **whole milligrams** (ADR-1).

The shared kernel already does this, without rounding, and it already refuses anything it cannot express
exactly. The adapter therefore does not implement any arithmetic of its own. It reads the value as text and
the unit as `"g"` or `"kg"`, hands both to `quantityFromDecimal`, and lets the kernel's `INVALID_QUANTITY`
refusal stand:

```ts
quantityFromDecimal("1240.0", "g")   // 1_240_000 mg
quantityFromDecimal("24.000", "kg")  // 24_000_000 mg
```

Two consequences follow from using the kernel rather than a local conversion, and both are the desired
behaviour:

- **An unknown unit is refused.** The kernel refuses it as `INVALID_QUANTITY`; the adapter re-states it as
  `ORGTEX_RESPONSE_INVALID` with the field name. Nothing special is needed in the adapter, only a test.
- **A quantity that is not a whole milligram is refused.** `0.0005 g` is refused rather than rounded. The
  station cannot weigh half a milligram, and silently rounding would be worse than refusing.

The refusal is re-stated rather than passed through unchanged, because `INVALID_QUANTITY` means "the number
you gave is not a quantity" while `ORGTEX_RESPONSE_INVALID` means "the outside system sent something we
cannot use". The second is the truth at this boundary, and it is the one that maps to 502.

### No Partial Data

A read either returns a complete, validated result or throws. The translation validates the whole answer
before returning any of it, so a recipe with one bad component never yields the four good ones.

This is enforced in two places:

- **Within a recipe.** `translateRecipe` maps every component through `translateComponent` before the
  recipe is returned, so one bad component fails the whole read.
- **Across the batch list.** Every batch in the list is validated before any of them is selected. This was
  not the first implementation: the first version filtered by status and only then translated, which meant a
  malformed entry was silently dropped rather than refused. A test for "rejects a batch that is not an
  object" caught it. The client now translates every entry first and selects the released ones afterwards.

### The Two Failures

The adapter distinguishes two situations, because a caller must be able to react differently to them:

| Error | Status | When |
|---|---|---|
| `ORGTEX_UNAVAILABLE` | 503 | The outside system could not be reached, or did not answer within the timeout. A temporary server-side problem. |
| `ORGTEX_RESPONSE_INVALID` | 502 | The outside system answered, but the answer could not be used. A bad gateway. |

Both are `AppError`s, so the API's standard error handler renders them in the standard error shape without
any extra work. The timeout is 5 seconds on every call, so a hung outside system cannot hang the station;
`AbortSignal.timeout` is in the platform, so this needed no dependency.

### The Business Types Do Not Leak the Wire Format

The adapter's own types carry milligrams and no `unit` field, because the station has exactly one unit. A
caller cannot tell whether a component came in as grams or kilograms — that is the point of the adapter. The
test "gives the caller no way to tell grams from kilograms" reads `2.000 kg` and `2000 g` and asserts both
become 2 000 000 mg, and also asserts that no `unit` key exists on the component.

### The Port

`getReleasedBatches()` returns batch summaries without recipes — the queue does not need five to seven
components each — and `getRecipe(batchId)` returns one full recipe. Two calls, not one, because the outside
system offers exactly these two shapes. This was Decision 1 of the plan and was approved as proposed.

`getReleasedBatches` returns only the batches the outside system says are `RELEASED`, because that is what
the station may work on. Eligibility — which batch suits which scale — is unit 008's job, not the adapter's.

### Wiring

`main.ts` creates the adapter from `config.orgatexBaseUrl` and logs the base URL at startup. The adapter is a
service, not a route: it has no route in this bolt, and its first consumer is unit 008's batch queue
(bolt 017). Until then it is exercised only by its own tests.

`config.ts` gained `orgatexBaseUrl`, read from `ORGTEX_BASE_URL` and defaulting to `http://localhost:4100`.
A URL rather than a port, because the real OrgaTEX is not on this machine. The value is validated: only
`http` and `https` are accepted, and a trailing slash is removed so the adapter can join paths without
producing a double slash.

### What Was Not Built

Deliberately out of scope, per the plan: posting consumption and updating the batch status (bolt 012), the
batch queue and eligibility (unit 008), a route that exposes batches (bolt 017), retry and backoff, and
caching.

### The Live Check Script

`tests/live/orgatex-adapter.live.ts` is a manual script that runs the adapter against a running Dummy
OrgaTEX. It is a script rather than a test because it needs a live process on port 4100, and it is
deliberately not part of `pnpm test` — the unit suite covers the adapter against a fake server, and this
script is the check against the real wire format. It lives under `tests/` rather than in `src/api/src/`
because the repository's lint rule forbids `console` in production code, and `tests/**` is where console is
allowed.

### The Import Boundary

The adapter reaches the outside system over HTTP and never imports the dummy's code. This is the first real
use of the lint rule bolt 007 added. It was checked with a throwaway probe file, which was deleted
afterwards:

| Probe | Result |
|---|---|
| An API file importing `../../dummy-services/orgatex/seed-data` | error — "The API must not import the dummy services; call them over HTTP through an adapter" |
| The real adapter, `src/api/src/orgatex/` | no error |

`git status` after the probe shows no leftover file.
