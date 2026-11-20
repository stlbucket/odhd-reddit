---
name: weld-asset-author
description: Deprecated - use the weld-assets skill (its generator reference); removed in 0.5.0. Authoring or adapting a Weld generator family (Art/Generators/<family>/generator.py on weld_kit) is now the asset library's generator producer.
when_to_use: Only to find the weld-assets skill, or to read the weld_kit API reference (kit-api), which stays here.
---
<!-- weld:generated: Weld's `weld-asset-author` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Author a generator family (moved to weld-assets)

This skill moved into **weld-assets**, whose `generator` reference covers writing and adapting
families, knobs, the try, look, fix loop and how a round becomes one library version. The kit's
API stays here as its own reference: [reference/kit-api.md](reference/kit-api.md) (also through
`weld_skill_reference` with `skill: "weld-asset-author"`, `name: "kit-api"`, or `weld_assets_kit`
for the installed kit).
