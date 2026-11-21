# Command sounds: what the shepherd says, and what is missing

As of 2026-11-20. Read from the code and the file lists, not from listening to the game.

## How a command gets its line

- The pad or key sends a command; `commandLabel` in `src/ui/format.ts` turns it into the pad's words (`COME BY`, `STEADY`).
- `COMMAND_LINES` in `src/game/audio/rules.ts` maps those words to a line name; `commandKey` makes the key `Shepherd.Command.<Line>`. A label with no entry there is silent.
- The game plays the files under `public/audio/Shepherd/Command/<Line>/` if they exist. Otherwise it falls back to the prototype's recording, `web/sheep/audio/shepherd/Command.<Line>.mp3` (served at `audio-proto/`), listed in `FILES` in `rules.ts`.
- The prototype recordings are AI-generated speech made with ElevenLabs.

## Commands with no spoken line

| Command | Where it is | Label | State |
|---|---|---|---|
| Stand | shepherd pad, ⇧↓ | `STAND` | mapped to `Shepherd.Command.Stand`, which has a slot in `game-audio.json` but no recording |
| Steady | shepherd pad, ⇧↑ | `STEADY` | not in `COMMAND_LINES`, no slot, no recording |
| Get out | shepherd pad, J | `GET OUT` | not in `COMMAND_LINES`, no slot, no recording |
| Get back | shepherd pad, K | `GET BACK` | not in `COMMAND_LINES`, no slot, no recording |
| Look back | shepherd pad, L | `LOOK BACK` | not in `COMMAND_LINES`, no slot, no recording |
| Heel nip | nip button, N | `HEEL NIP` | silent by design so far |
| Battle stations | assault mode, B | `BATTLE STATIONS` | silent by design so far |

`stay_there` is a verb in the sim with the label `STAY THERE`, and it has no line either, but no pad button or key sends it today.

## Edge cases

- **Lean** (⌥↑, a walk-on from easy): the prototype has `Command.Lean.mp3`, but nothing maps to it since Lean was renamed to Stand on 2026-11-20, so the `LEAN` label plays nothing.
- **Hold**: `public/audio/Shepherd/Command/Hold/00` exists and has a slot, and the prototype has `Command.Hold.mp3`, but no command says it. It is the only shepherd line with files in `public/audio/`.

## Commands that speak

All thirteen use the prototype recordings (none has files in `public/audio/` yet).

| Label | Line | Prototype file |
|---|---|---|
| `COME BY` | ComeBy | `Command.ComeBy.mp3` |
| `COME EASY` | ComeEasy | `Command.ComeEasy.mp3` |
| `AWAY` | Away | `Command.Away.mp3` |
| `AWAY EASY` | AwayEasy | `Command.AwayEasy.mp3` |
| `WALK ON` | WalkOn | `Command.WalkOn.mp3` |
| `EASY` | Easy | `Command.Easy.mp3` |
| `LIE DOWN` | LieDown | `Command.LieDown.mp3` |
| `LEFT DOWN` | LeftDown | `Command.LeftDown.mp3` |
| `RIGHT DOWN` | RightDown | `Command.RightDown.mp3` |
| `THAT'LL DO` | ThatllDo | `Command.ThatllDo.mp3` |
| `SHOVE` | Shove | `Command.Shove.mp3` |
| `BARK` | Bark | `Command.Bark.mp3` (the dog's bark follows a beat later) |
| `HUMP AWAY` | HumpAway | `Command.HumpAway.mp3` |

## To give a command its line

- Record or generate the line, as an Opus `.webm` plus an AAC `.m4a`, under `public/audio/Shepherd/Command/<Line>/`.
- Add its entry to `public/audio/game-audio.json` (the Stand slot is already there), with the source and licence.
- Add the label to `COMMAND_LINES` in `src/game/audio/rules.ts` if it is not there (Steady, Get out, Get back, Look back, Heel nip, Battle stations).
