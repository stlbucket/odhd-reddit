# Sheep: audio principles

What every sound, piece of music and line of dialogue follows. `audio-direction.toml` has the same, for tools.

The shepherd talks: every dog command is spoken aloud from the command pad, and he swears at the dog when it really messes up (the swearing can be switched off in settings).

## Tone

- World sounds (dog, sheep, shepherd, gate, other characters) are mono and pan left/right with their source's position on screen, following it as it moves. Ambience beds, music and stings are not positioned.

## Voices

- Dialogue: characters speak words
- Voice clones: not allowed
- Real people's voices: not allowed
- The shepherd is the only speaker so far; voice is ElevenLabs 'Adam - Deep English Story Voice'.
- Mess-up lines contain profanity and must be switchable off in the game's settings.
- Every shepherd command is spoken in a male Scottish accent and yelled to carry across the field; each line's context holds its own delivery note (bucket, 2026-11-19). This supersedes any casting that is not a male Scottish voice.

## Music

- Key: none (no key check)

## Loudness

| category | LUFS | true peak |
|---|---|---|
| music | -18 | -1 dBTP |
| sting | -18 | -1 dBTP |
| dialogue | -15.5 | -1 dBTP |
| sfx | -18 | -1 dBTP |
| ambience | -24 | -1 dBTP |
| ui | -20 | -1 dBTP |

Channels: world (3D) Mono, 2D Stereo.

## Decisions

- `vdc_01a1f604d22c737e80830bf6efc6efcc`
- `vdc_01a1f608748f7166bd30bf161cd9770f`
