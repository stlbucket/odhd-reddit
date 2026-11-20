---
name: weld-assets
description: Make, add or change any asset that goes into the game (3D props, characters, environment pieces; textures, sprites, UI, decals) through Weld's asset library - one library for every 2D and 3D asset, whoever or whatever made it. Use when the user asks to "make a prop/model/asset/texture", "generate a <thing> in our style", "add these files I bought", "write/fix/adapt a generator", "register my Blender script", "the material changed in the editor", to answer a change request on an asset, or when a scan finds untracked assets or drift.
when_to_use: Look first (weld_assets_list, weld_assets_show), pick the producer (generator, model, script, import, capture), make a version with weld_assets_add / weld_assets_build / weld_assets_capture, then tell the person it waits for their review. Approve, Request changes, Reject, Reopen and Retire are a person's decisions, never yours.
---
<!-- weld:generated: Weld's `weld-assets` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Weld assets

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-assets"`, `name`: the file name without `.md`).

Weld keeps **one asset library** per game (contract `docs/contracts/asset-library.md`). Every
asset that can go into the game lives there, with an immutable history of how each version was
made. Your job: make good versions through the right producer, and hand the decision to a person.

## The model

- **Asset**: one thing that can go into the game, with a permanent name (PascalCase, its
  `Art/<Asset>/` folder). Kinds: `static_mesh`, `skeletal_mesh`, `texture`, `sprite`, `ui`,
  `decal`, `flipbook`. Concept images are a version's inputs, never assets. No audio.
- **Version** (`v1`, `v2`, ...): one review round. It holds **all** the asset's variants, which
  are reviewed and approved together. Numbers count rounds.
- **Producer**: what made a version: `generator` (a family on weld_kit), `model` (an open model
  from the catalog on a GPU node), `script` (a committed Blender or Python script), `import`
  (external files with a license) or `capture` (the game's current files).
- **Envelope**: the record of how: producer and recipe, inputs by hash, checks (QA, judge,
  import), provenance (node, job, time, whether it is AI-generated, licenses). Weld fills it;
  never strip or fake it, and never present AI-made work as hand-made.
- **Lifecycle**: `building` → `needs_review` → `approved` | `changes_requested` | `rejected`.
  **Approve** makes the asset final and puts it in the game (one batched import through Work and
  the merge queue). **Request changes** (with a note) starts the next version. **Reject** kills
  that version. **Retire** removes the whole asset from the library and the game. **Reopen** turns
  a final asset back to active so it builds again.

**Decisions are human-only.** Approve, Request changes, Reject, Reopen, Retire, withdrawing a
change request and Import now are a person's, made on the web (Assets), in the Weld app on
iPhone or iPad, or in their own terminal. You have no tool for them and the hub refuses agents
(`WELD-E5264`). Never approve on someone's behalf, even when asked to "just do everything": show
them what to look at and ask them to decide. The judge's automatic Request changes and owner
auto-approve are the only automated decisions.

## 1. Look first

- `weld_assets_list` (`{kind?, status?, producer?, hidden?, q?}`): the Library: each asset's
  in-game version, its pending version, producer, AI flag and open change requests. `hidden`
  includes retired ones.
- `weld_assets_show` (`{asset, version?}`): one asset: its version timeline, the envelope
  (recipe, provenance, license), change requests, events and where it is used.
- `weld_assets_models`: the open-model catalog (curated plus `.weld/models/*.toml`).
- `weld_assets_scan`: untracked game assets, drift and missing files, each with its fix.

An asset that already exists gets a **new version**, not a new asset. Declare or update your
Work item first (scope `asset:<Asset>`, see the `weld-coordination` skill).

## 2. Pick the producer

**Blender or the GPU is chosen per asset, not by you.** Follow, in order: the asset's own
producer (`weld_assets_show`: `detail.asset.default_producer`, and `route` says what the next
version uses and why), else the game's default (`.weld/project.toml` `[assets] default_producer`,
Blender's `generator` unless the game says otherwise; per-category defaults in
`[assets.category_producers]`). A new asset from a brief: `weld_assets_add` with `name`, `kind`
and `brief` only registers it on the game's default route; then build it. Put the size in the
brief (`6 x 0.3 x 4 m`, or `4 m tall`): a mesh far off it fails the `size_brief` check and the
judge sends it back.

When the request doesn't fit that route (for example "make a hero saguaro that matches this
concept" on a Blender game), or an answer carries **`suggest_route`** (from `weld_assets_show`,
`weld_assets_add` or `weld_assets_build`), **ask the person one question** and wait: use
`suggest_route.question` (it names why, the trade-offs and the GPU node that would run it). Never
switch on your own. When they agree, `weld_assets_route` with `producer: "model"` (or `"blender"`)
and `reason`: their answer; then `weld_assets_build`. If they say no, stay on the default route and
don't ask again for that asset. If no node of the game can run the GPU route (the suggestion's
`node_problem`; one computer without an NVIDIA GPU is a normal setup), don't push it: offer the
Blender route, a hosted image-to-3D run with the person's own Tripo key (`tripo-3d`, about $0.30 a
model; opt-in only, when the game has turned Tripo on; see [reference/model.md](reference/model.md)), or importing a model the person makes in a
web tool (`weld_assets_add` with files, `source: "url"`, a license and `ai: true`). The trade-offs to say:

- **Blender (procedural or script):** consistent style, editable knobs, cheap variants, clean
  topology, UVs, LODs and collision, runs on any Mac; limited to what the kit or the script can
  express.
