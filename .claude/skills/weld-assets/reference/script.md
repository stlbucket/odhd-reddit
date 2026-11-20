# The script producer: the script is the recipe

A committed Blender or Python script that makes an asset becomes its recipe: Weld records the
script's path, the commit it ran from and its SHA-256, runs it as a job on the person's own
machines (this one first) and turns what it writes into a version. Rebuilds run it again, so every
version can be made again from history. Contract: `asset-library.md` §4.1.

## Register it

`weld_assets_add` with `name`, `script` (repo-relative), `runner` (`blender` or `python`; default
Blender when the script imports bpy), `args` and `inputs` (component assets). The person's form:
`weld assets add <name> --script Art/Scripts/barrel.py --blender` <!-- human -->, with
`--input <asset>` for each component asset and script arguments after `--`.

- The script must be **committed and unchanged** (`WELD-E5277` otherwise); the checkout's branch
  is pushed so the commit is on the hub. Commit with `weld_commit` first.
- It runs as `blender.run` (Weld's Blender) or `python.run` (Weld's Python, with numpy and PIL),
  in a checkout of the recorded commit.

## What the script gets and writes

The script writes its files to **`$WELD_ASSET_OUT`**:

- top-level files are variant 0;
- a folder named by a number (`1/`) is that variant;
- or an `outputs.json` says it exactly:
  `{"variants": [{"index", "name"?, "files": [{"path", "role"?, "engine"?}]}]}`.

It also gets `WELD_ASSET_NAME`, `WELD_ASSET_KIND`, `WELD_ASSET_VERSION` (the number it makes) and
`WELD_ASSET_INPUTS` (`[{asset, version, path}]`, the component assets' `Art/<Asset>/v<n>`).

Roles come from the file name: `.blend` source, `.fbx`/`.glb` export, `M_`/`MI_` material, images
texture, `preview`/`thumb` preview, `UCX_`/`collision` collision, `qa.json` report. A `.json`
material output describes a material instance the version owns (contract §7, "Materials").

The envelope: a `script` recipe (path, the commit it ran from, the file's SHA-256, runner, args),
the component inputs by the digest of their in-game or newest version, and
`algorithmicMedia` as its source type.

## Rebuild and change requests

`weld_assets_build` with the asset, or `weld assets build <name>` <!-- human -->, runs the
recorded script again **from your current commit**: to answer a change request, edit the script,
commit it, then build. The new version answers the open change request.

Write scripts deterministically (seeded randomness, no time-based names) and keep them inside the
game repo, never in a scratch folder: that is what makes the asset rebuildable.
