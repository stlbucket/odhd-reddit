# Checks: loudness, key, format, seams, script, budgets, principles

The checks run on the node that imports, are recorded on the version, and **warn, never block**.
Approve shows the open warnings to the person. `weld audio check <key> [--version n]` <!-- shell --> re-runs them
on this checkout's copy of the masters and prints them next to the recorded ones (the recorded
results don't change; a fix is a re-cut, which is a new version). Thresholds:
`docs/contracts/audio.md` §8.

| check | warns when | what to do |
|---|---|---|
| `loudness` | integrated loudness more than 2 LU from the category target, true peak over the ceiling (−1 dBTP), or the ceiling holds back more than 1 dB of the gain the target needs | usually nothing: the gain table sets the level in the game. A peaky file that can't reach its target: re-cut with less transient (a softer cut) or a `normalize` headroom op |
| `key` | a music file's key is a different set of notes from the principles' key (a relative key matches); a pitched one-shot's note is outside the scale; tuning off by more than 10 cents | re-cut with the suggested `retune` (cents) or `pitch` (semitones) |
| `format` | not 48 kHz, wrong channels for its space (mono for world, stereo for 2D), clipping, DC offset, more than 50 ms of silence at the start or 500 ms at the end, a silent file | re-cut: `trim`, `channels`, a softer source for clipping |
| `loop_seam` | a click or a level jump where a loop wraps | `loop_crossfade`, or move the loop points |
| `script_match` | dialogue only: the transcript skips, adds or changes words (more than 10 % of the line, or two in a row) | make the line again, or change the line's text if the take is better (tell the person) |
| `budget` | this version takes a platform's audio over `[audio.budgets]` in `.weld/project.toml` | fewer or shorter variations, or ask the person about the budget |
| `principles` | a structured rule (dialogue allowed, voice clones, channels, an unknown prompt or origin against the sourcing rules) | tell the person; it is a finding, not a block |

A check that couldn't run is `skipped` with a reason: no ffmpeg (`WELD-E5420`; loudness and the
render need it), no transcriber (`WELD-E5439`; a person runs `weld setup --with audio` <!-- human -->), no key in
the principles (the key check records measurements only), no budgets set.

## Measuring before you import

You can't listen, so measure. With ffmpeg on the machine:

```sh
# integrated loudness (LUFS), loudness range and true peak
ffmpeg -hide_banner -nostats -i take.wav -af ebur128=peak=true -f null - 2>&1 | tail -n 12
# length, rate, channels
ffprobe -v error -show_entries stream=sample_rate,channels:format=duration -of default=nw=1 take.wav
```

Targets by category unless the principles say otherwise: dialogue −15.5, music and stings −18,
sound effects −18, ambience −24, UI −20 LUFS; ceiling −1 dBTP. A file under 400 ms has no
integrated loudness; that's fine for a click or a footstep.

## Checking against the principles yourself

The hub checks the structured rules. The free-text ones are yours and the node's background
helper's:

- **Tone rules** ("comedic, never gory"): does the prompt or line ask for something they rule out?
- **Not a soundalike** ("not a soundalike of …"): never name an artist, a film or a game's sound in
  a prompt, and say if a result sounds close to a reference.
- **Voice notes and rules**: dialogue while `voice_rules.dialogue` is `sfx_only` or `none`; a clone
  when clones aren't allowed; a real person's voice without consent.
- **Sourcing rules** ("made during the jam, or licensed and listed"): a library file without a
  licence, a take with an unknown prompt or origin.

When something contradicts a principle, say so plainly to the person, with the rule and the slot
or line. It never blocks; they dismiss it or act on it. When the slot can't go on until it's
settled, hold it on the question (`weld_audio_claim` with `hold`, and your `reason`). A rule that
emerged in practice and isn't written down ("no reverb on UI sounds") can be proposed to the team
with `weld_audio_principles` `promote`; a person takes the decision on Vision.
