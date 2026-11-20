# Importing takes: the manifest, cuts and recipes

`weld_audio_import` takes the manifest as `manifest` (an object) or `path` (a TOML or JSON file);
`weld audio import <manifest|dir>` <!-- shell --> is the same in a terminal (a folder holds `audio-import.toml`,
`audio-import.json`, `manifest.toml` or `manifest.json`). Contract: `docs/contracts/audio.md` §7.

## The manifest

```toml
label = "first pass"                 # shown on every version this batch submits
[defaults]                           # provenance every take starts from; a take's own fields win
origin = "ai"                        # recorded | ai | made | library (required here or per take)
tool = "elevenlabs"
model = "eleven_text_to_sound_v2"
account_label = "pete's elevenlabs"  # a name, never a key

[[takes]]
path = "takes/door_slam_01.mp3"      # relative to the manifest's folder, or absolute
targets = ["Door.Slam"]              # slot or line keys (or ids); exactly one when there are no cuts
provenance = { prompt = "a heavy wooden saloon door slams shut", settings = { duration_seconds = 1.5 }, cost = { amount = 40, unit = "credits" } }

[[takes]]                            # one long recording cut into a pool
path = "takes/steps_wood_long.wav"
targets = ["Steps.Wood"]
provenance = { origin = "recorded", tool = "zoom h5", prompt = "boots on old pine boards, 16 steps, soft to hard" }
[[takes.cuts]]
target = "Steps.Wood"
sub_pool = "Soft"
role = "variant"                     # variant | intro | loop | sting
recipe = { ops = [{ op = "trim", start_ms = 120, end_ms = 520 }, { op = "fade", in_ms = 2, out_ms = 40, shape = "exponential" }] }
[[takes.cuts]]
target = "Steps.Wood"
sub_pool = "Hard"
recipe = { ops = [{ op = "trim", start_ms = 6110, end_ms = 6480 }, { op = "fade", in_ms = 2, out_ms = 40, shape = "exponential" }] }
```

- **Provenance** per take: `origin`, `tool`, `model`, `settings` (merged with the defaults'),
  `prompt` (required) or `prompt_unknown = true` (only when it truly isn't known; flagged
  everywhere), `account_label`, `cost` (`amount`, `unit`: `credits`, `characters`, `usd`,
  `seconds`), `source_url` / `source_id`, `licenses`. Weld fills in who, which node and harness,
  and when; a line's voice comes from the casting. `ai_generated` follows from `origin`.
- **Entries** count from `00` per slot or line in manifest order (takes, then their cuts). A take
  without cuts is one entry of its one target, unchanged.
- **Refused as a whole, before anything is written**: a take with no prompt (`WELD-E5428`, every
  such take named), a missing file (`WELD-E5421`), a target the game doesn't have (`WELD-E5427`),
  a bad manifest or recipe (`WELD-E5429`, `WELD-E5422`), and for you a target with an approved
  version (`WELD-E5403`) or a retired one (`WELD-E5407`).
- `dry_run: true` stops after those checks and lists the entries per slot or line. Always dry run
  first.
- After the checks, a slot another lane claimed is listed and skipped; the rest are submitted.

## Recipe ops

Applied in order, then the voice's post steps for a line. Masters are 48 kHz WAV.

| op | fields | notes |
|---|---|---|
| `trim` | `start_ms`, `end_ms` | at most one, and first |
| `fade` | `in_ms`, `out_ms`, `shape` (`linear`, `exponential`, `logarithmic`, `s_curve`) | a fade-out's last frame is silent |
| `loop_crossfade` | `ms` (1–10000) | fades the tail over the head and drops it: the file loops seamlessly; shorter than half the cut |
| `normalize` | `true_peak_db` (−12–0) | headroom only, off by default: lowers a hot cut's peak; never used for loudness |
| `retune` | `cents` (±100) | keeps the length; use the key check's suggestion |
| `pitch` | `semitones` (±24) | keeps the length |
| `eq` | `bands[]` (`kind`, `freq_hz`, `gain_db`, `q?`) | `peak`, `lowshelf`, `highshelf`, `lowpass`, `highpass` |
| `resample` | `rate` | 22050, 32000, 44100, 48000, 96000 |
| `channels` | `to` (`mono`, `stereo`) | world (3D) sounds are mono, 2D stereo, unless the principles say otherwise |
| `gain` | `db` (−60–24) | rarely needed: the game's level comes from the gain table |

**Don't normalize for loudness.** The import measures each entry and the game applies a gain
table to reach the category's loudness target, so a level change in the recipe is counted twice.

## Finding cut points in a long recording

Use ffmpeg on the person's machine to find the quiet gaps, then turn the sounds between them into
cuts:

```sh
ffmpeg -hide_banner -i takes/steps_wood_long.wav -af silencedetect=noise=-45dB:d=0.12 -f null - 2>&1 \
  | grep -E "silence_(start|end)"
```

Each `silence_end` starts a sound and the next `silence_start` ends it. Leave about 10 ms before
the onset and a short tail, add a 2 ms fade in and a 30–60 ms fade out, and drop hits that are much
quieter or louder than their neighbours unless the slot has sub-pools for them (`Soft`, `Hard`).
Say in the version's label or your pick note how you chose them.

## Re-cutting

A re-cut is a new manifest naming the **same take file** with new recipes: the file is stored
once (takes are content-addressed) and a new version is submitted. Takes are kept forever under
`Audio/Takes/`, outside the game build; a clone doesn't download them until a node re-cuts.

## After the import

- The answer lists each slot's or line's new version and its checks; a long import returns a job
  id (`weld_job_status`).
- `WELD-E5426`: the versions and previews are on the hub but the files weren't committed (no
  checkout with a hub remote, or a push failed). Tell the person.
- Then check ([checks.md](checks.md)), pick, and hand over.