- **GPU (image-to-3D):** organic, detailed one-offs that match a concept; dense or messy meshes,
  baked lighting, collision needs fixing, style drift between takes, not deterministic, needs a
  16-24 GB NVIDIA GPU, and model licenses matter.

Weld suggests the GPU for organic, one-off ("hero"), creature or scan-like briefs, a concept to
match closely, a QA or judge `kit_limit` finding, and repeated procedural retakes (2 in a row by
default). Only a game that set `gpu_fallback = "auto"` switches by itself, recorded as `fallback`.
Every version records why its route was used (`route_reason`: default, person, agent with a
reason, fallback); an agent's choice without a reason is recorded as such, so pass `route_reason`
(`weld_assets_add`) or `reason` (`weld_assets_route`) with the person's answer.

| The person wants | Producer | How | Reference |
|---|---|---|---|
| a family of props built as code (knobs, parts, sockets, LODs) | generator | `Art/Generators/<family>/` + `weld_assets_build` | [reference/generator.md](reference/generator.md) |
| a concept image, a 3D mesh from an image, or both, from an open model | model | `weld_assets_add` with a model (or the human's command below) | [reference/model.md](reference/model.md) |
| a hand-written Blender or Python script that makes the asset | script | `weld_assets_add` with `script` | [reference/script.md](reference/script.md) |
| files from a store, a pack, a URL or made by hand | import | `weld_assets_add` with `files`, `source`, `license` | [reference/import.md](reference/import.md) |
| keep an edit made in the editor or a DCC, or drift the scan found | capture | `weld_assets_capture` | [reference/capture.md](reference/capture.md) |
| a rigged character, multi-part | script (+ components) | see the reference | [reference/characters.md](reference/characters.md) |

For generator families also: [reference/knobs.md](reference/knobs.md) (knob design),
[reference/worked-examples.md](reference/worked-examples.md) (the kit's `lantern` and `crate`;
kit 0.2.0's leaf-card tree, tiled 10 m fence and open crate with authored collision),
[reference/library-and-lessons.md](reference/library-and-lessons.md) (find, adapt, publish) and
[reference/review-rubric.md](reference/review-rubric.md) (QA, the judge, your own check). The kit's
API is its own reference: `weld_skill_reference` with `skill: "weld-asset-author"`,
`name: "kit-api"`, or `weld_assets_kit` for the installed kit.

Every producer ends the same way: the outputs are uploaded (bytes the hub has are skipped), the
version is submitted, and its files commit to `Art/<Asset>/v<n>/` through a Work and the merge
queue (never the person's own checkout). The version then waits in the Review queue.

## 3. After a version is submitted

Tell the person, in a few lines: the asset and version, the producer, what to look at (previews,
size, triangle count, license), your honest assessment against the brief, and that the decision is
theirs: on the web (Assets > Review), in the Weld app, or in their terminal. Then do other work;
check `weld_assets_show` at most once a minute while a job runs, and follow jobs with
`weld_job_status` / `weld_job_logs`.

## 4. Change requests

A Request changes (by a person, or the judge) opens a change request with a note; the next
version answers it.

- **Generator**: apply the note or the judge's fixes as knob or code changes, try, look, then
  `weld_assets_build` with `assets: ["<Asset>"]`.
- **Model**: `weld_assets_build` with the asset re-runs its recorded steps with the note folded
  into the prompt; nothing else to do unless the note asks for another model or input.
- **Script**: edit the script, commit it (`weld_commit`), then `weld_assets_build` with the asset:
  a rebuild runs the recorded script from your current commit.
- **Import / capture**: these have no job; add or capture the changed files again.

Builds plan only active assets with no version or an open change request; a final asset is
skipped until a person reopens it or requests changes (`WELD-E5281` says why per asset). A route
change ("Try on GPU" / "Try in Blender" on the web or in the app, `weld_assets_route`) opens a
change request on the asset: build it like any other; a final asset builds without reopening and
its in-game version stays until the person approves the new one. The first GPU version of an
asset that had none runs the default chain (a concept image, then image-to-3D) on the brief.

## 5. Drift and untracked files

Writing asset files into the game outside a Weld command leaves them without versions,
provenance or a license. Don't. When you or someone did, `weld_assets_scan` lists each finding
with its fix: an untracked file → add it (its script, or an import), drift → capture it (Weld
never overwrites an edit silently), missing → a re-import. Tell the person what it found: keeping
or reverting a change is their call.

## 6. The old surface (until 0.5.0)

The v1 pipeline (`weld_asset_make`, `weld_asset_get`, `weld_asset_gate`) and the v2 slot tools
(`weld_assets_try`, `weld_assets_promote`, `weld_assets_kit`, `weld_assets_measure`) still work
through 0.4.x and answer with a `WELD-E5283` notice naming the new tool or the person's command.
`weld_assets_try`, `weld_assets_kit` and `weld_assets_measure` remain the generator author's
loop. Gates of the old pipeline: [reference/legacy-pipeline.md](reference/legacy-pipeline.md).

## When things fail

Errors are `WELD-E52xx` with a fix. The common ones: `WELD-E5277` (the script isn't committed),
`WELD-E5278` (an import without a license), `WELD-E5267` (an incomplete envelope: submit through a
producer), `WELD-E5281` (nothing to build), `WELD-E5276` (a GPU node's weights differ from the
catalog). A job that fails: read `weld_job_logs`, fix, build again. Report Weld problems as
friction (`weld-coordination` skill).
