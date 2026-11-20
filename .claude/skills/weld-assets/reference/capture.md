# The capture producer: keep what is in the game

Capture snapshots an asset's current game-side files as a new version: after a material or mesh
edit in the editor or a DCC, or for drift the asset scan found. Weld never overwrites such edits
silently: capture keeps them, a re-import brings the library version back. Contract:
`asset-library.md` §4.1, §8.

`weld_assets_capture` with `asset`, optional `paths` and `reason` (`drift`, `material-edit` or
`hand-edit`). The person's form: `weld assets capture <asset> --reason material-edit` <!-- human -->.

- Without paths it takes all of the asset's files: Unreal's `Content/Weld/Assets/<Asset>/`, a web
  game's `public/assets/<Asset>/`, an iOS game's `Resources/Assets/<Asset>/`. Paths may be Unreal
  package paths (`/Game/Weld/Assets/<Asset>/M_X`) or files and folders in the checkout.
- An asset not in the library yet is created (`kind` when it isn't obvious).
- The parent is the in-game (else newest) version; capturing over an AI-made parent records
  `compositeWithTrainedAlgorithmicMedia`.
- The version folder mirrors the game paths and commits through the merge queue.

## The scan

`weld_assets_scan` (read only; it never opens an editor) indexes the game's content and `Art/`
against the library and reports:

| finding | means | fix |
|---|---|---|
| `drift` (`WELD-E5279`) | an in-game file differs from its recorded import (a re-import, a material edit, a hand edit) | capture it, or re-import the library version |
| `untracked` (`WELD-E5280`) | a mesh, texture or material no library asset owns | add it (its script, or an import with a license); capture when it belongs to an existing asset |
| `missing` | a recorded import's file is gone | re-import |

Each finding carries the exact command. Tell the person what it found; keeping or reverting a
change is their call.
