# How a generator version gets checked (contract §7, §9)

In the asset library (assets v3) these checks are a version's `envelope.checks` (QA, judge,
import). When QA fails or the judge marks a defect, the hub requests changes on the version
automatically (actor `judge`, the judge's fixes as the note): that is the one automated
decision. Otherwise, with owner auto-approve on and no license warning, the hub approves it as
`auto_approve` (shown as "auto" in its history); else it waits for a person in the Review queue.
The rule below is the generator's own auto-approve policy.

## The rule

```
approved = qa.ok && ue.ok && judge.score >= review.auto_approve_min
           && (!review.require_no_defects || no defect)
           && the slot's rung is not in review.human
```

Otherwise the version goes to `needs_review` (a human decides) or `retake` (defects or
failed checks come back to the authoring Work item). Defaults without `[review]` in
`assets.toml`: `auto_approve_min = 6.0`, `require_no_defects = true`, `human = []`.

## QA (validate stage, `validate/qa.json`)

Error checks fail the run (exit 2, state `retake`). The ones families cause most:

| Check | Fails when | Usual fix |
|---|---|---|
| `part_attached` | a part does not touch its parent | overlap joints 2-4 mm |
| `part_min_thickness` | a part is thinner than its `min_thickness_m` | raise the knob floor |
| `bbox_expected` | measured size is off `expect` by > 10% (only when `expect` differs from the slot's `size_m`; otherwise `size_slot` reports it, once) | compute `expect` from the same values as the geometry |
| `size_slot` | bbox is off the slot's `size_m` by > 10% | knob defaults or preset for that slot; if the drafted size is right, `weld_assets_measure` proposes the `size_m` line for assets.toml |
| `tris_budget` / `tris_min` (warn) | LOD0 outside the tier's size-class range (default small `[50, 3000]`, medium `[1000, 8000]`, hero `[3000, 20000]`; the game's `[tiers]` win) | use `b.segs()`, drop details by `ctx.level` |
| `material_roles` | `LOD<n>: N faces on the wrong material`: that LOD's build made a part LOD0 does not have (the message names it) | build every part at LOD0 too; drop it at higher LODs with `lod_max` or `ctx.lod` |
| `sockets_present` | a required `SOCKET_<name>` is missing | `b.socket(...)` for every slot socket |
| `non_manifold`, `loose_geometry`, `zero_area_faces` | degenerate input to a primitive | positive sizes, distinct path points |
| `material_count` | more roles than the tier allows | fewer roles; trim and body can share colours |
| `palette_value` (warn) | a colour is too dark to read in engine | pick a brighter palette colour |

## The judge (`judge/verdict.json`)

A fresh headless agent run that can only read files. It sees `contact.png`, the in-game `game_shot.png`
(the game's camera and lighting: the Unreal editor, the browser or the iOS Simulator), the QA metrics, the slot's brief and size. It returns:

- `score` 0-10 and `rubric`: **silhouette** (reads at a glance, distinct outline),
  **proportions** (parts in believable ratios, matches the brief and size), **readability**
  (details visible at game distance, nothing that turns to noise), **style** (fits the
  palette and the game's chunky stylized look), **construction** (parts connect
  plausibly, nothing floats, nothing is buried).
- `defects`: `floating_parts`, `missing_parts`, `wrong_scale`, `unreadable`,
  `buried_detail`, `z_fighting`. Any one blocks auto-approval.
- `fixes`: concrete, usually knob-shaped ("cage bars 0.006 m -> >= 0.012 m").

## Your own check before you finish

Look at the contact sheet as the judge will. Every answer must be "yes":

1. From the 3/4 view alone, would a player name the object as the brief does?
2. In the front and side views, does every part touch the part it hangs from?
3. Is every defining feature of the brief present and visible (not inside another part)?
4. In the LOD tiles, do wires, bars and handles still read, or do they vanish or shimmer?
5. Does the header bbox match the slot's `size_m` within 10%?
6. Do glass and emissive parts use their roles (glass translucent, flame glowing)?
7. Does the collision overlay cover the body without filling holes or wrapping wires?
8. Are colours from the palette and bright enough (no near-black metal)?

You checking the sheet and the judge scoring it are both required; never self-approve.
