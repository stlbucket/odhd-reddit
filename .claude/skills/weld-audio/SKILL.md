---
name: weld-audio
description: Make, import and check the game's music, dialogue and sound effects through Weld Audio - slots keyed Group.Name, dialogue lines and voices, takes with provenance, versions a person reviews. Use when the user asks to "add sounds", "find the missing sounds", "make a footstep pool", "voice these lines", "write the music brief", "import these takes", "cut this recording into variations", "check the loudness/key", to answer a change request on a sound, or when a coverage scan or a hook in code names a slot key.
when_to_use: Read the principles and the slot first (weld_audio_principles, weld_audio_slots), claim it (weld_audio_claim), get the brief (weld_audio_brief), make takes with the person's own tool and key, import them with their prompt (weld_audio_import), pick and optionally mark a stand-in (weld_audio_pick), then tell the person it waits for their ears. Approve, Request changes, Reject, Reopen, Retire and Import now are a person's, never yours.
---
<!-- weld:generated: Weld's `weld-audio` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Weld audio

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-audio"`, `name`: the file name without `.md`).

Weld holds the game's audio context (the principles), the **slots** (one sound the game needs
each), the **script** and **voices**, and every file with its provenance. **Weld never holds a
provider key and never calls a provider**: you make audio with the person's own tools and keys,
and Weld imports the files. People decide what goes in the game; you make good candidates,
measure them, and hand the decision over.

## The model (short)

- **Slot** (`aud_…`, keyed `Group.Name`, for example `Door.Slam`): one sound the game needs. Its
  category picks the area and the mix bus: `music`, `sting` (Music); `dialogue` (Dialogue);
  `sfx`, `ambience`, `ui` (Sound effects). A slot is a **pool** of variations with selection rules
  (no repeat, pitch and volume spread, cooldown, sub-pools such as `Soft` / `Hard`).
- **Line** (`aln_…`, `Guard.Spotted.03`): one line of the script. A dialogue slot is an event's
  bark pool; each line is reviewed on its own. A **voice** (`vox_…`) is a character's casting:
  tool, model, voice id, settings and post steps applied to every line.
- **Take** (`tk_…`): one raw file with its provenance (origin, tool, model, the **prompt**,
  settings, account label, cost, licences). Kept forever under `Audio/Takes/`, never shipped.
- **Version** (`av_…`): one review round of a slot or line. Its **entries** are derived files,
  each rendered from a take by a **recipe** (trim, fade, loop crossfade, retune, …), so it can be
  re-cut without generating again.
- **Lifecycle**: a version goes `needs_review` → `approved` | `changes_requested` | `rejected`.
  Approve makes the slot final and queues the in-game import. A **stand-in** plays a pending
  version in the game as a placeholder: not a decision, the slot stays open.
- **The game calls keys**: `Play("Door.Slam")`, `Say("Guard.Spotted.03")`. An empty or missing key
  is silent (logged once), never an error, so hooks can go in before the sound exists.

## What you may do, and what you may not

| You may (agent) | Only a person may |
|---|---|
| read principles, slots, script, voices, the review queue, licences | **Approve**, **Request changes**, **Reject** a version |
| claim a slot or line, release your own claim | **Reopen** an approved slot or line (the owner lock's override) |
| add or change slots, lines and voices (`weld_audio_slot_upsert`, `weld_audio_script`, `weld_audio_voices`) | **Retire** a slot or line, withdraw a change request |
| write the brief, make takes with the person's own tools | take over someone else's claim |
| import takes with provenance (`weld_audio_import`) | mark a slot **empty on purpose** |
| pick entries you recommend (`weld_audio_pick`) | **Import now** (`weld audio import --now`) <!-- human --> |
| mark a pending version as the **stand-in** on a slot or line with no approved version (no claim needed) | dismiss a finding |
| hold a slot or line on a named design question, with your reason; release it | confirm licence warnings or "approve without listening" |
| run the coverage scan, re-run checks (`weld audio check` <!-- shell -->), export the script | apply a migration (`weld audio migrate` without `--dry-run`) <!-- human --> |
| compile the principles from Vision decisions; promote a rule to Vision | take a Vision decision |

You have no tool for the right-hand column, the decision commands refuse inside your environment,
and the hub refuses any request from an agent session (`WELD-E5404`). **Never decide on someone's
behalf**, even when asked to "just do everything": say what to listen to and where, and leave it.
An approved slot is **locked**: an import or upsert on it is refused (`WELD-E5403`) until a person
reopens it. New content goes on a new key.

`weld audio audition` (play a version in the running game) and `weld audio migrate` are <!-- human -->
**terminal commands for people**: the web and the app show the command instead of a button. Give
the person the exact command; don't run an audition yourself unless they ask (it changes what
their running game plays until `--stop`).

## 1. Look first

- `weld_audio_principles`: genre, mood, instruments, tone rules, "not a soundalike of …",
  dialogue and voice-clone rules, key and tempo, loudness targets, channels, sourcing rules, and
  what is still undecided. **Read them before making or judging any sound.** No principles yet:
  `sources: true` lists the Vision Audio cards and decisions; compile them with `set`, citing the
  cards and decisions. Never invent a rule nobody decided.
- `weld_audio_slots` (`summary: true` for the overview; `key` for one slot): status, claim, hold,
  what is in the game, versions, a bark pool's lines.
- `weld_audio_scan` (or `weld audio scan` <!-- shell -->): the **missing sounds**. Per slot and hook: does the
  game call the key, is there a slot, is it filled, was it audible in the latest run; hooks with no
  slot come with a proposed category; game audio no slot owns is listed as untracked. Tell the
  person what it found before adding the proposed slots with `weld_audio_slot_upsert`.

