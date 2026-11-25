# Spike B — a phone's run replayed on the server

Not run on the phone yet. Built 2026-11-24 (issue #44): the game on Reddit sends each finished run to the server, the server replays it, and a box on the page says whether the two agree. What follows is what to run, what to play, what to read off, and a table to fill in. The answer then goes into [plan.md](plan.md) (sections 2, 7 and 13) and `docs/decisions.md`.

## The question

Does a run played on an iPhone in the Reddit app (JavaScriptCore) replay to the same result on Reddit's server (Node, V8)? The sim calls `Math.sin`, `cos`, `atan2`, `hypot`, `pow` and `log`, and the standard does not say how an engine rounds their last digit.

## What was measured at the desk first

No phone and no Reddit server was involved in this, so it does not answer the question. It says what to expect.

Each engine ran the same 20,000 arguments through each maths function the sim uses (`mathsProbe` in `src/game/spike.ts`), on Kevin's Mac (arm64, macOS 26.7.3), 2026-11-24. "Differs" is against Node, which is what the server runs.

| Engine | sin, cos, tan, asin, atan2 | log | hypot | pow | sqrt |
|---|---|---|---|---|---|
| Node 24.20 (V8) | — | — | — | — | — |
| Chrome 158 on the Mac (V8) | differs | differs | same | same | same |
| JavaScriptCore on the Mac (`jsc`, what Safari and an iPhone run) | differs | differs | differs | same | same |
| Chrome 147 on Linux x86-64 (V8, in Docker) | differs | differs | same | differs | same |

One run in that Linux Chrome, on Reddit's page as `pnpm reddit:copy` builds it, sent through Reddit's host function to the real route running in Node on the Mac:

| Run | Result |
|---|---|
| Competition, 285 ticks, the dog left idle | Match: score, fingerprint, 4 of 4 checkpoints |
| Competition, 1,378 ticks, 16 commands | **Mismatch**: the score the same (0), the fingerprints different, 15 of 22 checkpoints the same; the two part after tick 913, by tick 973. Replayed in that same browser, the log ends where the browser's own game did: the log is sound and the two engines differ |

So two builds of V8 already disagree, and the desktop Chrome run below is **not** a control that must match: Chrome's V8 rounds `sin` and its relatives differently from Node's. What separates "the engines differ" from "the recorder is wrong" is the last line of the box: after a mismatch the page replays the log itself.

## What the game does on Reddit now

- When a run ends, the game hands the run to the host (`spikeRunEnded` in `src/ui/host.ts`; the website's does nothing). Reddit's (`reddit/app/src/host/spike-replay.ts`) posts it to `POST /api/spike/replay`.
- What is posted: the run log, a fingerprint of the phone's own live game at the end (not of a replay), a fingerprint about every second of the run (checkpoints), and what the phone's maths functions come to.
- The server replays the log and compares all of it. Its log line starts with `[replay]`.
- A box appears over the top of the pasture: green for a match, red for a mismatch, amber when nothing was compared. A tap puts it away.
- After a mismatch the phone replays the log itself (the page stands still for a second or so in Competition, longer in Pasture) and adds a last line: `replayed here: ends where this game did` (the log is sound, the engines differ) or `NOT where this game did` (the recorder is at fault).

## How to begin a run that is sent

Only a run that begins on a new sim replays. On Reddit's page today there is one way to begin one:

- **Open the post and pick the game from the start menu.** That run is sent when it ends.
- A run begun with the **new** button in the foot bar, or with **replay** or **new course** on the end card, is not sent: the box says `NOT SENT` and why. To play another run that counts, close the post (the X of Reddit's expanded view) and open it again.

A run ends when the pen is full, the clock runs out or the third strike falls. There is no key to end it early on a phone.

## Steps

- Start the playtest from the repository (the branch `spike-b-phone-replay` until it is merged, then `main`). Expected result: it builds, uploads, keeps running, and prints a link to `r/one_dude_and_his__dev`.

```
pnpm reddit:playtest
```

- Leave that terminal open: the server's `[replay]` lines should appear in it (not verified: no playtest was run while building this). If they do not, read them in a second terminal; the command's exact form is not verified either, `npx --prefix reddit/app devvit logs --help` says. Expected result: one `[replay]` line for each run sent.

```
npx --prefix reddit/app devvit logs one_dude_and_his__dev
```

- On the iPhone, in the Reddit app, open the playtest post, tap Play, pick **Competition** from the start menu and play it to the end. Expected result: a box that begins `Spike B:`. Screenshot it.
- Close the post, open it again, and do the same twice more: three Competition runs in all.
- Close the post, open it again, pick **Pasture** and play to the end, in under five and a half minutes (the server refuses a log over 20,000 ticks: the box then says `REFUSED (too-long)`).
- On the Mac, open the same post in desktop Chrome and play one Competition run to the end (the F key ends it as it stands).
- Copy the box and the matching `[replay]` line of each run into the table.

## How to read the box

```
Spike B: MATCH
competition seed 336585 · 4383 ticks · 41 inputs
score: phone 59397, server 59397: same
penned: phone 8, server 8
fingerprint: phone 781e929f, server 781e929f: same
checkpoints: 73 of 73 same
server replay: 261 ms · sim version 1
maths: phone and server round every function alike
```

| Line | What it says |
|---|---|
| `MATCH` / `MISMATCH` | Everything compared is the same, or something is not: the result, the final fingerprint or a checkpoint |
| `score`, `penned` | The phone's own count beside the server's replay |
| `fingerprint` | Where every sheep and the dog ended and what the run came to, as 8 hex digits: the phone's live game beside the server's replay. Two runs can reach one score by different paths; this catches that |
| `checkpoints` | The same fingerprint about every 60 ticks. On a mismatch: `they part after tick A, by tick B`, the second in which the two runs stop agreeing |
| `server replay` | How long the replay took on Reddit's server |
| `maths` | The functions the phone's engine rounds differently from the server's, whatever this run did |
| `replayed here` | Only after a mismatch: the phone's own replay of the log against the phone's own game |
| `NOT SENT` | The run did not begin from the start menu (see above), or was played on changed settings |
| `REFUSED (reason)` | The server would not replay it: `too-long`, `version`, `bad-log` |
| `NO ANSWER` | The request failed; the line under it has the HTTP status. `HTTP 401` or `403` would mean the game's page is not sending Reddit's token: stop and report it. The phone's score and fingerprint are still shown |

The server's line for the same run:

```
[replay] competition seed 336585 upright ticks 4383 inputs 41: claimed 59397, replayed 59397, match; penned claimed 8, replayed 8; fingerprint claimed 781e929f, replayed 781e929f, match; checkpoints 73 of 73 same; SAME; maths alike; 261 ms; ua "Mozilla/5.0 (iPhone; …"
```

## Results

| # | Device and app | Game | Seed | Ticks | Verdict | Score phone / server | Fingerprint phone / server | Checkpoints same, and where they part | Maths that differ | Replayed here | Server ms |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | iPhone, Reddit app | Competition | | | | | | | | | |
| 2 | iPhone, Reddit app | Competition | | | | | | | | | |
| 3 | iPhone, Reddit app | Competition | | | | | | | | | |
| 4 | iPhone, Reddit app | Pasture | | | | | | | | | |
| 5 | Mac, desktop Chrome | Competition | | | | | | | | | |

User agent strings from the `[replay]` lines:

- iPhone:
- Chrome:

## Reading the result

| Outcome | What it means | What follows |
|---|---|---|
| Every run matches, score and fingerprint, and `maths` says alike | The engines agree on this sim | M5 uses replay (layer 2) as planned |
| Every run matches but `maths` names functions | The engines differ and these runs did not show it: another run will | Treated as a mismatch, as below |
| A mismatch, and `replayed here` ends where the game did | The log is sound; the phone's engine and the server's round differently | A step to choose: bounds for every run (layer 3), or deterministic replacements for the functions `maths` names, checked against the golden replay |
| A mismatch, and `replayed here` does NOT end where the game did | The recorder or the sender lost something | A bug in this step, fixed here |
| Scores match, fingerprints do not | The engines drift, by too little to move this run's score | Treated as a mismatch: another run would not be so lucky |
| `NO ANSWER` with HTTP 401 or 403 | The game's page does not carry Reddit's token to the server | A fix in how the page calls the server, before anything else |

## What this step did not do

- Fix a mismatch. The choice between layer 3 and deterministic maths is its own step.
- Keep anything: the endpoint stores nothing, and it, the host function, the box and `src/game/spike.ts` are thrown away by M5.
- Android, mobile web and logged-out play (M18); Pasture's replay time by flock size (Spike D).
