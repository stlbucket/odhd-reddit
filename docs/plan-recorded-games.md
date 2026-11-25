# Plan: capture and replay recorded games

Written 2026-11-25. Not started. A plan for recording a game somebody played, keeping it in the repository, and playing it back in the game, picture and sound, exactly as it went.

## What it is for

- **Now:** a way for Kevin to play a game on any device, hand it to Claude Code, and have it join a list of recorded games that can be watched again in the game.
- **Later, on the same parts:** a better demo than the demo handler (a person playing well), the guided first run (M12 of `reddit/docs/plan.md`), and "watch the best run" (S2).

## Why it can work

The game already records every run. `session.runLog()` gives a `RunLog` (`src/game/runlog.ts`): the game, the seed, the field (upright or not), `SIM_VERSION`, and every input with the tick it landed on. `replayRun` plays one back in Node and reaches the same end, bit for bit. Since 2026-11-25 the sim's maths comes from stdlib, so the same log reaches the same end on an iPhone, in Chrome and on Reddit's server (Spike B, `docs/decisions.md`). A recorded game is therefore a few kilobytes of JSON, not a video.

What does not exist yet: a way to get a log out of the game by hand, a place to keep logs, and playback through the picture at normal speed (`replayRun` runs headless, as fast as it can, and only reads the score).

## The first goal, as Kevin put it

1. Go to diagnostics and turn on replay mode.
2. Play the game, any game.
3. Press "capture last game", a button that is now there beside the end-demo button. It copies the recording.
4. Paste the result into Claude Code.
5. The game is added to a list of recorded demo games.
6. In replay mode there is also a dropdown to pick a recorded game and watch it.

Recorded games are shipped with the game from the next build on.

## The parts

### 1. Replay mode

