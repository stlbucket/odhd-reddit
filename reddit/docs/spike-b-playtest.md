# Spike B — a phone's run replayed on the server

**The code this page describes is gone (2026-11-27):** the spike's sender, its box and `POST /api/spike/replay` were deleted with plan step M5, which keeps the replay itself (`reddit/app/src/server/core/runs.ts` `replayWithin`, for the leaders and for `verify a run`). The page stays as the record of what was measured.

**First test, 2026-11-25: mismatch.** One Competition run on Kevin's iPhone in the Reddit app did not replay to the same end on Reddit's server (table 1). The phone's engine and the server's round `sin`, `cos`, `tan`, `asin`, `atan2`, `hypot`, `pow` and `log` differently.

**Second test: not run yet.** The sim now takes those functions from stdlib (`src/core/dmath.ts`), which gives the same bits on every engine, and `SIM_VERSION` is 2. At the desk every engine tried now agrees and the kind of run that mismatched now matches (below). The phone test is to be run again, in **Pasture**, and written into table 2. Nothing is merged and no other step starts until it is.

## The question

Does a run played on an iPhone in the Reddit app (JavaScriptCore) replay to the same result on Reddit's server (Node, V8)?

## Steps for the second test

- Start the playtest from the branch `spike-b-phone-replay` (the worktree `odhd-reddit-spike-b-phone-replay`). Expected result: it builds, uploads, keeps running, and prints a link to `r/one_dude_and_his__dev`.

```
pnpm reddit:playtest
```

- Leave that terminal open: the server's `[replay]` lines should appear in it. If they do not, read them in a second terminal (the exact form of this command is not verified; `npx --prefix reddit/app devvit logs --help` says). Expected result: one `[replay]` line for each run sent.

```
npx --prefix reddit/app devvit logs one_dude_and_his__dev
```

- On the iPhone, in the Reddit app, open the playtest post, tap Play and pick **Pasture** from the start menu. Check the first box that appears later says `sim version 2`: if it says 1, the phone still has the old build (close the post and open it again).
- **Run 1, Pasture, short.** Work the flock with real commands (flanks, walk on, lie down) for about **two minutes**, then end the run with three strikes: send the dog hard into the flock until the third strike falls (a panicked flock, a hurt sheep and a sheep driven into the fence are each a strike). Expected result: within about 25 s a box that begins `Spike B:`. Screenshot it.
- **Run 2, Pasture, long.** Close the post, open it again, pick Pasture and play as long as you like up to five minutes, to the pen or to three strikes. Expected result: `MATCH`, or `MATCH SO FAR (the server ran out of time)` if the replay passed 20 s; both answer the float question. Screenshot it.
- **Fallback, Competition.** Only if Pasture gives `NO ANSWER`, or to have a full match with a final score: close the post, open it again, pick Competition and play it to the end.
- Copy each box and its `[replay]` line into table 2.

## How long a Pasture run can be

- **Pasture on Reddit's page always has 80 sheep.** The count does not vary by seed today (`sheepCount` is the sim's default; the upright page has no herd slider). Competition has 8.
- A replay costs about the same for every tick, and the cost grows with the flock. In Node on the Mac, after the stdlib swap:

| Flock | ms a tick on the Mac | On Reddit's server, at three times that | Ticks in 20 s there | Play time that is |
|---|---|---|---|---|
| 8 (Competition) | 0.03 to 0.06 | about 0.1 to 0.2 | over 100,000 | more than the 20,000-tick limit: never the problem |
| 30 | 0.15 | about 0.45 | about 44,000 | more than the limit |
| 50 | 0.38 | about 1.1 | about 18,000 | about 5 minutes |
| **80 (Pasture today)** | **0.72 to 0.90** | **about 2.2 to 2.7** | **about 7,400 to 9,000** | **about 2 minutes to 2 minutes 30 s** |

- "Three times" is one reading: Kevin's Competition run took 0.18 ms a tick on Reddit's server against 0.06 on the Mac (before the swap). Pasture on Reddit's server has not been measured; run 1 is the first reading, and the box and the log line give it (`ms a tick`, `80 sheep`). It doubles as Spike D's first number.
- Past 26 s (20 s until 2026-11-25, when run 2 of table 2 fell just short) the server stops by itself and answers with how far it got (`MATCH SO FAR`). Devvit ends a request at 30 s, and then there is no answer at all.
- A log over 20,000 ticks (five and a half minutes) is refused before any replay: `REFUSED (too-long)`. Nothing is compared, so end the run before that.

## How to begin a run that is sent

Only a run that begins on a new sim replays. On Reddit's page today there is one way to begin one:

