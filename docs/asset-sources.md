# Where every asset comes from, and what it may be used for

Written 2026-11-27. It covers everything the game ships: models, textures, sounds, voice, icons, fonts, third-party code, and the names and looks that nod to other works. The sources of the flock model's ideas are in `docs/boids.md`.

How it was checked: each row was read from the repo's own records (`public/assets/*/.game.json`, `assets.toml`, `web/sheep/audio/sfx/SOURCES.md`, `Audio/**/version.toml`, each package's `package.json`, git history). The Pixabay and ElevenLabs terms were read on their sites on 2026-11-27. Nothing here is legal advice.

## Verdict

No copied art, code or sound was found, and nothing in the game is presented as hand-made when it is not. Plan step M19 (2026-11-28) cleared two of the open items: the dog's bark, which had no recorded source, is out of the build, and the game now shows credits and ships its licence notices. The ElevenLabs question is cleared too: Jason's account is a paid one (Kevin, 2026-11-30). Still open: the game's name leans on a common phrase.

## Open items

| # | Item | Why it matters | What clears it |
|---|---|---|---|
| 1 | `Dog.Bark` (4 files, `public/audio/Dog/Bark/`) has no recorded source | `Audio/Dog/Bark/v1/version.toml` says only "Bark command: first pass", approved 2026-11-20 by Kevin's Weld user; its two takes are not in the repo and `SOURCES.md` does not list it. The bark is not reachable by a player today (no button or key since 2026-11-20), but the files ship | **Cleared 2026-11-28 (Kevin):** the four files are removed from `public/audio/Dog/Bark/` and `game-audio.json` lists none, so the build ships no bark; the sim's bark verb stays and is silent. `Audio/Dog/Bark/v1/` (the source exports, not shipped) is still in the repo |
| 2 | The shepherd's voice: which ElevenLabs plan Jason made it on | ElevenLabs' terms (read 2026-11-27, "Last Updated: 09 October 2026", section 1(c)): a free user "may only use the Services for non-commercial purposes"; a paid user "may use the Services for commercial purposes". A contest entry with prizes is safest treated as commercial | **Cleared 2026-11-30:** Jason's ElevenLabs account is a paid one (Kevin's word; which plan, and that it was paid on 2026-11-19 when the lines were made, is not recorded here). Not known until then (Kevin, 2026-11-28) |
| 3 | No credits or licence notices in the game | Apache-2.0 (Rapier, stdlib, Draco, Basis Universal) asks that its licence text and notices travel with the code; the build strips comments. AGENTS.md asks that AI-made assets be shown as such in credits. Already recorded in `docs/third-party.md` as plan step M19 | **Cleared 2026-11-28 (M19):** the library popup's `credits` tab (`src/ui/credits.ts`) names the libraries, Pixabay's contributors, ElevenLabs for the voice and that an AI model made the art; the build writes `THIRD-PARTY-NOTICES.txt` beside the bundle |
| 4 | The handler's look and the game's name | See "Names and likenesses" below. `reddit/docs/plan.md` section 10 already rates it "Low while it stays a nod" | Keep to that row's rule: no film name, quotes, music or likeness anywhere |
| 5 | The repo holds the Pixabay files unmodified in part | Pixabay forbids distributing its content "on a Standalone basis" and "bulk, large-scale or systematic copying". The repo is private today and the files in it are all cut, mixed and levelled, so this is fine as it stands | Before the repo is ever made public, take the sound files out of it or ask Pixabay |

## Models and textures (`public/assets/`)

Every model is built by code: none is downloaded, scanned, bought or traced from another work. Three routes, each named in the folder's `.game.json` sidecar.

**Route A: the web prototype's three.js builders.** `web/sheep/3d-assault.html` builds each model from three.js primitives in code that an AI model (Claude) wrote for this project. `tools/export-assets.cjs` ran those builders in headless Chrome and saved the results. The sidecars say `aiGenerated: true`, "AI-generated; not hand-made", licence `ISC` (the Weld library's label for the project's own work).

