# Worked examples

`lantern` and `crate` live in `blender/families/` (the kit's reference families) and pass
every QA check. The kit 0.2.0 examples (tree, fence, hollow crate) are below in full; they are
the test families `leaftree`, `longfence` and `hollowcrate` in `blender/tests/fixtures/families/`.
Read the code when you need a pattern; this page says which patterns to copy.

## lantern (hero prop, handheld, glowing)

- **Kinds**: `hurricane` (lathed oil tank, bulb globe, wire guard, side air tubes, bail
  handle), `box` (square base, glass box, corner posts, tapered roof, ring handle),
  `candle` (tin cup, straight glass, guard wires, cone cap, ring handle). One preset per
  kind plus a named look (`storm`: tall glass, six wires, heavy wear).
- **Parts and roles**: `body` (role body, hull), `glass` (role **glass**, so it glows from
  the palette's emission), `cage` (role trim, `collide=False`, `min_thickness_m` 8 mm),
  `cap` (parent `glass`), `handle` (parent `cap`, no collision).
- **Ground-up layout**: every height comes from knobs in order: base top, cap bottom, cap
  top, handle rise; if they do not fit it raises a `ValueError` naming the knobs. That is
  why `expect` is exact.
- **Never floating**: a joint overlap `ov` (up to 4 mm, scaled by bar thickness) extends
  the glass into the base and cap, and the guard wires start inside the base ring.
- **Following another part**: guard wires sample the glass profile at a few heights and
  sit `clearance_m` outside it, so changing the glass shape moves the cage with it.
- **LOD awareness**: fewer wire samples and simpler rounded paths when `ctx.lod > 0`;
  hinge bolts use `b.bolt` (gone at LOD1+).
- **Sockets**: `hand` at the top of the handle (the grip), `light` at the flame height
  inside the glass, where the game attaches its point light.
- **Size tracking**: a small `reach(x, y)` helper records the widest extent of every part
  so `finish(expect=(2*half_x, 2*half_y, H))` matches the geometry.
- **Colour knobs** per part (`body.color`, `glass.color`, `cage.color`, `cap.color`,
  `handle.color`) with palette defaults; wear goes through `ctx.color("rust", "grime")`.

## crate (medium prop, stackable, three structures)

- **Kinds**: `slatted` (shipping crate: closed core plus horizontal slats and top boards),
  `panel` (plywood box with frame and corner brackets), `ammo` (panel box with a lid,
  latches and bar handles on the ends).
- **Parts**: `body` (box collision), `frame` (corner posts and rims, role trim, box
  collision), `lid` (ammo only, parent `frame`), `hardware` (corner brackets, bolts,
  latches; no collision), `handles` (ammo only, swept tubes with `rounded_path`).
- **Closed core**: the body is a box inset by the frame thickness, so slats and panels
  always have something to touch (no floating slats) and the collision is simple.
- **Clamped knobs**: frame width is clamped to 30% of the smallest dimension; too-thin
  slats raise a `ValueError` that names `body.slats` and `body.slat_gap_m`.
- **Hardware stands proud** by a known amount (3 mm brackets, 5 mm bolts, 10 mm latches)
  and `expect` adds it, so `bbox_expected` passes for every kind.
- **Handles reach into the recessed core** (they start inside the body) so they attach.
- **Socket** `top` at the lid height: where another crate stacks.
- **Size knobs** `width_m`, `depth_m`, `height_m` in group `size`; the slot's `size_m`
  usually maps straight onto them through a preset.

## Tree with leaf cards (kit 0.2.0)

```python
import math
from weld_kit import fill, knob

KNOBS = [knob("height_m", 3.0, 1.5, 6.0), knob("trunk.radius_m", 0.12, 0.05, 0.4),
         knob("branches.count", 5, 3, 8), knob("leaves.per_branch", 14, 4, 40),
         knob("leaves.card_m", 0.45, 0.2, 1.0)]

def build(ctx):
    k, b = ctx.knob, ctx.builder()
    H, R = k("height_m"), k("trunk.radius_m")
    b.texture("bark", base_color=fill.grain("wood_dark", dark="soot", scale_m=0.15), px=256)
    b.texture("leaves", base_color=fill.leaves("leaf", dark="#2F4A22", per_cell=6),
              px=512, tile=False, cells=(2, 2))
    b.material("body", texture="bark")
    b.material("foliage", texture="leaves", alpha="mask")
    top = H * 0.62
    with b.part("trunk", role="body", collide="hull", uv="cylinder"):
        b.cone(R, R * 0.55, top, base=True, segs=b.segs("normal"))
    tips = []
    with b.part("branches", role="body", collide=False, parent="trunk", uv="smart", lod_max=1):
        for i in range(k("branches.count")):
            a = 2 * math.pi * i / k("branches.count") + ctx.rng.uniform(-0.2, 0.2)
            z0 = top * (0.55 + 0.4 * i / max(k("branches.count") - 1, 1))
            tip = (H * 0.28 * math.cos(a), H * 0.28 * math.sin(a), z0 + H * 0.18)
            b.tube([(0, 0, z0), tip], R * 0.3, segs=max(4, b.segs("small") // 2))
            tips.append((tip, a))
    per = max(2, int(k("leaves.per_branch") * 0.5 ** ctx.lod))      # fewer cards per LOD
    s = k("leaves.card_m")
    with b.part("leaves", role="foliage", collide=False, parent="branches"):
        for tip, a in tips:
            inside = (tip[0] - 0.02 * math.cos(a), tip[1] - 0.02 * math.sin(a), tip[2] - 0.01)
            b.card((s, s), inside, (0, 0, math.degrees(a) + 90), cell=0)   # touches the branch
            b.cards(tip, per - 1, (s, s), (s * 0.9, s * 0.9, s * 0.6), facing="out")
    return b.finish(measure=True)
```

- Bark is one tiled texture on two parts: `cylinder` on the trunk, `smart` on the bent branches.
- Leaves are a 2 x 2 atlas of sprays (`tile=False`, `cells`), masked and two-sided; cards
  never collide, and only the trunk's hull does (a canopy hull would stop the player in mid-air).
- Each LOD halves the cards and LOD2 drops the branches (`lod_max=1`), so every rebuild lands
  in the LOD window instead of being decimated.

## Long fence on a tiled texture (kit 0.2.0)

```python
from weld_kit import fill, knob

KNOBS = [knob("length_m", 10.0, 2.0, 30.0), knob("height_m", 1.1, 0.6, 2.0),
         knob("posts.spacing_m", 2.0, 1.0, 4.0), knob("posts.size_m", 0.12, 0.06, 0.25),
         knob("rails.count", 2, 1, 4)]

def build(ctx):
    k, b = ctx.knob, ctx.builder()
    L, H, P = k("length_m"), k("height_m"), k("posts.size_m")
    b.texture("planks", base_color=fill.grain("wood", dark="wood_dark", scale_m=0.2), px=512)
    b.material("body", texture="planks")
    n = max(2, round(L / k("posts.spacing_m")) + 1)
    with b.part("posts", role="body", uv="cube"):
        for i in range(n):
            b.box((P, P, H), loc=(-L / 2 + P / 2 + (L - P) * i / (n - 1), 0, 0), base=True)
    with b.part("rails", role="body", parent="posts", uv="cube"):
        for j in range(k("rails.count")):
            z = H * (0.3 + 0.55 * j / max(k("rails.count") - 1, 1))
            b.box((L, P * 0.4, P * 0.8), loc=(0, -P * 0.5, z), base=True)
    b.collider("box", size=(L, P * 1.5, H), loc=(0, -P * 0.15, H / 2))
    return b.finish(measure=True)
```

- The grain repeats every metre (512 px at 512 texels per metre) on the 10 m rails and the
  1.1 m posts alike: QA `texel_density` reads about 512 everywhere, stretch near 1.
- One authored box is all the collision a fence needs (`UBX_` in Unreal); the parts' default
  hulls step aside because the build has a collider.

## Prop with authored collision: an open crate (kit 0.2.0)

```python
from weld_kit import kinds, knob

KINDS = kinds("authored", "decompose")
KNOBS = [knob("width_m", 0.8, 0.3, 2.0), knob("depth_m", 0.6, 0.3, 2.0),
         knob("height_m", 0.5, 0.2, 1.5), knob("wall_m", 0.03, 0.01, 0.1)]

def build(ctx):
    k, b = ctx.knob, ctx.builder()
    W, D, H, T = k("width_m"), k("depth_m"), k("height_m"), k("wall_m")
    boards = [((W - 2 * T + 0.004, D - 2 * T + 0.004, T), (0, 0, 0)),     # floor between the walls
              ((W, T, H), (0, -D / 2 + T / 2, 0)), ((W, T, H), (0, D / 2 - T / 2, 0)),
              ((T, D - 2 * T + 0.002, H), (-W / 2 + T / 2, 0, 0)),
              ((T, D - 2 * T + 0.002, H), (W / 2 - T / 2, 0, 0))]
    auto = ctx.kind == "decompose"
    with b.part("shell", role="body", color="wood", collide="decompose" if auto else False,
                hulls=6 if auto else None):
        for size, loc in boards:
            b.box(size, loc=loc, base=True)
    if not auto:
        for size, loc in boards:          # one box per board: the inside stays open
            b.collider("box", size=size, loc=(loc[0], loc[1], size[2] / 2), part="shell")
    return b.finish(expect=(W, D, H))
```

- With the default one hull, QA `collision_fit` fails it (about 25% solid): things would rest
  on an invisible lid. Five authored boxes (`UBX_`) or `collide="decompose"` (about five
  `UCX_` pieces) keep the inside open.
- Boards overlap by a millimetre so no two corners coincide (coincident corners weld into
  non-manifold edges).

## Patterns to copy

| Need | Copy from |
|---|---|
| Revolved shapes with walls | lantern body/cap `lathe` profiles |
| Wires that follow a surface | lantern cage (sampled profile + clearance) |
| Rings and handles | lantern `torus`, crate `tube(rounded_path(...))` |
| Structural kinds sharing parts | crate (`if kind == "ammo"` blocks) |
| Things that must never float | lantern `ov`, crate closed core |
| Exact `expect` | lantern `reach`, crate proud-hardware sum |
| Leaves, grass, decals | tree: alpha atlas + `b.card`/`b.cards`, fewer cards per LOD |
| Long parts that must not smear | fence: tiled `b.texture` + `uv="cube"` |
| Hollow or concave props | open crate: `b.collider` boxes or `collide="decompose"` |
