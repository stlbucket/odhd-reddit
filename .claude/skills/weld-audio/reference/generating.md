# Making takes with the person's own tools

Weld never generates audio, holds a provider key or calls a provider. You call the person's tool
with the person's key, save the files, and write down what you sent. The examples use ElevenLabs
because the team used it in the jam; any tool works the same way (a music tool's export, a sound
library, a microphone, a DAW bounce).

## Keys

- The key lives in the person's environment, for example `ELEVENLABS_API_KEY` in their shell or
  their own secrets manager. Read it from there at call time.
- Never print it, log it, write it to a file in the repo, or put it in a manifest, a voice, a slot,
  a commit message or a Weld tool call. The manifest's `account_label` is a name ("pete's
  elevenlabs"), never a key.
- No key in the environment: ask the person to set it. Don't ask them to paste it into the chat.
- Two people's accounts can't see each other's voice-library voices. A voice's `library_voices`
  says what a teammate adds to their own account to reproduce the casting.

## Before you spend credits

Say what you are about to make and roughly what it costs, and wait for a yes on anything larger
than a handful of takes. For dialogue, `weld_audio_script` shows the estimate per character and for
the whole script from each voice's `cost_rate`. Keep the brief's numbers: duration, variations,
loop or one-shot, mono or stereo.

## Sound effects (ElevenLabs text to sound)

```sh
mkdir -p takes
curl -sS -X POST "https://api.elevenlabs.io/v1/sound-generation" \
  -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" \
  -d '{"text": "a heavy wooden saloon door slams shut, short room reverb, no music",
       "duration_seconds": 1.5, "prompt_influence": 0.4}' \
  -o takes/door_slam_01.mp3
```

- Build the prompt from the brief: the description, the material and space, the duration, and the
  principles' mood and "not a soundalike of …" rules. Say "no music, no voice" where it matters.
- Make several takes (the pool's `min_variants` and a few spare) by calling again; vary the wording
  slightly rather than the seed alone.
- For ambience beds and loops ask for a longer duration and cut the loop yourself (the import's
  `loop_crossfade`), rather than trusting a generated loop to be seamless.
- Record per take: `origin = "ai"`, `tool = "elevenlabs"`, the `model` you used, `settings`
  (`duration_seconds`, `prompt_influence`, …), the exact `prompt`, the `account_label`, and the
  `cost` if you know it.

Check the provider's current documentation for model names and parameters; they change.

## Dialogue (text to speech with the line's voice)

The brief gives each line's voice: `tool`, `model`, `voice_id`, `settings` (stability, similarity,
style, …), a `cue_prefix` and the line's `model_tags` (for example `[whispers]`). Use exactly those,
so every line of a character sounds like the same person.

```sh
curl -sS -X POST "https://api.elevenlabs.io/v1/text-to-speech/$VOICE_ID" \
  -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" \
  -d '{"text": "[whispers] Over there. Something moved.",
       "model_id": "eleven_v3",
       "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "style": 0.2}}' \
  -o takes/Guard.Spotted.03_a.mp3
```

- One take per attempt; name files by line key so the manifest is easy to write.
- The text is the line's text plus its tags; don't rewrite the line. If the line itself should
  change, change it in the script (`weld_audio_script` with `lines`) and say so: the person sees
  the old versions as "out of date".
- Deliver it dry: the voice's `post` steps (pitch, EQ) are applied by Weld at import, to every line.
- Record per take: `origin = "ai"`, the tool and model, `settings` (the voice settings you sent),
  the `prompt` (the exact text you sent, tags included), the account label and the cost
  (characters or credits).
- A voice cloned from a real person needs the principles to allow it
  (`voice_rules.real_person_voices_allowed`) and a consent card or document on the voice. If either
  is missing, don't make it: tell the person.

## Music (a music generator, or the person's own export)

```sh
curl -sS -X POST "https://api.elevenlabs.io/v1/music" \
  -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" \
  -d '{"prompt": "dusty western night theme, slow 6/8, nylon guitar and low strings, D minor, 70 bpm, no vocals",
       "music_length_ms": 60000}' \
  -o takes/Music.Town_Night_01.mp3
```

- Put the principles' key, tempo, meter and instruments in the prompt; the key check measures the
  result against the principles' key.
- For a loop or intro-then-loop, the slot's `music` spec has the form and loop points; cut the
  loop with a recipe (`trim`, `loop_crossfade`) and check the seam.
- Music the person made in a DAW or a music UI: ask them for the export and the prompt or notes
  they used. A UI with no prompt history: `prompt_unknown = true` (flagged in review), never a made
  up prompt.

## Recordings and libraries

- A recording: `origin = "recorded"`, `tool` (the recorder or DAW), `prompt` = what was performed
  ("knuckle knocks on a pine table, 12 hits, soft to hard"), `by` is filled in by Weld.
- A library or store file: `origin = "library"` with its licence (`licenses`), the `source_url`
  or `source_id`. A library take without a licence is refused.
- A file you can't trace: say so, don't import it as if you knew.

## After making

You can't listen, so say what you measured (length, loudness, peaks, silence; see
[checks.md](checks.md)) and leave taste to the person. Then import ([import.md](import.md)).