| Asset | Files | What it is |
|---|---|---|
| Sheep | `Sheep.glb` | The ewe |
| Dog | `Dog.glb` | The collie (a corgi and a pug are the same model, recoloured and reshaped in code) |
| Bull | `Bull.glb` | The bull |
| Wolf | `Wolf.glb` | The assault's wolf in a tin hat (Assault is offered to no player: not in the credits) |
| FencePanel, PenGate, Hurdle | one `.glb` each | Fences, the pen gate, a hurdle |
| Tree, Rock | one `.glb` each | Scenery |
| Mortar, MortarShell, LaserGun, Star | one `.glb` each | The assault's weapons, and the star over a stunned animal (not in the credits, as the wolf) |
| GrassGround, StrawGround | one `.png` each | Ground textures, drawn by code on a canvas |

**Route B: Blender generators (`Art/Generators/<family>/generator.py`): not shipped since 2026-11-28.** Procedural Python run in Blender, written by an AI model (Kevin, 2026-11-28; which model is not recorded); no image or mesh model was used in the run. Nine assets were made this way and sat in `public/assets/` without the game ever loading them: Neighbour, Ram, Lamb, DryStoneWall, HayBale, WaterTrough, Stile, JudgesHut, Rosette (592 KB). Their folders were removed with M19 (Kevin); the generators and briefs stay under `Art/` and in `assets.toml`. The game's rams and lambs are drawn from `Sheep.glb`. If one comes back, its sidecar must say `aiGenerated: true`, "Built in Blender by procedural code that an AI model wrote; not hand-made".

