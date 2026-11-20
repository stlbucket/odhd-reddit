# weld_kit 0.2.0: the API a family uses

Source of truth: the weld_kit this weld installed. **Don't read its files** (they live in
Weld's data folder, which your sandbox may deny): `weld_assets_kit` returns its API (every
Builder and ctx call with its signature, roles, the LOD rule, QA tolerances, the default
tier) and, with `family`, a family's knobs, kinds, presets and load issues. Conventions:
metres, +Z up, -Y is the front, rotations are Euler XYZ in **degrees**. If
`weld_assets_kit` reports a kit other than `0.2.0`, trust it over this page. Kit 0.2.0 added
textures, UV unwraps, alpha cards and authored collision ([below](#textures-uvs-and-alpha-cards));
families written for 0.1.0 build unchanged.

## Module level (pure Python, no bpy)

```python
from weld_kit import knob, kinds, fill, rounded_path, catmull_rom, arc_points, bezier_points

KINDS = kinds("round", "square")              # the `kind` knob; default = first
KNOBS = [
    knob("height_m", 0.6, 0.3, 1.2, label="Height", group="size"),
    knob("legs.count", 3, 3, 6),                  # int: default/min/max are ints
    knob("bowl.rim", True),                       # bool
    knob("bowl.style", "flat", choices=["flat", "deep"]),
    knob("bowl.color", "metal_dark", palette=True),   # a palette colour or style role
]
```

`knob(name, default, min=None, max=None, *, choices, step, unit, label, group, palette,
part, help)`: the type comes from the default (bool, int, float, str). Numbers need
`min`/`max`; `choices` for string enums; `palette=True` for colours. `part` defaults to
the text before the first dot; `unit` is inferred from `_m`, `_deg`, `_count`, `_pct`,
`_s`. Bad declarations raise `KnobError` at import, so `describe` catches them.

Presets (`presets/<name>.toml`) are flat or nested tables of knob values, plus optional
`description`/`label`; a preset named like a kind (or with `kind = "..."`) is that kind's
base. Resolution order: defaults < the kind's preset < the named preset < explicit knobs.

```toml
# presets/square.toml
description = "Square bowl on four legs"
kind = "square"
height_m = 0.7
[legs]
count = 4
```

Path helpers (pure, return lists of `(x, y, z)`):

| Call | Gives |
|---|---|
| `rounded_path(points, radius, segs=3)` | polyline with every inner corner filleted |
| `catmull_rom(points, n=8, closed=False)` | smooth curve through the points |
| `arc_points(center, radius, start_deg, end_deg, n=12, plane="xz")` | arc samples |
| `bezier_points(p0, p1, p2, p3, n=12)` | cubic Bezier samples |

## `ctx` (what `build(ctx)` receives)

| Member | Meaning |
|---|---|
| `ctx.knob(name)` / `ctx.knobs` | resolved knob values (unknown name = KeyError: declare it) |
| `ctx.kind` | the chosen kind |
| `ctx.rng` | `random.Random(seed)`, the only randomness allowed |
| `ctx.seed` | the seed (variants differ only by it) |
| `ctx.level` | detail level 0-3 (lower when an LOD or budget rebuild asks for less) |
| `ctx.lod` | 0 for LOD0, 1.. for rebuilt LODs: drop small parts when > 0 |
| `ctx.detail` | tier hints: `level, segs, segs_small, bevel, bevel_segs` |
| `ctx.size_m` | the slot's target bbox `(x, y, z)` or None |
| `ctx.palette` | the game palette (or None in pure tests) |
| `ctx.color(name, *fallbacks)` | first name that is a palette colour or role |
| `ctx.lib` | the project's `Art/Generators/_lib` package, or None |
| `ctx.warn(msg)` | a warning in the stage report |
| `ctx.builder()` | a new Builder (imports bpy) |

## The Builder (`b = ctx.builder()`)

### Parts

```python
with b.part("bowl", role="body", collide="hull", color=ctx.knob("bowl.color")):
    ...                                       # every face built here belongs to "bowl"
with b.part("legs", role="trim", collide=False, parent="bowl", min_thickness_m=0.015):
    ...
```

`b.part(name, role="body", collide="hull", min_thickness_m=None, parent=None, color=None,
lod_max=None, shade=None, sharp_angle_deg=None)`. Parts do not nest: a helper that opens
`b.part(...)` while its caller's part is open fails ("a helper re-opened the part it is already
inside"); let helpers emit geometry and open the part in the caller. Re-entering a name later
(after its block closed) adds to it. `parent` defaults to the first part and must be an earlier part. `color` is the part's
default colour; `lod_max=0` drops the part from LOD1+. Faces built outside any part go to an
implicit `main` part.

Shading: the pipeline shades smooth and marks edges sharp above about 35°. For a faceted,
low-poly look give the part `shade="flat"` (every edge sharp, flat faces) instead of cutting
its segment count down; `sharp_angle_deg=20` sharpens edges bending more than 20°;
`shade="smooth"` keeps the default. `b.finish(..., shade="flat")` (or `sharp_angle_deg=`) does
it for every part that sets nothing. The optimize stage keeps it in every LOD.

### Primitives (all take `color=` to override the part colour)

```python
b.box((w, d, h), loc=(0, 0, 0), rot=(0, 0, 0), bevel=None, bevel_segs=None, taper=1.0, base=False)
b.plank(length, width, thickness, loc=..., rot=..., bevel=None, base=False)   # board along X
b.cylinder(r, h, loc=..., rot=..., segs=None, base=False, cap=True)
b.cone(r_bottom, r_top, h, loc=..., rot=..., segs=None, base=False, cap=True)
b.lathe([(r, z), ...], segs=None, loc=..., rot=..., cap=True)   # revolve a profile around Z
b.prism([(x, y), ...], h, loc=..., rot=..., base=False)         # extrude an outline along Z
b.sweep(path, [(u, v), ...], closed=False, cap=True, scale=None, up=None)   # up = the profile's u axis
b.tube(path, r, segs=None, closed=False, cap=True, scale=None)  # round sweep: wire, pipe
b.bar(a, b_, w, t=None, up=None, round=False)                   # straight bar a -> b_
b.torus(R, r, segs=None, ring_segs=None, arc_deg=360, start_deg=0, loc=..., rot=...)
b.bolt(r, h, loc=..., rot=..., segs=6, lod_max=0)               # hex head, gone at LOD1+
```

`loc` is the centre for box, cylinder, cone, prism and torus; `base=True` makes it the
bottom centre (what you want when stacking from the ground up). Lathe, sweep, tube and
bar use absolute coordinates (plus `loc`). A container's walls go into the lathe profile:
outer wall, rim, inner wall, floor.

```python
# A bowl on legs, ground up
H, R = k("height_m"), k("bowl.radius_m")
zb = H * 0.7
with b.part("bowl", role="body"):
    b.lathe([(0, zb), (R * 0.6, zb), (R, H), (R * 0.92, H), (R * 0.55, zb + 0.02), (0, zb + 0.02)])
with b.part("legs", role="trim", collide=False, parent="bowl"):
    for i in range(k("legs.count")):
        a = math.radians(360 * i / k("legs.count"))
        top = (R * 0.55 * math.cos(a), R * 0.55 * math.sin(a), zb + 0.01)   # 1 cm into the bowl
        foot = (R * 0.9 * math.cos(a), R * 0.9 * math.sin(a), 0.0)
        b.bar(foot, top, 0.02, round=True)
```

### LODs: kept or decimated

Optimize makes LOD1, LOD2, ... from the tier's `lods` ratios (default `[1.0, 0.5, 0.25]`):
LOD *i* aims at **LOD0 tris × lods[i]**. For each, Weld runs your `build(ctx)` again with
`ctx.lod = i` and `ctx.level = level0 - i` (so `b.segs()` halves), and:

- the rebuild is **kept only at 60-130% of that target** (`LOD_ACCEPT`) and only when it has
  fewer tris than the LOD before it;
- otherwise the LOD before it is **decimated** to the target (guarded), and whichever of the
  two lands closer to the target ships. A decimated LOD loses your part shapes' intent, so
  aim the rebuild into the window: use `b.segs()` / `ctx.level` for segment counts and drop
  small parts with `lod_max=0` or `ctx.lod`.

`weld_assets_try` lists every LOD as kept or decimated, with the tris, the target and the
reason (`LOD2 decimated: rebuild has 180 tris, 180% of the 100 target (outside 60-130%)...`).

**Parts across LODs:** faces are matched to LOD0's parts **by name**, so a LOD may skip a part
or build parts in another order. A part that LOD0 does not have fails QA
(`material_roles: ... faces on the wrong material`, naming the part): build every part at LOD0
and drop it at higher LODs, never the other way round.

### Detail hints

`b.segs("normal" | "small")` is the segment count for this tier and detail level (halved
per level dropped, multiple of 4); `b.bevel_w()` is the bevel width (0 when the level has no
bevel segments); `b.bevel_segs()`; `b.lod` mirrors `ctx.lod`. Use them instead of fixed
segment counts so LODs and budget rebuilds work.

### Groups

```python
s = b.sub()                         # child builder, local space, same parts
with s.part("handle", role="trim", collide=False):
    s.tube(rounded_path([(0, 0, 0), (0.05, 0, 0), (0.05, 0, 0.08)], 0.01), 0.006)
b.merge(s, loc=(0.1, 0, 0.2), rot=(0, 0, 90))   # transformed copy (parts, colours, sockets kept)
b.mirror_x(s)                       # as built and mirrored across X = 0
```

### Finishing

```python
b.wear(k("wear"), ctx.color("rust", "grime"), part="body")   # seeded recolour of ~wear*35% faces
b.socket("hand", (0, 0, top), rot=(0, 0, 0))                  # SOCKET_hand in FBX and GLB
return b.finish(expect=(2 * half_x, 2 * half_y, H))           # or finish(measure=True, tol=0.15)
```

`finish` needs `expect` (the exact size the knobs imply; QA allows ±10%) or `measure=True`
(measured; `size_slot` guards it against the slot's `size_m`). When `expect` is the slot's
`size_m`, QA reports a size problem once, as `size_slot`. When the drafted size is right and
the slot's `size_m` is not, `weld_assets_measure` proposes the `size_m = [...]` line for
assets.toml (only the human or the slot's owner changes the manifest); `shade=` / `sharp_angle_deg=` set the
shading of parts that set none (see Parts). The pipeline moves the origin to the
slot pivot afterwards; build around the origin with the base at z = 0. Wear is keyed by
position, so LODs wear in the same places.

Errors the Builder raises (`BuildError`): nested parts, unknown role, bad `collide`,
parent not an earlier part, non-positive box size, fewer than two lathe points, duplicate
socket, `finish` twice or without `expect`/`measure`, no faces; and (0.2.0) a texture or
material declared twice, a colour not in the palette, a texture over the tier's `texture_max`,
`alpha=` on a texture without alpha, cards in a part whose role has no alpha material, a card
cell out of range, `tile=False` with an unwrap other than `planar`, an unknown collider shape,
`hulls=` without `collide="decompose"`, a collider merged with non-uniform scale.

`sweep`'s `up` fixes the direction of the profile's **u** axis (its first coordinate) along
the path; v is tangent x u. A flat bar in the XY plane: `up=(0, 0, 1)` with the profile
`[(-t/2, -w/2), (t/2, -w/2), (t/2, w/2), (-t/2, w/2)]` is `t` tall and `w` wide.

## Textures, UVs and alpha cards

Every role is one material, `M_<Slot>_<role>`. By default it samples the game's palette
atlas: one small cell per colour, which smears across long assets (a 10 m fence gets about
2 texels per metre; QA warns with `atlas_stretch`). Give a role **its own texture** instead:

```python
from weld_kit import fill, knob

def build(ctx):
    b = ctx.builder()
    b.texture("planks", base_color=fill.grain("wood", dark="wood_dark", scale_m=0.2), px=512)
    b.material("body", texture="planks")              # M_<Slot>_body samples it
    with b.part("rails", role="body", uv="cube"):      # cube | cylinder | planar | smart
        ...
```

`b.texture(name, base_color, px=512, tile=True, texel_density=None, cells=(1, 1),
normal=True, normal_strength=1.0, orm=None, roughness=None, metallic=None)`; `name` is
lower_snake and becomes `T_<Slot>_<Name>_BC/_N/_ORM.png`. Fills (colours are palette names,
style roles or `"#RRGGBB"`):

| Fill | Gives |
|---|---|
| `fill.solid(color)` | one flat colour |
| `fill.palette(color)` | the palette colour's own look, tiled: keeps the game's style without the atlas smear |
| `fill.noise(color, dark=None, amount=0.15, scale_m=0.2)` | mottled stone, plaster, ground |
| `fill.grain(color, dark=None, scale_m=0.25, streaks=0.6)` | wood grain along u |
| `fill.leaves(color, dark=None, shape="oval", per_cell=5)` | leaf sprays with alpha, one per atlas cell (`oval`, `lance`, `round`) |
| `fill.grass(color, tip=None, blades=18)` | grass blades with alpha, rising from each cell's bottom |
| `fill.stain(color, softness=0.5)` | a soft blot with alpha, for decals |
| `fill.image("textures/bark.png", alpha=True)` | a file in your family folder (or `_lib/`) |

Prefer procedural fills: a library pack keeps only source files, so a family that needs a
PNG loses it when it is shared. `normal=True` derives a normal map from the fill's relief;
ORM comes from the colours' roughness and metallic unless `roughness=`/`metallic=` say otherwise.

**Unwrap.** A tiled texture (`tile=True`) repeats every `px / texel_density` metres: faces get
UVs in metres x texel density, so a 10 m rail and a 1 m post show the same grain size. The
density comes from the part's `texel_density`, else the texture's, else the tier's
`texel_density` (default 512 texels per metre). Pick the part's `uv`:

| `uv=` | For |
|---|---|
| `"cube"` (default) | boxes, planks, walls: each face along its dominant axis |
| `"cylinder"` (`uv_axis="z"`) | posts, trunks, pipes: u around, v along; end caps flat |
| `"planar"` (`uv_axis=` or the thinnest axis) | signs, panels; the only mode for `tile=False` (fits once into 0..1) |
| `"smart"` | bent or branching shapes: faces grouped within 50 degrees, each group projected along its normal |

QA `texel_density` fails when textured faces stray outside x0.5..x2 of the target or stretch
more than 2:1; `texture_budget` caps all your maps' texels (tier `texture_budget_px`, default
4 x 1024 x 1024).

**Alpha cards** (leaves, grass, decals): a texture with an alpha fill, `cells=` for variety,
a masked material, and card geometry in a part of that role:

```python
b.texture("leaves", base_color=fill.leaves("leaf", per_cell=6), px=512, tile=False, cells=(2, 2))
b.material("foliage", texture="leaves", alpha="mask", alpha_cutoff=0.5)    # two-sided by default
with b.part("canopy", role="foliage", collide=False, parent="branches"):
    b.card((0.45, 0.45), tip_inside_branch, rot=(0, 0, yaw), cell=0)        # touches its parent
    b.cards(tip, 12 >> ctx.lod, (0.45, 0.45), 0.4, facing="out")          # fewer per LOD
```

- `b.card(size=(w, h), loc, rot, cell=0, base=True)`: one quad in local XZ facing -Y; `base=True`
  puts `loc` at its bottom edge.
- `b.cards(center, count, size, spread_m, cells=None, cross=False, facing="random"|"out"|"up",
  tilt_deg=35, size_jitter=0.25)`: a seeded cluster (`ctx.rng`); `cross=True` makes billboard
  crosses (grass), `facing="out"` turns cards away from the centre (fuller canopies).
- `b.decal(size, loc, normal=(0, 0, 1), cell=0, spin_deg=0, lift_m=0.002)`: a flat card on a
  surface (role `decal`, `alpha="mask"` or `"blend"`).

Cards never collide, may float inside a canopy (but the card part must touch its parent
somewhere), and count against QA `alpha_cards` (tier `cards_max`, default 512, and
`card_overdraw_max`: card area over the largest bbox side, default 6). Drop cards per LOD so
the rebuild lands in the 60-130% window.

## Collision

The default, one convex hull per part, is wrong for anything hollow or concave: an open
crate under one hull has an invisible lid, and things rest on it. QA `collision_fit` fails a
single hull or box that is under 40% solid (warns under 60%). Two fixes:

```python
with b.part("shell", role="body", collide="decompose", hulls=6):   # convex pieces, automatically
    ...
b.collider("box", size=(W, T, H), loc=(0, -D / 2 + T / 2, H / 2))  # or author the shapes
b.collider("capsule", radius=0.2, height=1.6, loc=(0, 0, 0.8))     # height end to end, along Z
```

- `collide="decompose"` splits the part into at most `hulls` (default 8) convex pieces where
  walls meet cavities.
- `b.collider(shape, size=None, radius=None, height=None, loc=(0,0,0), rot=(0,0,0), part=None)`:
  `"box"` (`size`), `"sphere"` (`radius`), `"capsule"` and `"cylinder"` (`radius`, `height`,
  along local Z); `loc` is the centre. They export as `UBX_` (axis-aligned box), `USP_`, `UCP_`
  or `UCX_` (turned box, cylinder) for Unreal, as collider nodes in the GLB for three.js, and
  in `collision.json`. **Once you author any collider, only colliders and parts that pass
  `collide=` explicitly make collision.**
- Thin wires, handles, cards and trim: `collide=False`.


## Checking a family without Blender

`weld_assets_kit` with `family: "<family>"` (a name under `Art/Generators/` or its folder)
loads the family with the installed kit and returns its knobs, kinds, presets, hash and
`issues` (must be `[]`). Without `family` it returns the kit's own API. The person can run the
same in a terminal: `weld assets kit describe [<family>]` <!-- human -->.

## Budgets (LOD0 tris per size class)

The game's `[tiers.<name>]` in assets.toml set them; when a tier leaves one out, the defaults are
small `[50, 3000]`, medium `[1000, 8000]`, hero `[3000, 20000]`. Below the minimum is a warning
(`tris_min`, "may look plain"), above the maximum an error (`tris_budget`; LOD0 is first
rebuilt at lower detail levels to fit).

## Running stages by hand

When `weld_assets_try` is not available: write `<W>/spec.json` (contract §3) with at least
`slot`, `family {path}`, `repo`, `size_m`, `sockets`, `draft: true`, then run each stage:

```
Blender -b --factory-startup --python-exit-code 1 --python <weld>/blender/run_stage.py -- --stage generate --workdir <W>
... --stage optimize, --stage export, --stage validate, then --stage render --draft
```

Exit 0 ok, 2 the result fails (read `<W>/validate/qa.json`), 1 error (read the stage's
`report.json`). The contact sheet is `<W>/render/contact.png`.
