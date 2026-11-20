# Kickoff: "let's start developing"

Kickoff turns the vision into a game project. Only a human starts it ("that's it, let's start developing"); confirm once before running it. Ideation continues afterwards: the canvas stays live for the whole project, and nothing ripples automatically when a decision changes later.

## 1. Check the board and confirm

Call `weld_vision_get` and tell the human, in a short list:
- which topics have active decisions and which are still open (open is fine),
- whether there are ranked pillars and a visual target (suggest one if missing; don't block),
- what kickoff will do (the steps below), and that their checkout must be clean and on `main`,
- **how to make the concept art** (ask; list only what works now): on a GPU node (only if a node of this game has qualified for `gpu-gen`, see the human's `weld node list` <!-- human -->), an **image API with their own key** (xai or openai; see sketching.md), **themselves on the web** from prompts you write, or skip for now. This becomes `concept_art: gpu|xai|openai|web|skip`. If this machine has a remembered image API and no GPU, kickoff uses it without asking (leave `concept_art` out).

## 2. Draft the art direction WITH the human

The tool never invents taste: you draft the art direction from the decisions and the human approves it. Show it to them before running kickoff:
- `summary`: one paragraph, what the game looks like and why.
- `style_words`: 3-8 words or short phrases that lead every image prompt ("ink wash", "muted palette").
- `negative`: what images must avoid ("photorealistic", "neon").
- `palette`: named colors with hex (`[{name: "Lantern glow", hex: "#ffcc66"}]`).
- `do` and `dont`: short rules artists, agents and critics check ("silhouettes read at 64 px", "no pure black").
- `reference_cards`: the card ids that show the direction (visual targets, chosen sketches).
- `decisions`: the decision ids it comes from.

## 3. Run `weld_vision_kickoff`

First with `dry_run: true` if the human wants to see the plan (nothing changes). Then for real with `art_direction`, `concept_art` (the human's answer above; without it no concept art is made and the result asks you to ask) (and `engine`: `ue` or not set (Unreal, the default, at the newest supported version installed: 5.9, a preview, when installed, else 5.8; `ue5.8` or `ue5.9` picks one), `web` (a three.js browser game), `ios` (an iPhone game built with Xcode, SpriteKit 2D) or `ios-realitykit` (iPhone, RealityKit 3D); ask the human when the vision doesn't settle it; `style`, the closest preset: stylized, realistic or lowpoly). If this Weld version doesn't have the tool, say so and stop.

It runs these steps and reports each one (what happened, or the error code and its fix; the other steps still run):
1. **Art direction**: stored on the hub; the hub publishes `docs/vision/art-direction.md` (the art bible) and `docs/vision/art-direction.toml` (for the asset pipeline) through the merge queue.
2. **Engine scaffold**: declares the Work "Kickoff: add the <engine> project" (this session's Work), adds the engine project to the checkout (what `weld game scaffold` does <!-- human -->; files your team changed are kept and listed), commits it on the Work's branch, pushes it and queues the merge. The scaffold sets `stage = "developing"`. It adds the game's critic rubric, so the merge queue waits for a human approval: ask the human to approve it on the Work page (or `weld merge approve <merge>` <!-- human -->). Never approve it yourself. Refused with `WELD-E2242` (uncommitted changes) or `WELD-E2243` (not on main): fix that and run kickoff again.
3. **GDD and roadmap**, in the same kickoff commit: `docs/gdd.md` is filled from the board (pitch, ranked pillars, references, core loop, world, characters, story, art direction, audio, UI, phases and open questions; every line cites its card `v_…` or decision `vdc_…` id, and what the team hasn't decided is marked **(proposed)**), and the first `.weld/roadmap.toml` is drafted from that GDD's phases. A GDD your team had already changed is kept (the roadmap is drafted from it); an existing roadmap is kept. Refine both afterwards (step 4 below).
4. **Concept art**, the way the human chose. `gpu`: one sketch batch (4 directions x 4) per category into its frame: key art / visual target (`art`), characters and enemies (`characters`), environments (`world`), props, UI and gameplay mocks (`gameplay`). Prompts start with the style words, then the subject from the board; directions vary lighting, palette emphasis and detail but stay inside the art direction. A category already covered by a decided or uploaded image is skipped (the reason is listed). `batches: [{category, directions?, count?}]` overrides a category; `directions: []` skips it. With no GPU node online the batches wait in the queue; say so. `web`: nothing is queued; the result lists each category's `topic`, `tags`, direction names and subject. Ask which tool they use, write one prompt per direction in that tool's style (see sketching.md) from the subject, art direction and pillars, call `weld_vision_prompts` per category with that `topic` and `tags: ["kickoff:<category>"]`, and show the prompts (one code block each, with card ids) and how to paste the images back. `skip`: nothing.
5. **Stage**: the board shows developing once the scaffold merge lands.

Running it again is safe: the art direction is replaced, the scaffold is skipped once the game is developing, and categories whose kickoff sketches are still rendering (or whose kickoff prompts still wait for images) are not made again.

## 4. Refine the GDD and the roadmap

They are a seed, not the design. When the scaffold merge has landed (`weld_status` or the inbox):
1. `git switch main && git pull`, then declare Work "Refine the GDD and roadmap with the team".
2. Go through `docs/gdd.md` with the human: confirm or change each **(proposed)** line (a decision belongs on the canvas: `weld_vision_decide` when they decide), fill the sections the board didn't cover (they still show the template's prompts), and keep open questions open. If kickoff kept your team's GDD, update it from the vision instead (`weld_vision_get`; the art direction for the art section).
3. Use the weld-roadmap skill to refine `.weld/roadmap.toml`: phases, exit criteria, and dates only when the team gives them.
4. Land both with `weld_merge` (`commit: true`).

Don't add commits to the kickoff branch while its merge is queued: the queue merges the commit it pinned and fails if the branch moves.

After kickoff, keep using Vision: new ideas, changed directions and decisions continue for the whole project. When a decision changes the art, update the art direction with the human (run kickoff again with the new `art_direction`; the scaffold and pending sketches are skipped).
