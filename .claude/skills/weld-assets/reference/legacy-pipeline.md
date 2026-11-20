# The old asset surface (through 0.4.x, removed in 0.5.0)

New work goes through the library producers. The old pipelines still run until the migration
(`#809`) moves their records into the library; each old tool and command answers with a
`WELD-E5283` notice naming its replacement.

| old | new |
|---|---|
| `weld_asset_make` (concept → image-to-3D → Blender → import, three gates) | the model producer (`model.md`), then a person's review |
| `weld_asset_get` | `weld_assets_show` |
| `weld_asset_gate` (propose a gate decision) | none: decisions are a person's (web, the Weld app, their terminal) |
| `weld_assets_try`, `weld_assets_kit`, `weld_assets_measure` | still the generator author's loop (`generator.md`) |
| `weld_assets_promote` | a person's Approve (it puts the version in the game) |
| `weld_assets_show` with `slot` | `weld_assets_show` with `asset` |
| `weld_assets_build` with `slots`/`sets` | `weld_assets_build` with `assets` |

## A v1 run still waiting at a gate

A run started with the old pipeline still pauses at its gates (concept, mesh, engine). Show the
person the previews and a short honest assessment, then let them decide on the Needs-you item or
the asset's page, or in their own terminal:
`weld assets gate <id> <concept|mesh|engine> --approve|--regenerate|--reject --note "..."` <!-- human -->.
A proposal from you (`weld_asset_gate`) only records what they said; they still confirm it. Notes
that work are specific and visual ("bottle neck 30% thinner; cork a darker separate material").
Never approve a gate yourself, and never reword a prompt an image API's content filter refused.
