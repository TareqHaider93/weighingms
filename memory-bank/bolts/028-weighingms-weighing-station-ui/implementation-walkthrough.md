---
stage: implement
bolt: 028-weighingms-weighing-station-ui
created: 2026-12-04T16:40:00Z
---

## Implementation Walkthrough: weighing-station-ui (bolt 028: the recipe rail, the live readout with its band bar, and the status messages)

### Summary

Bolt 019 built the frame: the header, the status strip and the sign-in screen. This bolt builds
the inside of the weighing screen — the recipe rail on the left, and the live readout, the band
bar and the status line on the right.

Three stories, three jobs:

1. **004-recipe-rail** — the ordered list of what must be weighed for the batch, with the count
   in the head, the current item marked, the finished ones showing their actual and the next one
   marked as the suggestion.
2. **006-live-readout-and-band-bar** — the three readout cells (weighed now, still to weigh,
   target) and the bar with the tolerance band and the target marker drawn on it.
3. **007-status-messages-and-indicators** — the status line, its four situations and the three
   three-state messages, with the hints.

The bolt adds **8 source files** and touches the text table, the stylesheet and the no-literals
rule's allow-list. **No API change, no shared-type change, no database, no new dependency.**

The one thing worth a reviewer's attention is that **the screen never classifies a reading
itself**: the verdict comes from the API when the API gives one and from the shared kernel when it
does not, and the kernel is the same code the API uses. The band comes from
`createWeighingTarget`, the scale comes from `selectScale`, the formatting comes from
`formatKilograms`. The UI owns no rule at all.

### Structure Overview

Three layers, from the wire inwards:

- **`src/web/src/api/`** — the boundary. `live-weight.ts` holds the reading, the verdict and the
  scale shapes and the **live-weight port**; `weighing-session.ts` holds the session view and the
  three session calls; `scales.ts` holds the scale list; `configuration.ts` holds the station's
  rule configuration and turns it into the kernel's scale-selection rule.
- **`src/web/src/features/weighing/readout-model.ts`** — the logic, in one file with no JSX: the
  rail's rows and counts, the readout's three values, the bar's geometry, the status situation
  and the hints.
- **`src/web/src/features/weighing/`** — the components. Each one takes a model as a prop and
  holds no logic, so the whole screen can be rendered from plain values.

### Completed Work

- [x] `src/web/src/api/live-weight.ts` — the reading, the verdict and the scale shapes; the
      live-weight port and its polling reader; the weighing-context query the scale routes read.
- [x] `src/web/src/api/weighing-session.ts` — the session view, the four component states and the
      three session calls.
- [x] `src/web/src/api/scales.ts` — the scale list call and the lookup by id.
- [x] `src/web/src/api/configuration.ts` — the station's rule configuration and the scale-selection
      rule it names, turned into the kernel's own rule.
- [x] `src/web/src/features/weighing/readout-model.ts` — the rail, the readout, the bar and the
      status situation.
- [x] `src/web/src/features/weighing/status-message.ts` — the status line's sentence, put together
      from the text table.
- [x] `src/web/src/features/weighing/RecipeRail.tsx` — the rail (mockup elements E4 and E5).
- [x] `src/web/src/features/weighing/WeighingReadout.tsx` — the three cells (mockup element E7).
- [x] `src/web/src/features/weighing/BandBar.tsx` — the bar, the band and the target marker (mockup
      element E8).
- [x] `src/web/src/features/weighing/StatusLine.tsx` — the status line and its hints (mockup
      element E9).
- [x] `src/web/src/features/weighing/use-live-weight.ts` — the live-weight hook, with the injected
      reader.
- [x] `src/web/src/features/weighing/WeighingStage.tsx` — the two-column stage that lays the four
      parts out.
- [x] `src/web/src/text/locales/en.ts` — the `rail`, `readout`, `bar` and `status` groups.
- [x] `src/web/src/styles/app.css` — the rail, the readout, the bar and the status line, in the
      mockup's visual language.
- [x] `src/web/src/text/no-literals.test.ts` — the allow-list grew the new technical strings.

### Key Decisions

- **The screen never classifies a reading itself.** The API's own verdict is preferred; when the
  API sends none — the request carried no target, or the net weight is negative and the station
  deliberately leaves the reading unjudged — the shared kernel is asked with the same target. The
  UI's verdict and the server's verdict are therefore produced by the same code on the same
  numbers, and the screen cannot come to a different conclusion from the station.

