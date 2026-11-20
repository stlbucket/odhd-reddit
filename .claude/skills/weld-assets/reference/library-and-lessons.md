# The library and lessons: share how, never what

Assets (meshes, textures, renders, `Content/`) never leave their project. What crosses
projects on the same hub is **knowledge**: generator families (code, knobs, presets) and
lessons. Full description: `docs/assets-library.md`.

## Find before you write

```
weld_pack_find {"query": "<slot brief or family name>"}     # best first
```

Results rank by name, then tags and kinds, then description, plus a little for proven
quality (approved versions, best judge score). A hit shows its kinds, tags, how many
versions it got approved and where it was proven.

- **Good hit** (same object, approved versions): `weld agents pack add <name>` <!-- shell -->. It lands in
  `Art/Generators/<family>/` with the style roles mapped onto this project's palette
  (`metal_dark` -> your darkest metal). Use `--as <family>` for another folder name.
- **Close hit** (similar construction: a brazier when you need a fire bowl): add it under
  a new name and adapt: rename kinds, change knob ranges, add or drop parts. Keep the
  patterns that got it approved.
- **No hit**: write it, using the worked examples.

After adding, check `weld agents pack add`'s warnings <!-- shell -->: a style role your palette lacks (add it
under `[roles]` in `Art/palette.toml`, or ask in the Work item if palette changes are
frozen) or a colour the source project never gave a role (pick one of yours).

## Read the lessons

```
weld_pack_lessons {"family": "<family>", "kit_area": "geo.sweep", "limit": 12}   # kit_area, limit optional
```

Lessons are recorded automatically: a QA failure and the change that made it pass, judge
fixes that raised a score, human retake notes, knob deltas on approved versions. They
come from every project you are a member of, folded when the same lesson repeats, with
fixes from people and the judge first. Each line is a symptom, a fix and where it came
from. Apply them up front: they are why the next lantern should not start from zero.

## Publish when it is good

A person runs it in their own terminal, not an agent:
`weld agents pack publish <family> [--dry-run] [--private]` <!-- human -->

Weld offers this once every slot of the family is approved (after an assets build and the
human's approval of each version, and on the web Packs page). The hub refuses agent tokens:
tell the user the offer and the command.

- Validates the family with `run_stage.py describe` (it must load; `issues` empty).
- Rewrites palette colour names at colour positions (palette knob defaults and choices,
  `color=`, `ctx.color(...)`, preset values) to this project's `[roles]`, so the family is
  style-neutral. Colours with no role are kept and warned about: give them a role.
- Keeps only source (`.py`, `.toml`, `.json`, `.md`, `.txt`); meshes, textures, renders,
  `Content/`, caches and large files are left out and listed.
- Records provenance: origin project, family hash, kit version, author, approved versions
  and their judge scores. Publishing an unchanged family is a no-op; a changed one bumps
  the patch version.
- Shared with everyone on the hub by default; `--private` limits it to the origin
  project's members.

Do not publish a family whose versions were never approved: the library is for knowledge
that worked.