- A switch in the diagnostics popup (`src/ui/diag.ts`, opened by the start menu's "diagnostics" button): "replay mode", off by default, kept in `localStorage` with the other settings (`src/ui/settings.ts`).
- Off: nothing of this plan is visible, and none of the recordings are loaded.
- On: the capture button and the recorded-games dropdown appear.
- It is a setting of the page, not of the host: the website and Reddit both get it. The game never asks where it is.

### 2. Capture

- The session keeps the log of the last finished run, so it can still be captured after the end card is put away and until the next run ends.
- A button "capture last game" beside the demo's `exit demo` / `demo ■` button (`src/ui/demo.ts`), shown only in replay mode, disabled until a run has ended.
- Pressing it copies one block of JSON to the clipboard, and logs it with a `[replay]` prefix:

```json
{
  "kind": "odhd-recording",
  "log": { "simVersion": 2, "mode": "pasture", "seed": 230709, "upright": true, "…": "the RunLog as it is" },
  "fingerprint": "53c88ae6",
  "note": ""
}
```

- `fingerprint` is of the live game's end (`fingerprintOf`), the same one Spike B used. It is how a recording proves itself later.
- A run that will not replay is said so on the button, not copied: one begun with restart or "new course" on the same sim (`fresh: false`), or played on changed settings (`tuned`).
- Nothing about the player or the device goes into it.

### 3. Adding a recording to the repository

- Recordings live in `src/game/recordings/`, one JSON file each, with an index that gives each a title and the order of the list.
- A script, `pnpm recording:add`, takes the pasted block (a file or standard input) and a title. It:
  - checks the block is a recording of the current `SIM_VERSION`;
  - replays it with `replayRun` and refuses it unless the score and the fingerprint come out as recorded;
  - writes the file and adds it to the index.
- "Paste into Claude Code" means Claude runs that script with the pasted text, picks a title if none was given, runs the tests and reports. The script is what does the checking, so the step does not depend on Claude doing it right, and Kevin can run it by hand.

### 4. The guard

- A test replays every recording in the folder and fails when one does not reach its fingerprint, naming it. This is what makes shipping them safe: a change to the sim cannot quietly turn a recorded game into nonsense.
- When `SIM_VERSION` is bumped on purpose, the recordings of the old version cannot be saved: nobody can play the same game again by hand. The rule: the bump deletes them, in the same commit, and the commit says how many were lost. The demo-handler runs among them can be recorded again by script; a person's cannot.

### 5. Playback

- `Session` gets one way to apply a recorded input (`applyInput`), used by both `replayRun` and the new player, so there is one copy of what each input does.
- A recorded-game player (`src/game/playback.ts`, no DOM): given a session and a recording it starts the game fresh on the recording's game, seed and field, then hands over each input on its tick as the live fixed-step loop reaches it. The picture, sound and score are the game's own; nothing is drawn specially.
- It behaves as the demo handler does:
  - the pad shows the command being given;
  - a press from the player stops the playback and gives them the dog, from where the game stands;
  - the run is never saved as a best and is never sent to a server.
- At the end it compares the game's fingerprint with the recording's. In replay mode a small line says "replayed exactly" or "DID NOT replay exactly". The second should be impossible; if it is ever seen, it is a bug worth the report.

### 6. The dropdown

- In replay mode, a dropdown beside the capture button lists the recorded games by title, with the game and the length.
- It lists only what this page can play: a recording made on the upright field plays only on the upright page, and one made on the landscape field only there. On Reddit only Pasture and Competition are listed, as the host's `modes` say.
- Choosing one starts it. Pause, the cameras and sound work as in any game.
- The recordings are loaded only when replay mode is first turned on (a separate chunk), so the main script does not grow.

## Order of work

| Step | What | Done when |
|---|---|---|
| R1 | Replay mode's switch, the last run kept, the capture button | A game played on a phone gives a pasted block that `replayRun` reproduces in Node |
| R2 | `src/game/recordings/`, `pnpm recording:add`, the guard test | A pasted block becomes a file in the list, and an altered one is refused |
| R3 | `applyInput`, the player, the end-of-playback check | A recording plays in the browser to the recorded fingerprint, in Chrome and on an iPhone |
| R4 | The dropdown, lazy loading, the field and host filters | Kevin's six steps work end to end on the website and in the Reddit playtest |

R1 and R2 are useful by themselves: they give a store of real games for tests and for the server's replay.

## Not included

- Recorded games as the demo that players see, the guided first run, or "watch the best run": later steps on these parts.
- Recording or storing games on a server.
- Scrubbing, rewinding or changing speed. Rewinding would need the saved sim state of `reddit/docs/later-chained-replay.md`.
- Recordings that survive a `SIM_VERSION` bump.
- Playing an upright recording on the landscape page or the other way round.

## Things to settle

| # | Question | Leaning |
|---|---|---|
| 1 | Is replay mode reachable on Reddit? The diagnostics button is in the game's start menu; whether Reddit's page shows it has not been checked | It should be, so a run on the phone in the Reddit app can be captured. Check the page first |
| 2 | Does the clipboard work inside Reddit's web view on a phone? | Unknown. If not, show the block in a text box to copy by hand, as the diagnostics report does |
| 3 | How does a capture get from the phone to Claude Code on the Mac? | The phone's clipboard to the Mac's (Universal Clipboard), or pasted into a note. No server |
| 4 | Should a run begun with "new" or "replay" be capturable? Today it is not `fresh` and will not replay | Yes in the end: make those buttons begin on a new sim. M5 and M10 need the same thing, so do it once, there or here |
| 5 | May a demo-handler run be captured? | Yes; the log already says `demo: true` |
| 6 | Titles: typed on the phone at capture, or given at the paste? | At the paste |
| 7 | How many recordings to ship | A handful a game. Each is a few kilobytes; the guard test replays all of them on every `pnpm check`, and a long Pasture run costs over a second in Node |

## Risks

| Risk | How it is met |
|---|---|
| A sim change makes shipped recordings wrong | The guard test fails the build |
| A person's recording is lost at a `SIM_VERSION` bump | Accepted, and said in the commit. Keep bumps rare once recordings matter |
| Playback differs from `replayRun` because inputs land at another point in the tick | One `applyInput` for both, and the fingerprint check at the end of every playback |
| The guard test slows `pnpm check` | Keep long Pasture recordings few; measure when the list grows |
| A recording is mistaken for a scored run | A playback run is marked as the demo's is: no best, no server call |
