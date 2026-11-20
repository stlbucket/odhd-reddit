# The model producer: open models on a GPU node

An open model from the game's catalog makes the version: a concept image (`text_to_image`), a
mesh from an image (`image_to_3d`), a Gaussian splat from an image (`image_to_splat`), or a
concept chained into either. It runs as a `model.run` job on the
person's own GPU node (no approval needed for their own jobs), and the version records every step:
the model, its pinned revision and weights hash, seed, prompt, parameters and input hashes, plus
each model's license. A model-made version is AI-generated (`trainedAlgorithmicMedia`) and shows
so everywhere, including the game's AI-disclosure report. Contract: `asset-library.md` §6a.

## The catalog

`weld_assets_models` lists it (`task` filters, `model` returns one entry). Weld ships
`flux1-schnell` and `flux2-klein-4b` (text to image, Apache-2.0), `trellis2-4b` (image to
3D, MIT) and `triposplat` (image to splat, MIT, with DINOv3 and Apache-2.0 component licenses;
no GPU runner for it yet, so only placeholder runs work), plus one **hosted** model:
`tripo-3d` (image to a textured PBR GLB on Tripo's servers, with the person's own Tripo key; see
below). A team adds its own as `.weld/models/<id>.toml` with a runner script and a license
(`WELD-E5275` without one); an id that is a curated model's is refused (`WELD-E5286`). A team
model's runner runs only on the owner's own node or with that node owner's approval.

## Making a version

`weld_assets_add` with the asset name and the model steps, or in the person's terminal:

- concept only: `weld assets add <name> --model flux1-schnell --prompt "<brief>"` <!-- human -->
- chained, concept then mesh: `weld assets add <name> --model flux1-schnell --model trellis2-4b --prompt "<brief>" --seed 7` <!-- human -->
- a mesh from an existing image: `weld assets add <name> --model trellis2-4b --input concept.png` <!-- human -->

`--model` repeats and chains in order; `--prompt` (and `--negative-prompt`) go to the first
text-to-image step; `--seed` fixes the seed; `--input` gives the image for an image-to-3D first
step. In a chained run the concept image is recorded as the version's input, not as an asset.

**The prompt is the picture.** FLUX reads about the first 200 words and draws every noun it sees:
keep it under ~60 words (shape, materials, colours, proportions), name only what should be in the
picture (no "no X", no gameplay or camera talk), and phrase notes positively ("empty amber glass",
not "no flame").

## One computer, no NVIDIA GPU: hosted image to 3D (`tripo-3d`)

On a Mac (or any machine without a 16-24 GB NVIDIA GPU) the mesh can come from Tripo's hosted
API with the person's own key: `weld_assets_add` with `model: ["tripo-3d"]` and an image, or in
their terminal `weld assets add <name> --model tripo-3d --input concept.png` <!-- human -->. A
FLUX concept chains into it on a Mac with the image runner (`--model flux2-klein-4b --model
tripo-3d --prompt "…"`). The run stays on the person's own machine, the image goes to Tripo, and
the mesh goes through the same Blender cleanup as any image-to-3D mesh before it becomes a
version. It records Tripo's model version and Tripo's terms ("Tripo API Terms (paid)":
commercial use, Tripo doesn't train on it) as the model's license, and is AI-generated.

- **Opt-in only, and the game's choice:** Tripo is off until the game turns it on, in two places:
  `"Tripo API Terms (paid)"` in `[assets] model_licenses` (`.weld/project.toml`) and Tripo ticked
  in the project's AI providers (a project owner, on the web or in the app). Don't turn either on
  yourself; if it's off, offer the Blender route or a web-tool import and say how the game opts in.

- **The key is the person's, and only they enter it**, in a terminal on that machine:
  `weld node secret set tripo` <!-- human -->. Never ask for a key, never put one in a command,
  a file or a message, and never run that command yourself (you are refused). `WELD-E4450`
  means there is no key on that machine: tell the person that command.
- **It costs the person money:** about 30 credits (~$0.30) a model, 40 with
  `texture_quality: "detailed"`. Weld shows the estimate and their balance when the run is
  submitted, checks their budget caps, and refuses a run their balance can't pay
  (`WELD-E4456`). Say the cost before you start one, and don't start retakes in a loop.
- `WELD-E4452`: the project's AI providers don't name Tripo (the default); only a project owner changes that
  (Settings › AI providers on the web or in the app). `WELD-E4457`: a chained step can't run on
  this machine; give the image instead (`--input`). A refused, failed or timed-out run
  (`WELD-E4453`-`WELD-E4455`) leaves nothing behind: no partial file, no version.
- Params: `texture` and `pbr` (default on), `texture_quality` (`standard` | `detailed`),
  `face_limit` (1000-200000).

## Made it on a website: import it

When the person makes the model in a web tool (Tripo's, Meshy's, any other) and downloads the
GLB, it becomes a version through the **import** producer, not a model run:

1. Ask where the file is and what the site's terms say about the output (the license id, for
   example the plan's terms; `CC-BY-4.0` for a free Meshy model). Never guess one.
2. `weld_assets_add` with `name`, `files: ["~/Downloads/lantern.glb"]`, `source: "url"`,
   `source_name` (the site), `url` (the model's page, when there is one), `license` and
   `ai: true`; or the person, in their terminal:
   `weld assets add Lantern ~/Downloads/lantern.glb --source url --license <id> --ai` <!-- human -->
3. It waits for review like any version, recorded as AI-generated with the site and license.
   A change request on it is answered by importing the changed file again
   ([import.md](import.md)).

## Change requests

A change request's note is folded into the prompt of the next run: `weld_assets_build` with the
asset re-runs its recorded steps (same models and seed unless the note asks otherwise) and the new
version answers the change request.

## When it fails

Hosted runs: the codes above. GPU runs:

GPU out of memory: a lower `resolution` or `low_vram`; `WELD-E4056` (the GPU machine ran low on
system memory): ask its owner to close heavy programs; `WELD-E5276`: the node's weights differ
from the catalog, re-install them there. Read the job with `weld_job_logs`.