- **Open the post and pick the game from the start menu.** That run is sent when it ends.
- A run begun with the **new** button in the foot bar, or with **replay** or **new course** on the end card, is not sent: the box says `NOT SENT` and why. To play another run that counts, close the post (the X of Reddit's expanded view) and open it again.

A run ends when the pen is full or the third strike falls. There is no button to end it early on a phone.

## How to read the box

An example (the numbers are made up):

```
Spike B: MATCH
pasture seed 128750 · 80 sheep · 7200 ticks · 61 inputs
score: phone 3120, server 3120: same
penned: phone 0, server 0
fingerprint: phone 4d1b705d, server 4d1b705d: same
checkpoints: 119 of 119 same
server replay: 17280 ms, 2.400 ms a tick, 80 sheep · waited 18.1 s · sim version 2
sim maths (stdlib): phone and server alike
engine maths (not used by the sim): phone and server DIFFER in sin, cos, asin, atan2, hypot, pow, log
```

| Colour and first line | What it says |
|---|---|
| Green, `MATCH` | Everything compared is the same: the result, the final fingerprint and every checkpoint |
| Teal, `MATCH SO FAR (the server ran out of time)` | The server stopped at its 26 s (20 s for run 2 of table 2) and says at which tick; every checkpoint up to there was the same. No final score or fingerprint. For the float question this is a match |
| Red, `MISMATCH` | Something differs: the result, the final fingerprint or a checkpoint |
| Amber, `NO ANSWER after N s (not a mismatch)` | The request failed or was cut off; the time waited and the HTTP status are shown. At 25 s or more it is almost certainly the server's time limit. Nothing was compared: play a shorter run |
| Amber, `NOT SENT` | The run did not begin from the start menu (see above), or was played on changed settings |
| Amber, `REFUSED (reason) (not a mismatch)` | The server would not replay it: `too-long`, `version` (the phone has an old build), `bad-log` |
| Grey, `sending the run… N s` | Waiting; the seconds count up |

| Line | What it says |
|---|---|
| second line | Game, seed, sheep in the flock, ticks, inputs |
| `score`, `penned` | The phone's own count beside the server's replay |
| `fingerprint` | Where every sheep and the dog ended and what the run came to, as 8 hex digits: the phone's live game beside the server's replay |
| `checkpoints` | The same fingerprint about every 60 ticks. On a mismatch: `they part after tick A, by tick B` |
| `server replay` | The server's time, per tick, the flock it replayed, and how long the page waited in all |
| `sim maths (stdlib)` | The functions the sim really calls. **Must say alike.** If it names one, stdlib gives different bits on the two engines for that function: stop and report it |
| `engine maths` | The engine's own `Math.sin` and its relatives, which the sim no longer calls. Expected to differ; it shows the two engines are still as different as in test 1 |
| `replayed here` | Only after a mismatch: the phone's own replay of the log against the phone's own game |

The server's line for the same run:

```
[replay] pasture seed 128750 upright sheep 80 ticks 7200 inputs 61: claimed 3120, replayed 3120, match; penned claimed 0, replayed 0; fingerprint claimed 4d1b705d, replayed 4d1b705d, match; checkpoints 119 of 119 same; SAME; sim maths alike; engine maths differ in sin, cos, asin, atan2, hypot, pow, log; 17280 ms, 2.400 ms a tick; ua "Mozilla/5.0 (iPhone; …"
```

When it runs out of time: `… ticks 14400 inputs 90: GAVE UP after 20012 ms at tick 8040; checkpoints 134 of 134 same; SAME SO FAR; …`.

## Table 2: after stdlib (`SIM_VERSION` 2)

| # | Device and app | Game | Sheep | Seed | Ticks | First line of the box | Score phone / server | Fingerprint phone / server | Checkpoints same, and where they part or stopped | Sim maths | Engine maths | Server ms, and ms a tick | Waited |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | iPhone, Reddit app (2026-11-25) | Pasture, 96 s, ended on three strikes | 80 | 488001 | 5,754 | MATCH | 4,759,745 / 4,759,745 (penned 54 / 54) | 7b9da846 / 7b9da846 | 95 of 95 | alike | differ in sin, cos, asin, atan2, hypot, pow, log (not used by the sim) | 7,697 ms, 1.338 ms a tick | 8.5 s |
| 2 | iPhone, Reddit app (2026-11-25) | Pasture, 275 s, all 80 penned (par 285 s) | 80 | 431601 | 16,490 | MATCH SO FAR (the server ran out of time) | phone 3,999,071, penned 80; the server stopped at tick 16,200 of 16,490, no final score | phone a93249d1; none from the server | 270 of 270 up to tick 16,200 | alike | differ in sin, cos, asin, atan2, hypot, pow, log (not used by the sim) | 20,051 ms (its own 20 s stop), 1.238 ms a tick | 21.9 s |
| 2b | iPhone, Reddit app (2026-11-25), the server's stop raised to 26 s | Pasture, 298 s, three strikes, none penned (par 285 s) | 80 | 230709 | 17,885 | MATCH | 0 / 0 (penned 0 / 0) | 53c88ae6 / 53c88ae6 | 298 of 298 | alike | differ in sin, cos, asin, atan2, hypot, pow, log (not used by the sim) | 20,997 ms, 1.174 ms a tick | 22.4 s |
| 3 | iPhone, Reddit app (fallback) | Competition | 8 | | | | | | | | | | |

User agent string from the `[replay]` lines:

- iPhone:

## Reading the second test

| Outcome | What it means | What follows |
|---|---|---|
| `MATCH`, `sim maths` alike | An iPhone's run replays on Reddit's server | Replay (layer 2) can be switched on for the board; the branch is merged |
| `MATCH SO FAR`, `sim maths` alike | The same, as far as the server got; the limit is time, not maths | As above for the float question; the server's `ms a tick` at 80 sheep goes to Spike D, which decides how big a Pasture replay can be |
| `MISMATCH`, and `sim maths` names a function | stdlib does not give the same bits for that function on the two engines | Stop with that finding. No functions of our own |
| `MISMATCH`, `sim maths` alike, `replayed here` ends where the game did | Something else in the sim differs between the engines | Stop; find it from the tick where the runs part. The board stays on bounds |
| `MISMATCH`, and `replayed here` does NOT end where the game did | The recorder or the sender lost something | A bug, fixed here |
| `NO ANSWER` after 28 s or more | The server ran out of time before its own 26 s stop could answer | Play a shorter run; report the time |
| `REFUSED (version)` | The phone is running the build from before the swap | Close the post and open it again |

## At the desk, after stdlib (2026-11-25)

No phone and no Reddit server was involved. Kevin's Mac (arm64, macOS 26.7.3).

The probe (`mathsProbe` and `engineMathsProbe` in `src/game/spike.ts`): each function over the same 20,000 arguments, every bit of every result, as a fingerprint.

| Engine | The sim's maths: sin, cos, asin, atan2, hypot, pow, log, sqrt | The engine's own `Math.*`, against Node |
|---|---|---|
| Node 24.20 (V8) | 184a1247, 865afe96, 20946ef8, c363c42a, 0d6db618, 13389685, 78f489ec, 24142ed8 | — |
| Chrome 158 on the Mac (V8) | the same eight | differs in sin, cos, asin, atan2, log |
| JavaScriptCore on the Mac (`jsc`, what Safari and an iPhone run) | the same eight | differs in sin, cos, asin, atan2, hypot, log |
| Chrome 147 on Linux x86-64 (V8, in Docker) | the same eight (the box: `sim maths (stdlib): phone and server alike`) | differs in sin, cos, asin, atan2, pow, log |

Runs in that Linux Chrome, on Reddit's page as `pnpm reddit:copy` builds it, sent through Reddit's host function to the real route running in Node on the Mac:

| Run | Before stdlib (2026-11-24) | After stdlib (2026-11-25) |
|---|---|---|
| Competition, about 1,400 to 1,700 ticks, 16 to 20 commands | **Mismatch**: 1,378 ticks, fingerprints differ, 15 of 22 checkpoints the same, parting after tick 913 | **Match**: seed 366119, 1,830 ticks, 24 inputs, score 450 both sides, fingerprint fe100dca both sides, 30 of 30 checkpoints |
| Pasture, 80 sheep, 20 commands | not run | **Match**: seed 913626, 1,200 ticks, 24 inputs, fingerprint 25085dea both sides, 19 of 19 checkpoints, 1,040 ms (0.867 ms a tick) |

## Table 1: before stdlib (`SIM_VERSION` 1)

| # | Device and app | Game | Seed | Ticks | Verdict | Score phone / server | Fingerprint phone / server | Checkpoints same, and where they part | Maths that differ | Replayed here | Server ms |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | iPhone, Reddit app (2026-11-25) | Competition | 557465 | 11,622 | MISMATCH | 12,063 / 900 (penned 8 / 0) | 3b4df018 / 7724ff5f | 25 of 193; they part after tick 1,500, by tick 1,560 | sin, cos, tan, asin, atan2, hypot, pow, log | Ends where this game did (3b4df018): the log is sound, the engines differ | 2,137 |

The other rows planned for the first test (two more Competition runs, Pasture, desktop Chrome) were not played: one run answered it. The server took 0.18 ms a tick for that run, about three times the Mac's 0.06.

## What the game does on Reddit

- When a run ends, the game hands the run to the host (`spikeRunEnded` in `src/ui/host.ts`; the website's does nothing). Reddit's (`reddit/app/src/host/spike-replay.ts`) posts it to `POST /api/spike/replay`.
- What is posted: the run log, a fingerprint of the phone's own live game at the end (not of a replay), a fingerprint about every second of the run (checkpoints), and the two maths probes.
- The server replays the log and compares all of it, for at most 26 s. Its log line starts with `[replay]`.
- After a mismatch the phone replays the log itself, for at most 15 s, and adds a last line: `replayed here: ends where this game did` (the log is sound, the engines differ) or `NOT where this game did` (the recorder is at fault).

## What this step did not do

- M5, the board, a background replay job, `daily.ts`.
- Keep anything: the endpoint stores nothing, and it, the host function, the box and `src/game/spike.ts` are thrown away by M5. `src/core/dmath.ts` and its lint rule stay.
- Android, mobile web and logged-out play (M18); Pasture's replay time by flock size on Reddit's server beyond what run 1 reads (Spike D).