If `voice_rules.dialogue` is `undecided` and you are about to make dialogue, ask the person (or
hold the slot on that question, below). Don't guess whether characters talk.

## 2. Claim, then brief

1. `weld_audio_claim` the slot or line (with your Work item). A claimed one is refused with who
   holds it: pick another, or ask the person. Your claim is your session's.
2. `weld_audio_brief` for the slots or lines: description, where, variations and sub-pools,
   channels (mono for world sounds, stereo for 2D), 48 kHz, the loudness target, parameters with
   their notes ("must sound right pitched to 1.4×"), loop points and tempo, and for dialogue the
   voices and lines. It is the prompt's source of truth.
3. A slot that can't go on until a design question is answered: hold it
   (`weld_audio_claim` with `hold: {question, card?, decision?, reason}`). It leaves the review
   queue and shows in Needs you as the question.

## 3. Make takes with the person's own tools

Weld doesn't generate audio. Use what the person has: ElevenLabs sound effects, text to speech or
music with **their** key from their environment, a music tool's export, a library, a microphone.
The key stays in their environment (an env var such as `ELEVENLABS_API_KEY`): never print it, never
put it in a manifest, a voice, a slot or a commit. Worked calls and what to record for each:
[reference/generating.md](reference/generating.md).

Keep, for every take: the exact prompt you sent (the import refuses a take without one), the tool
and model, the settings, the account label (a name like "pete's elevenlabs", never the key), and
the cost if the tool reported it. Ask before spending the person's credits on a large batch; give
the estimate first (`weld_audio_script` shows the dialogue cost per character from the voices'
rates).

Make more than the pool needs and keep the takes you would defend; the person picks from the
pool, not from the raw pile.

## 4. Import with provenance

Write a manifest and import it: `weld_audio_import` with `manifest` (or `path`). One manifest
holds many takes for many slots and lines; one long recording can be **cut** into a pool across
slots, each cut with its own recipe. Run it with `dry_run: true` first: it lists the entries per
slot and refuses a bad manifest as a whole before anything is written. Grammar, cuts, recipe ops
and how to find cut points: [reference/import.md](reference/import.md).

The import renders 48 kHz masters and previews, runs the checks, submits one version per slot or
line (`needs_review`) and commits the files through one Work and the merge queue. A long import
answers with a job id (`weld_job_status`).

## 5. Check key, loudness and the principles

Checks run on the importing node and **warn, never block**. Read them on the version
(`weld_audio_slots` with `key`): loudness against the category target (and the gain table that
sets levels in the game), key and tuning (with the `retune` in cents to fix it), format (rate,
channels, clipping, silence at the edges), loop seams, the dialogue script match, size budgets.
What each check means and how to fix a warning by re-cutting:
[reference/checks.md](reference/checks.md).

The hub checks the **structured** principles itself. **Free-text** principles (tone rules, "not
a soundalike of …", voice notes, sourcing rules) need judgment: check your prompts and results
against them yourself, and tell the person plainly where something contradicts a principle. A
contradiction is a finding, never a block; the person dismisses it or acts on it. If the slot
can't go on until it is settled, hold it on that question.

## 6. Pick, stand in, hand over

- `weld_audio_pick` with `entries` and a `note` saying what you listened for or measured. Review
  shows "agent pick, not auditioned" until a person decides.
- `stand_in: true` also plays that version in the game as a placeholder, on any slot or line with
  no approved version. Use it when the game needs something audible now; the build's report and
  `weld audio status` list stand-ins until a person approves something. <!-- human -->
- Then tell the person, in a few lines: the slots and versions, what to listen for, check warnings
  you didn't fix and why, the licences of anything not AI-made or recorded by them, and where to
  decide: the web (Audio > Review), the Weld app on iPhone or iPad, or `weld audio review` / <!-- human -->
  `weld audio approve` in their terminal. To hear it in the running game: <!-- human -->
  `weld audio audition <key>` in their terminal. <!-- human -->

## 7. Change requests

A Request changes carries a note; the next version answers it. Re-cut when the note is about
editing (shorter tail, retune, a cleaner loop): import the same take file again with a new recipe
(the same file is stored once). Generate again when it is about the sound itself, folding the note
into the prompt. An approved slot that needs new audio waits for a person to reopen it.

## Dialogue

Lines live on the hub; the script is the source of truth for subtitles and the game's string
table. Upsert lines with `weld_audio_script` (`lines`: a new line needs `slot`, `speaker`, `text`),
cast characters with `weld_audio_voices` (no keys in a voice), then make one take per line with the
line's voice and settings from the brief. Every take is transcribed on the importing node and
compared with its line: skipped, added or changed words are a warning. Changing a line's text makes
its recorded versions "out of date"; what plays doesn't change until a person decides. Details in
[reference/generating.md](reference/generating.md) and [reference/checks.md](reference/checks.md).

## When things fail

Errors are `WELD-E54xx` with a fix. Common ones: `WELD-E5428` (a take without a prompt: add it, or
`prompt_unknown: true` only when it truly isn't known), `WELD-E5427` (a target the game doesn't
have: add the slot or line first), `WELD-E5402` / `WELD-E5409` (another lane holds it),
`WELD-E5403` (approved and locked), `WELD-E5420` (no ffmpeg on this machine), `WELD-E5439` (no
transcriber: `weld setup --with audio` <!-- human -->, a person's command). Report Weld problems as friction (the
`weld-coordination` skill).