**Route C: standalone Blender scripts** (`Art/Generators/gate_friends/build.py`, 2026-11-21, and `Art/Generators/astronaut_shepherd/build.py`, 2026-11-27, which uses the first one's `Figure`; Blender 5.1) that an AI model (Claude, Anthropic) wrote. Sidecars say `aiGenerated: true` and name the model.

| Asset | Files |
|---|---|
| Mary, Bo, Red, Mod | one `.glb` each, plain material colours, no textures. Kept and shown nowhere since 2026-11-27: the game does not load them |
| Shepherd | `Shepherd.glb`, plain material colours, no textures: the handler, a shepherd in a spacesuit. He took the place of the Dude (route B's `handler` family, whose source stays in `Art/Handler/` and is no longer shipped) |

**Licensing of the three routes.** The code is the project's own. The tools that ran it put no claim on what they make: Blender's GPL covers Blender, not files made with it; three.js is MIT. Art made by an AI model may not be protectable by copyright in some countries (the United States among them), which limits what the project can stop others doing with these models but does not limit the project's own use.

**Not in use.** Gaussian splats: the loader exists (`src/assets/splats.ts`), no splat file is in the repo. No HDR environment maps, no `.ktx2` textures, no image files other than those above and the icons.

## Sounds

Two places hold the same recordings: `public/audio/` (Opus and AAC, the ones the game plays by slot key) and `web/sheep/audio/` (the prototype's MP3s, served at `audio-proto/` for any key `public/audio/` has no file for; the build writes a `CREDITS` note beside them, `vite.config.ts` `PROTO_CREDITS`).

The files in `public/audio/` are encoded for a small download (2026-11-30): mono Opus at 40 kbit/s (`ffmpeg -c:a libopus -b:a 40k -vbr on`) and mono AAC at 64 kbit/s (`-c:a aac -b:a 64k`), each from its WAV under `Audio/<Slot>/v<n>/`. The prototype's MP3s those WAVs came from are 80 kbit/s, so nothing is gained above that. `Pasture/Bed` is the exception: it has no WAV of its own length (24 s), so it is left as it was, stereo Opus at 70 kbit/s and AAC at 160.

### Sound effects: Pixabay

Downloaded from Pixabay by Jason on 2026-11-19 (the pasture bed by Kevin on 2026-11-20). None is AI-made. Each was cut, mixed down, resampled and levelled. The full table with the edits is `web/sheep/audio/sfx/SOURCES.md`.

| Slot | Pixabay file | By |
|---|---|---|
| `Sheep.BleatCalm` 1 | universfield-sheep-bleat-122256 | Universfield |
| `Sheep.BleatCalm` 2 | teoglas-sheep-bleating-223324 | Teoglas |
| `Sheep.BleatCalm` 3 | stu9-small-sheep-352868 | stu9 |
| `Sheep.BleatAlarm` | ribhavagrawal-sheep-baaing-type-01-293306 | ribhavagrawal |
| `Sheep.BleatFar` 1 to 11 | freesound_community-sheep-23761 | Pixabay community (from Freesound) |
| `Sheep.Move` | freesound_community-sheep-chewing-gras-56417 | Pixabay community (from Freesound) |
| `Dog.Pant` | freesound_community-dog-panting-6876 | Pixabay community (from Freesound) |
| `Dog.Whine` 1 to 3 | freesound_community-whining-dog-6110 | Pixabay community (from Freesound) |
| `Pasture.Bed` | freesound_community-country-day-backyard-birds-with-blackbird-distant-cars-pass-and-plane-middle-and-bird-fight-near-end-18989 | Pixabay community (from Freesound) |

**The licence (Pixabay Content License, terms last updated 20 October 2026, read 2026-11-27).**

- Allowed: to "download, use, copy, modify or adapt the Content for commercial or non-commercial purposes"; sound effects are named as covered; "You do not need to credit Pixabay or the contributor".
- Not allowed: to "sell or distribute the Content ... on a Standalone basis", meaning with no creative effort applied; use as a trademark or business name; misleading or unlawful use.
- How the game stands: the sounds are edited and play inside a game, which is the allowed use. Credit is not required; the credits of M19 should give it anyway.
- Not checked: the nine Pixabay pages themselves were not opened (the names and numbers above are as Jason and Kevin recorded them), so it has not been confirmed that each file is still offered there under these terms.

### `Dog.Bark`: removed

Four short barks with no recorded source. Out of the build since 2026-11-28 (open item 1): the key has no file and is silent.

### The shepherd's voice: ElevenLabs

All of the shepherd's commands (`Shepherd.Command.*`: Away, Away easy, Bark, Come by, Come easy, Easy, Hold, Hump away, Stand, Left down, Lie down, Right down, Shove, That'll do, Walk on) are AI-generated speech made by Jason with ElevenLabs on 2026-11-19: model v4, library voice "Graeme - Professional Scottish Male", stability 0.5, similarity 0.75. Each was trimmed, made mono 48 kHz and levelled. It is not a recording of a person and must not be presented as one; `PROTO_CREDITS` already says so.

Two more were added on 2026-12-02, Stay there and Steady, from files Kevin gave: the same ElevenLabs voice and settings by their file names (`…Graeme_-_Professional_Scottish_Male_pvc_s50_sim75_v4.mp3`, made that day). The takes are `Audio/Takes/2026-12/`, the trimmed and levelled masters `Audio/Shepherd/Command/{StayThere,Steady}/v1/00.wav`, and the game plays the Opus and AAC made from those, `public/audio/Shepherd/Command/`. Whose ElevenLabs account made them is not recorded here.

- ElevenLabs' terms leave the output with the user ("you retain all rights in and to your Output") and allow commercial use to paid users only. Jason's account is paid (Kevin, 2026-11-30): item 2, cleared.
- The words are the traditional sheepdog commands, which belong to nobody.
- The prototype's swearing (`shepherd/MessUp.*`) is in the repo but never served or copied into a build.

### Music

There is none.

## Icons, fonts and page graphics

| Item | Source |
|---|---|
| App icon (`Art/icon/sheep-icon.svg`, `public/icons/icon-*.png`) | Drawn as SVG code for this project (commit `852842b`, 2026-11-20); the PNGs are renders of it |
| Browser-tab icon | The sheep emoji as text in an inline SVG: it is drawn by the viewer's own system font, no emoji image is shipped |
| Button icons (`index.html`) | Inline SVG paths written for this project; not taken from an icon set |
| Loading screen (`src/ui/boot.ts`, `boot.css`) | Markup and CSS written for this project |
| Fonts | None shipped and none loaded from a font service: the page uses the device's own fonts |

## Third-party code

`docs/third-party.md` is the record; this is the summary. All are permissive licences that allow use in a closed, commercial product.

| Package | Version | Licence | Ships in |
|---|---|---|---|
| three | 0.187.0 | MIT | the game, the Reddit app |
| @dimforge/rapier3d-compat | 0.21.0 | Apache-2.0 | the game |
| @sparkjsdev/spark | 2.4.0 | MIT | the game (loaded only if a splat is) |
| @stdlib/math-base-special-* (6, and their dependencies) | see `third-party.md` | Apache-2.0, with Sun Microsystems' notice for the maths ported from FreeBSD `msun` | the game, the Reddit server |
| Draco decoder (`public/decoders/draco/`, copied from three's `examples/jsm/libs`) | as in three 0.187.0 | Apache-2.0 (Google) | the game |
| Basis Universal transcoder (`public/decoders/basis/`) | as in three 0.187.0 | Apache-2.0 (Binomial LLC) | the game |
| meshoptimizer decoder (`three/addons/libs/meshopt_decoder.module.js`) | as in three 0.187.0 | MIT | the game |
| hono, @hono/node-server | 4.13.17, 2.1.6 | MIT | the Reddit server |
| devvit, @devvit/web, @devvit/start | 0.15.4 | BSD-3-Clause | the Reddit app |

`docs/third-party.md` has the decoders and the Reddit app's packages since M19. The random number generator (`src/core/rng.ts`) is mulberry32, a public-domain algorithm by Tommy Ettinger, written out in the project's own code.

What the licences ask is met since M19: open item 3.

## Names and likenesses

Ideas, game mechanics, the format of a sheepdog trial and the traditional commands are free to use. These are the places the game points at something that is somebody's:

| What | Points at | Standing |
|---|---|---|
| The name "A Flock to Talk About" (since 2026-11-27; before that "One Dude and His Dog", a play on the BBC programme "One Man and His Dog") | The saying "something to talk about", also the title of a 1991 song and a 1995 film | A play on a common phrase. Titles are not protected by copyright. Use no name, logo, music or footage of either work |
| The handler (until 2026-11-27 "the Dude": robe-like coat, sunglasses, beard) | The lead character of the film "The Big Lebowski" | Gone from the game: the handler is a shepherd in a spacesuit, a generic suit with no agency's badge, flag or lettering. The last of the nod in text went the same day: the dog's card no longer opens "A nice varmint", and the hidden gate friend Mod's two lines about a rug are about a jumper |
| "That'll do" | A shepherd's ordinary command (also a line in the film "Babe") | The command is traditional; fine |
| Mary, Bo | The nursery rhymes "Mary Had a Little Lamb" and "Little Bo-Peep" | Public domain |
| Red, Mod | A red-jacketed friend; a Reddit moderator figure | Original figures. They use no Reddit mark: no Snoo, no Reddit logo (`reddit/docs/contest.md` asks for the same) |
| "Trial Champion" and the other ranks | Sheepdog trials | Ordinary words |
| References in `docs/gdd.md` (Sheep (2000), Flock! (2009), Pikmin) | Other games | Inspirations for ideas only: no asset, name, level or character of theirs is used |

## The contest's rule

`reddit/docs/contest.md` records it as "Original work; own or license every asset". Against that: the code and models are the project's own, the sound effects are licensed (Pixabay), the voice is licensed if open item 2 clears, and the bark is out of the build.
