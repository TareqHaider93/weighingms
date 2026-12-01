---
stage: model
bolt: 001-weighing-rules
created: 2026-12-01T14:52:00Z
---

## Static Model: weighing-rules (bolt 001: quantities and scale selection)

Stories covered by this bolt: **001-quantities-in-milligrams** and **002-select-scale-by-target**. The remaining stories of the unit (tolerance, classification, hints and surplus) belong to bolt 002 and will extend this model.

This unit is a **shared kernel**: pure rules with no I/O, no persistence and no clock. It is used by the API and by the web app so both always reach the same decision. Because of that, the model below contains **value objects and domain services only**. There are no entities, aggregates, domain events or repositories in this bolt, and the sections that would normally hold them say so and give the reason.

### Entities

- **None.** Nothing in this bolt has an identity or a lifecycle. A scale profile is described by its values, not by who it is.

### Value Objects

- **Quantity**: *Properties*: a whole number of milligrams. *Constraints*:
  - It is a safe integer: a whole number from 0 up to the largest integer a JavaScript number holds exactly. Negative, fractional, NaN, infinite and over-range values are rejected.
  - Zero is a valid quantity (an empty scale reads 0 mg).
  - Two quantities are equal when their milligrams are equal.
  - Quantities are immutable. Arithmetic returns a new quantity and never produces a fractional or negative result.
- **DecimalInput**: *Properties*: a decimal number given as text or a number, plus the unit it is in (grams or kilograms). *Constraints*:
  - It is converted to a Quantity by exact decimal-digit handling, never by floating-point multiplication.
  - Input that cannot be expressed in whole milligrams (for example 0.0004 g, or a number written with an exponent) is rejected instead of being silently rounded.
  - The example from the stories: 94.0 g becomes 94000 mg.
- **ScaleProfile**: *Properties*: an identifier, a display name, a capacity (a Quantity), a resolution (a Quantity: the smallest step the scale can show) and the number of kilogram decimals to display. *Constraints*:
  - Capacity and resolution are greater than zero, and the resolution is not larger than the capacity.
  - Display decimals are between 0 and 6 (six decimals of a kilogram is one milligram).
  - The display step (one unit of the last decimal, in milligrams) is never coarser than the resolution, and the resolution is a whole multiple of it, so the screen never hides a real step of the scale. Precision Scale: 4 decimals is a 100 mg step and a 100 mg resolution. Heavy-Duty Scale: 3 decimals is a 1000 mg step and a 1000 mg resolution.
- **ScaleSelectionRule**: *Properties*: a threshold (a Quantity), the profile used at or below the threshold, and the profile used above it. *Constraints*:
  - The threshold is greater than zero.
  - The threshold does not exceed the capacity of the profile used at or below it.
  - The profile used above the threshold has a larger capacity than the other profile.
  - Both boundaries are decided by one rule: a target **at or below** the threshold uses the first profile, anything **above** uses the second (the PDF's "exactly 3 kg is Precision").
- **KilogramText**: *Properties*: the text shown for a quantity, such as "0.0940 kg". *Constraints*: the number of decimals comes from the scale profile; rounding of a value that falls between display steps is half-up in whole milligrams; the text always ends with " kg".

### Aggregates

- **None.** There is no object whose consistency must be protected across several changes. Each value object validates itself when it is created, which is the only invariant boundary this unit needs.

### Domain Events

- **None.** The kernel is stateless and reports nothing happening over time. Events such as "weight confirmed" belong to the weighing session (unit 009).

### Domain Services

- **ScaleSelector**: *Operations*: choose the scale profile for a target quantity under a selection rule. *Rules*:
  - A target of zero is rejected (the story's "target of 0 or less").
  - A target above the capacity of the larger profile is rejected, because no scale can weigh it.
  - Otherwise it applies the single boundary rule above. Examples from the stories: 1.500 kg is Precision; 5.000 kg is Heavy-Duty; exactly 3.000 kg is Precision; 3.001 kg is Heavy-Duty; with the threshold configured as 4 kg, 3.500 kg is Precision.
  - *Dependencies*: none beyond the value objects.
- **QuantityConverter**: *Operations*: build a Quantity from a DecimalInput in grams or kilograms; read a Quantity back as an exact decimal text in milligrams. *Dependencies*: none.
- **KilogramFormatter**: *Operations*: turn a Quantity into KilogramText for a given scale profile. *Dependencies*: ScaleProfile.

### Repository Interfaces

- **None in this unit.** The kernel never reads or stores anything. The configuration it needs (the scale profiles and the selection rule) is supplied by unit 003 (station configuration), which will provide a read-only *scale configuration provider*. That interface is owned and defined by unit 003, so this unit stays free of persistence.

### Domain Errors

All rejections use the shared `AppError`, with a code so callers and tests can tell them apart:

- **INVALID_QUANTITY**: a negative, fractional, non-numeric or over-range milligram value, or decimal input that is not exactly representable in milligrams
- **INVALID_SCALE_PROFILE**: a profile that breaks its constraints
- **INVALID_SCALE_RULE**: a selection rule that breaks its constraints
- **INVALID_TARGET**: a target of zero
- **TARGET_EXCEEDS_CAPACITY**: a target no scale can hold

### Ubiquitous Language

- **Quantity**: an amount of material, held as whole milligrams
- **Milligram (mg)**: the only unit used inside the system; grams and kilograms exist only at the edges
- **Net weight**: the material alone, without the container (decision D-2, assumption A-4)
- **Target**: the quantity the recipe asks for
- **Scale profile**: the capacity, resolution and display behaviour of one scale
- **Resolution**: the smallest step a scale can show
- **Display decimals**: how many decimals of a kilogram the screen shows for that scale
- **Threshold**: the target quantity at or below which the first profile is used
- **Selection rule**: the threshold together with the two profiles it chooses between
- **Precision Scale / Heavy-Duty Scale**: the product names of the small-range and large-range scales (decision D-1); their capacities (3 kg and 32 kg) are configuration, not code

### Coverage of the Stories

- **001-quantities-in-milligrams**
  - 94.0 g stored as 94000 mg: DecimalInput and QuantityConverter
  - "0.0940 kg" and "24.000 kg": KilogramFormatter with the two profiles
  - negative or fractional rejected: Quantity, plus the over-range edge case
- **002-select-scale-by-target**
  - all five examples and the zero-target edge case: ScaleSelector with ScaleSelectionRule

### Points for Your Review

1. **Rules I added beyond the literal story text.** The threshold may not exceed the first profile's capacity; a target above the larger profile's capacity is rejected; a profile's display step must not be coarser than its resolution; sub-milligram decimal input is rejected rather than rounded. Each protects the same goal as the stories (no wrong or hidden weighing decision). Tell me if you would rather drop any.
2. **A tension in the story's fifth example.** "Threshold 4 kg, a 3.500 kg target is Precision" cannot be true with a 3 kg Precision Scale, because that scale cannot hold 3.5 kg. The model protects against exactly that mistake. The example will be tested with a Precision profile whose capacity was raised, which is what such a configuration change would mean in practice.
3. **Display rounding.** Values that fall between display steps are rounded half-up. Normal readings never do, because scales report whole steps.