- **The bar's full scale is the selected scale's capacity.** The mockup used a hand-set number per
  component (1600, 520, 125, 32, 14 g), which was prototype data and cannot live in the product.
  The capacity is the API's own fact about the scale, it is the same for every component weighed
  on that scale, and it makes the fill mean something absolute. The consequence is stated plainly:
  on the 32 kg scale a 0.5 % band is sub-pixel wide, so the band is drawn at a **minimum visible
  width** of 2 % — the story's own edge case — and the caption always states the band's real
  numbers. The minimum width is a drawing floor and nothing else.

- **The live weight comes through a port, and the port polls.** `GET /scales/:scaleId/stream` is
  the route the API built for this screen, but `EventSource` cannot carry the `Authorization`
  header and every operator route is behind `requireSession`. The port therefore polls
  `GET /scales/:scaleId/weight`, which does carry the header and returns the same classified
  reading. The behaviour the stories need is delivered either way; only the push's immediacy is
  lost, and a bolt that widens the API's stream boundary replaces one factory.

- **A failed read does not clear the reading.** The station's own availability rule promises that
  the number stays on the screen for up to two seconds after the scale falls quiet and is then
  replaced by "scale unavailable". The hook keeps the last good reading and marks the scale
  unavailable; the status line says so. Clearing the number in the hook would make the screen
  contradict the station's promise.

- **The rail renders and does not select.** The rows are real buttons with an `onSelect`
  callback, and a finished row is disabled because the station refuses it. The call itself belongs
  to the screen that owns the session, which is bolt 029's.

- **The status line's situations are ordered.** "The scale is not answering" comes first, because
  every other statement about the weight is untrue while the scale is quiet. "There is nothing to
  weigh" comes second. "The weight is settling" comes third, and it is shown "regardless of
  result" as the story's edge case asks. The three-state message comes last.

- **The state is carried by a word, a glyph and a border.** Every state is told apart three ways,
  so the screen is readable in greyscale: the mockup's "near" zone became the "approaching" hint
  (the prototype's own 90 % rule was replaced by FR-21's configurable one), the band is hatched
  rather than tinted, and the status line's border is dashed, solid or doubled per state.

- **The rail's "actual" is optional.** The session aggregate does not carry the actual weight of a
  weighed component yet — that belongs to the confirmation unit — so the row shows the field when
  the view carries one and shows the state without it otherwise. The UI does not invent a number.

### Deviations from Plan

- **The scale-selection rule comes from `GET /config`, not from `GET /scales`.** The plan said the
  rule "lives in the shared kernel"; it does, but the *threshold* and the *two scales* live in the
  station's configuration, and the kernel's rule cannot be built without them. The API's
  `GET /config` names all three, so the UI reads the station's own configuration and hands it to
  the kernel's own factory. The plan's outcome is unchanged — the scale is chosen by the shared
  kernel, not by a UI rule — but the source of the rule is now the configuration rather than the
  scale list.

- **`live-weight.ts` re-exports the shared kernel's `WeightClassification` enum** rather than
  declaring a string union of its own. The wire carries the enum's values, so the two agree by
  construction and the UI cannot show a fourth state the station does not have.

- **`use-live-weight.ts` returns the reading and the refresh separately.** The refresh is part of
  the hook's contract, so it is returned with the state rather than kept for itself.

### Dependencies Added

None. The web package's devDependencies are unchanged and no new package was installed.

### Developer Notes

- **The no-literals rule caught the new CSS classes.** The rule's allow-list is the one place a
  technical string is named, and this bolt added a set of them: the classes the new components
  carry, the four component states, the three verdicts, the status situations and the ARIA roles.
  Every one is an identifier; the words the operator reads are in the text table and are looked up
  by these names.

- **The glyphs are characters in the text table**, not literals in a component: a language may want
  a different glyph, and the rule would have refused a literal anyway.

- **The text table is the only source of the status line's sentences.** The model decides *what*
  the situation is; `status-message.ts` decides *how it is said*, from the table.

- **`scaleSelectionRuleOf` returns null when the configuration does not name two scales.** A
  configuration with one scale cannot choose between two, and the UI says so rather than
  inventing a second scale.

- **The next bolt wires the parts together.** `WeighingStage` takes four models and lays them out;
  the screen that owns the session reads the session, the configuration and the live weight and
  hands the four models over.

- **The weighing header and the action keys are bolt 029's**, so the panel starts with the
  readout and the space above it is left for the header.
