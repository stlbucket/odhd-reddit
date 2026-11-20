# Characters: the shared skeleton and rigged multi-part characters

Rigged characters are not generator families. They are `skeletal_mesh` assets made by the
**script producer** running Weld's rigging library (Rigify-based) from the game repo:
`Art/Scripts/weld_rig/run.py`. Contract: `docs/contracts/asset-library.md` §3a.

Never hand-roll a rig script, export an FBX yourself or import a character with an editor
script: the library gives every vertex weights (or fails the build), exports only the game
skeleton in Unreal's units, and records the lineage; the import service puts it on the shared
Skeleton with a physics asset, an IK Rig and an IK Retargeter.

## Worked example: a 4-part hero on the game's skeleton

1. **The library is in the game** at `Art/Scripts/weld_rig/`, committed like any other file
   (the recipe's commit pins it). Its version is `RIG_VERSION` in `spec.py`. If it is missing
   or older than this Weld's, report it as Weld friction rather than writing your own.
2. **One shared skeleton per game.** Check the library first (`weld_assets_list` with
   kind `skeletal_mesh`); make it only when there is none:

   ```
   weld_assets_add {"name": "GameSkeleton", "kind": "skeletal_mesh",
     "script": "Art/Scripts/weld_rig/run.py", "runner": "blender",
     "args": ["skeleton", "--height", "1.8", "--pose", "A"]}
   ```

   `--fingers` adds 30 finger bones (54 in all, budget 75). The pose is the rest pose every
   character shares: A (arms 45° down) unless the game's animations are T-pose.
3. **The parts are assets.** Body, head, hands and a coat, each its own asset: made by a
   generator, the model producer, or imported. MakeHuman exports are CC0:

   ```
   weld_assets_add {"name": "HeroBody", "files": ["body.fbx"], "source": "pack",
     "url": "http://www.makehumancommunity.org", "license": "CC0-1.0"}
   ```

   Parts share one space (the body's); they may be in centimeters (`--units auto` handles it)
   and in another arm pose (say so with `--source-pose T`). Their own rigs are dropped.
4. **The character** names the skeleton and parts, as inputs and as arguments:

   ```
   weld_assets_add {"name": "Hero", "kind": "skeletal_mesh",
     "script": "Art/Scripts/weld_rig/run.py", "runner": "blender",
     "inputs": ["GameSkeleton", "HeroBody", "HeroHead", "HeroHands", "HeroCoat"],
     "args": ["character", "--skeleton", "GameSkeleton", "--part", "body=HeroBody",
              "--part", "head=HeroHead", "--part", "hands=HeroHands", "--part", "coat=HeroCoat",
              "--source-pose", "T"]}
   ```

   Binds: the body, head and hands get bone heat (`:auto`), other parts take the body's
   weights (`:transfer`, so a coat follows the skin under it); `--part helmet=Helmet:rigid:head`
   pins a hard part to one bone. `--mode modular` keeps one skinned mesh per part on the same
   skeleton (outfits you swap at runtime) instead of one merged mesh.
5. **Read `rig.json`** in the version (also its QA check): `validation.ok`, every mesh's
   `unweighted` = 0, `max_influences` ≤ 4, `skeleton.hash` equal to the skeleton's
   `skeleton.json` hash, `parts[].fallback_weighted` (many means bone heat failed on that part:
   check it for overlapping or open geometry). A build with problems fails at the `script` step
   and says which.
6. **Review and approve** (a person). The import brings in `SK_Hero` on
   `SK_GameSkeleton_Skeleton`, `SK_Hero_PhysicsAsset`, `IK_Hero` and `RTG_Hero` (from
   `IK_GameSkeleton`). Web gets `SK_Hero.glb` (a three.js `SkinnedMesh`), iOS `SK_Hero.usdz`.
7. **Changes**: edit nothing in the editor's generated assets except the physics asset, IK Rig
   or retargeter (Weld never rebuilds those); to change the character, change a part (new part
   version) or the recipe's arguments and build the character again (`weld_assets_build {"assets": ["Hero"]}`).

## The short forms

`weld_assets_add` also takes the rig recipe directly, and vendors Weld's rigging library into
`Art/Scripts/weld_rig/` when the game lacks it (commit and push it, then add again):

- the skeleton: `{"name": "GameSkeleton", "new_skeleton": true, "height": 1.8, "pose": "A"}`
  (`fingers` for finger bones);
- a character: `{"name": "Hero", "character": true, "skeleton": "GameSkeleton", "parts":
  ["body=HeroBody", "head=HeroHead", "coat=HeroCoat:transfer"], "source_pose": "T"}`
  (`modular` for one mesh per part). The inputs are filled in from the skeleton and parts.

A person's terminal: `weld assets add GameSkeleton --new-skeleton --height 1.8` <!-- human --> and
`weld assets add Hero --character --skeleton GameSkeleton --part body=HeroBody --part head=HeroHead` <!-- human -->.

## What to say when it fails

- "is a Git LFS pointer": the part's files weren't fetched; the node fetches inputs before the
  script runs, so an old node or a missing LFS object (push it) is the cause.
- "the skeleton asset X is not one of the version's inputs": add `--input X`.
- "no bone weights" / "influences": a part's geometry defeats bone heat even per piece; bind it
  `:transfer` (clothing) or `:rigid:<bone>` (hard parts).
- In Unreal "did not go on the shared skeleton": its bones differ from the skeleton's (a
  character built without `--skeleton`, or against an older skeleton version): rebuild it on
  the in-game skeleton.
