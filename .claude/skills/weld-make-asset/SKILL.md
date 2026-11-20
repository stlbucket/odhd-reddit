---
name: weld-make-asset
description: Deprecated - use the weld-assets skill; removed in 0.5.0. Making a 3D game asset (prop, character, environment piece) from a brief, or continuing an old asset pipeline run waiting at a gate, now goes through Weld's asset library and its producers.
when_to_use: Only to find the weld-assets skill, or for an old asset pipeline run (weld_asset_make) still waiting at a concept, mesh or engine gate.
---
<!-- weld:generated: Weld's `make-asset` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Make an asset (moved to weld-assets)

This skill moved into **weld-assets** (assets v3: one asset library for every 2D and 3D asset,
with generator, model, script, import and capture producers). Use that skill for any new asset; a
concept or mesh from an open model is its model producer. The old pipeline (`weld_asset_make`,
`weld_asset_get`, `weld_asset_gate`) still runs through 0.4.x and answers with a `WELD-E5283`
notice naming its replacement. For a run still waiting at one of its gates, see
[reference/gates.md](reference/gates.md): the decision there is always the person's.

If reading a reference file is refused or would ask for approval, get it with the `weld_skill_reference` tool (`skill: "make-asset"`, `name: "gates"`).
