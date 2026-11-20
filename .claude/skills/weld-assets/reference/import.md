# The import producer: external files with a license

Files from a store, a pack, a URL or made by hand become a version of an asset, with their source
and license recorded. Contract: `asset-library.md` §4.1.

`weld_assets_add` with `name`, `files` (paths on this machine), `source` (`store`, `pack`, `url`
or `hand`), `source_name`, `url`, `license` and `ai` (true when a model made the files). The
person's form: `weld assets add <name> crate.fbx crate_BaseColor.png --source store --license CC0-1.0` <!-- human -->,
with `--ai` when a model made them and `--kind` when the kind isn't obvious.

- **A license is required** (`WELD-E5278`): an SPDX id (`CC0-1.0`, `CC-BY-4.0`) or the store's
  license name. Ask the person when you don't know it; never guess one.
- Each file goes in variant 0 under its own name, is hashed and uploaded (bytes the hub has are
  skipped), and commits to `Art/<Asset>/v<n>/` through the merge queue.
- The source type is `digitalArt`, or `trainedAlgorithmicMedia` with `ai`, so the AI-disclosure
  report stays right.
- `inputs` names component assets for a multi-part asset.
- **Gaussian splats** (`.spz`, `.splat`, or a 3DGS `.ply` from a capture app): the asset is a
  `splat`. Add the PLY and, when the capture tool makes one, the SPZ together (the PLY is
  Unreal's, the SPZ the web's). Weld reads the point count, refuses a file over the game's tier
  budget (`WELD-E5300`: compress to SPZ or prune in the capture tool), renders a Blender 5.3
  turntable for review, and records `digitalCapture`. Splats have no collision: tell the person
  to pair it with a proxy `static_mesh` (`<Asset>Collision`). Unreal needs the NanoGS plugin
  (`weld game doctor` checks it) <!-- human -->; iOS games can't show splats yet. Contract §3b.

- **A model made on a website** (Tripo, Meshy, any image-to-3D site): `source: "url"`, the
  site as `source_name`, the model page as `url`, the site's output license (ask; free plans
  often differ from paid ones) and `ai: true`. The whole guided path is in
  [model.md](model.md), "Made it on a website".

Imports have no job, so a change request on an imported asset is answered by adding the changed
files again (a new version of the same asset).
