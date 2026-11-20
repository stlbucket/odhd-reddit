# Knob design

Knobs are the family's interface: the knob studio shows them as sliders on the part they
belong to, the judge's fixes are phrased in them ("cage bars 0.006 m -> 0.012 m"), and
lessons record knob deltas that got assets approved. Design them for people and agents
who did not write the code.

## Rules

1. **Every meaningful dimension is a knob.** Overall size, each part's size, counts,
   thicknesses, gaps and clearances, angles, colours, wear. If a reviewer could say
   "make the X bigger", X is a knob.
2. **Dotted names bind knobs to parts**: `cage.bars`, `cage.bar_thickness_m`,
   `handle.rise_m`. Undotted knobs (`height_m`, `wear`) are whole-asset. Use the part name
   exactly as in `b.part(...)`.
3. **Units in the name**: `_m` (metres), `_deg`, `_count`, `_pct`, `_s`; `_frac` for a
   fraction of another dimension (say which in the label: "Base height (of total)").
4. **Ranges are plausible and safe**: every value in `[min, max]` must build without an
   exception and without floating or buried parts. If a combination cannot work, clamp in
   code (`gr = min(k("glass.radius_m"), R * 1.4)`) or raise a `ValueError` naming the knobs
   to change.
5. **Defaults make a good asset.** `build({})` is what an un-tuned slot gets.
6. **Kinds for structure, knobs for variation.** A different silhouette or part list is a
   kind (`kinds(...)`) with its own preset; a different size is a knob. Every kind has
   `presets/<kind>.toml`.
7. **Colours are palette knobs** (`palette=True`), one per part that has its own material
   look. Defaults are names from the project palette or style roles (`metal_dark`, `glow`,
   `wood`). Other colours in code go through `ctx.color("rust", "grime")` or `color=`, never
   bare literals elsewhere: those are the only places a library rewrite recolours.
8. **Wear and variation are seeded**: `wear` (0-1) through `b.wear`, jitter through
   `ctx.rng`. Same seed, same asset.
9. **Thin parts have a floor**: the min of a thickness knob is what still reads at game
   distance; also pass `min_thickness_m` to the part so QA checks it.
10. **Labels are short and plain** ("Wire thickness"), `group` collects knobs that are not
    on a part (`size`, `look`).

## Smells

- A knob nobody would change, or one that only makes sense with another knob's value
  (merge them, or make it a `_frac`).
- Two knobs that fight (`body.height_m` and `height_frac` both setting the same thing).
- Magic numbers in `build` that decide proportions: pull them into knobs or named
  constants with a comment saying why they are fixed.
- A range whose ends produce broken geometry: shrink it.
