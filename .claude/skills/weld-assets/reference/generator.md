# The generator producer: a family on weld_kit

A **family** is Python code (`Art/Generators/<family>/generator.py` on weld_kit) that builds
many assets from knobs. Weld runs it in Blender, optimizes, exports, validates, renders and judges
the result. Your job: a family that reads right at game distance, passes QA, and exposes every
meaningful dimension as a knob. Contract: `docs/contracts/asset-pipeline.md` §1–§7 (families,
`assets.toml`, stages, QA) and `docs/contracts/asset-library.md` §4.1 (how a round becomes one
library version).

Your tools: `weld_pack_find`, `weld_pack_lessons`, `weld_assets_try` (a slow draft returns a job
id for `weld_job_status`), `weld_assets_measure` (the newest draft's size and the `size_m` to
propose), `weld_assets_kit` (the installed kit's API, or a family's knobs and load issues: use it
instead of reading the kit's files), `weld_assets_build` and `weld_assets_show`.

The kit's API (every Builder and ctx call, LOD rules, running stages by hand) is its own
reference: `weld_skill_reference` with `skill: "weld-asset-author"`, `name: "kit-api"`.

## 0. Never start from square one

Assets stay in their project; knowledge of how to build them is shared.

1. **Search the library** with the brief or the family name: `weld_pack_find` with
   `query: "hurricane oil lantern, four-bar cage, amber glass"`. A good hit with approved
   versions is a head start: `weld agents pack add <name>` <!-- shell --> copies it into
   `Art/Generators/<family>/`, recoloured to this project's palette. Adapt it rather than rewrite.
2. **Read the lessons** (`weld_pack_lessons` with `family`, plus `kit_area` when you lean on one
   kit area). Treat each as a requirement.

Details: `library-and-lessons.md` in this skill.

## 1. The family folder

```
Art/Generators/<family>/      lower_snake, unique in the repo
  generator.py                KINDS, KNOBS, build(ctx)
  family.toml                 display_name, description, tags, kinds, default_size_class,
                              default_size_m, sockets
  presets/<kind>.toml         one per kind (required), plus named looks
  tests/                      optional checks
```

`generator.py` imports only the pure half of the kit at module level; `bpy` work happens inside
`build(ctx)` through `ctx.builder()`. `build` must run with `{}` (every knob has a default) and
must return `b.finish(...)`. No `bpy.ops` for construction, no modifiers, no booleans, no
`random` module: `ctx.rng` is the only randomness.

Write it in this order: `family.toml` (description and tags are how others find it), KINDS and
KNOBS (`knobs.md`), `presets/<kind>.toml` for every kind, then `build(ctx)` ground up, one
`b.part(...)` per part, sockets, `b.finish(expect=...)`. Check it loads with `weld_assets_kit`
and `family: "<family>"`: `issues` must be `[]`.

## 2. Parts, roles, sockets, collision, LODs

- One `with b.part(name, role=..., collide=..., parent=..., min_thickness_m=...)` per piece.
  Roles: `body, trim, glass, emissive, foliage, cloth, decal`; each role becomes one material.
- `parent` defaults to the first part; QA fails a part that doesn't touch its parent. Overlap
  joints by a few millimetres.
- Thin parts declare `min_thickness_m`. `collide="hull"`, `"box"`, `"decompose"` (convex
  pieces, for anything hollow or concave: open crates, arches, benches), or `False` for wires,
  handles and trim; or author the shapes with `b.collider("box"|"sphere"|"capsule"|"cylinder",
  ...)`. QA `collision_fit` fails one hull that is mostly empty space. Sockets with
  `b.socket("hand", (x, y, z))` for every socket the slot lists.
- Long or detailed surfaces get a texture of their own (weld_kit 0.2.0), not the palette atlas,
  which smears over a long asset (QA warns `atlas_stretch`): `b.texture(...)` +
  `b.material(role, texture=...)` and `uv=` on the part. Leaves, grass and decals are alpha
  cards (`b.cards`, `b.card`, `b.decal`) on a masked material. API and rules: the kit-api
  reference ("Textures, UVs and alpha cards", "Collision").
- Build every part at LOD0; a LOD is kept only at 60-130% of its target tris, otherwise Weld
  decimates instead (`weld_assets_try` says which happened).
- Seeded variants: all variation through `ctx.rng`; each variant is a separate mesh in the game,
  and all variants of one round are **one library version**, reviewed together.

## 3. The fast loop: try, look, fix

```
weld_assets_try {"slot": "<Slot>"}   # generate -> draft render; returns the contact sheet path
```

Open the contact sheet PNG and look: floating parts, buried detail, the wrong read from 3/4, thin
parts vanishing at LOD1/LOD2, the bbox against `size_m`, collision over wires or over an open
top (`collide="decompose"`), smeared colour on long parts (a texture of its own), leaf cards
showing as opaque squares (a masked material). Fix, try again.
Try two or three seeds (`seed: 1`, `2`) before calling it done. Your own checklist and how the
judge scores: `review-rubric.md`.

## 4. Build it into the library

When the sheet passes your own check, build: `weld_assets_build` with `assets: ["<Asset>"]` for
a library asset (or `slots: ["<Slot>"]` for an `assets.toml` slot). Every stage runs on the
person's own machines; the round of variants becomes one library version with QA, judge and import
checks in its envelope. When QA fails or the judge marks a defect, the hub requests changes
automatically with the judge's fixes as the note: apply them, try, build again. Otherwise the
version waits for a person's review (or the owner's auto-approve).

## 5. Working in parallel

Stay inside your own family folder and scratch dir. Don't edit `Art/Generators/_lib/`,
`blender/weld_kit/` or `Art/palette.toml` during a wave: say what you need in the Work item.
One Work item, one family; commit with `weld_commit`, merge with `weld_merge`.

## 6. Share it

Once the family's assets are approved, Weld offers to publish it to the pack library. Only a
person publishes, in their own terminal: `weld agents pack publish <family>` <!-- human -->.
