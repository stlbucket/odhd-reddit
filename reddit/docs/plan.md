# Plan: One Dude and His Dog as a Reddit daily game

Trued up 2026-11-27 (first written 2026-11-18, trued up before on 2026-11-23 and 2026-11-26). Goal: the Devvit Web app in [../app/](../app/), running in a public demo post, submitted to Reddit's Game of the Day Hackathon before **Tuesday 8 December 2026, 6:00 pm Pacific** (11 days out), aimed at **Best Daily Game ($15,000)**, entered as a new game and not flagged as a port. The contest facts are in [contest.md](contest.md) and the platform facts in [platform-notes.md](platform-notes.md).

What changed since the first version: the game was rewritten in TypeScript in this repo (`src/`), it already runs in a Reddit post, and a phone test settled the layout question.

What the 2026-11-26 check against the code found, in short:

- **The hard, uncertain half is done.** A run is recorded, the server runs the game's own sim, and an iPhone's run replays on Reddit's server bit for bit (M0, M3, M4, M20, Spike B, and the server half of Spike D). Nothing left in the plan is a question of whether it can work.
- **Three days went to things the plan did not have**, 24 to 26 Nov, pull requests #47 to #78: recorded games (capture, keep, play back), watched as a replay, a demo or a tutorial; the Arcade pad; the end overlay; the timer; a bust scoring 0. They cover most of M7, most of M12 and the playing half of S2.
- **The daily loop has not been started.** The server is still the wizard's template: no day, no seed from the server, no scheduled post, no stored run, no board, no streak, no real splash. That is all of phase B, which was due to end on 29 Nov.
- So the schedule (section 9) is recalculated: the minimum cut moves from 29 Nov to 1 Dec, the first scheduled post stays at 30 Nov, and the Should items shrink to S2 and S1 unless a phase finishes early.

What the 2026-11-27 check found, in short:

- **The daily loop is built, all of it, in one day.** M1, M2, M10, M5, M6, M11, M7's Reddit half and M8 are merged into `main` (pull requests #85 to #97). That is phase B1 and every building step of phase B2, two days before B2 was due to start.
- **B1 is over and its exit test is met.** The owner saw M1, M2 and M10 on the dev subreddit on 27 Nov: the scheduler's post at 13:00 UTC, the pin, and the same Pasture course and flock on two devices.
- **The second half has not been seen on Reddit.** M5, M6, M11, M7 and M8 are proven by tests and in the local preview only. They need an upload and a look on a phone; each row of section 3 says what is first tried there.
- **What stands between here and the minimum cut is not code**: that upload, and the public subreddit (M16, the owner's, by its runbook [public-subreddit.md](public-subreddit.md)) with the app installed by Sun 29 Nov, ahead of Mon 30 Nov's post at 13:00 UTC.
- The plan's two dailies are one: only Pasture (owner 2026-11-27). "Pasture as the second daily" is no longer a step.

**Owner, 2026-11-27: for now only Pasture is the daily game; Competition may join later.** It stays on Reddit's start menu and lays a course of its own each time. Pasture's flock on a day is 50 to 80 (was 30 to 80), and Day 1 is Fri 27 Nov 2026. M1 is built on that, and sections 6, 9 (B1's exit test) and 12 are corrected. The rest of this plan still speaks of two dailies (the pitch, a board and a streak per game, the splash's card per game, "Pasture as the second daily", M10): those steps need a second look when each is started, they are not rewritten here.

**Owner, later on 2026-11-27 (M10): the Reddit version always goes straight into Pasture.** There is no start menu and no game selection there, and Competition is not on Reddit for now. The day's run comes first: until it is finished the `+`, `?` and library buttons are greyed; after it the page works as before. A first visit is asked whether to watch a tutorial first (section 12).

## 1. The pitch

Two sheepdog games a day, in one post. **Competition**: eight sheep, four to six numbered gates in order, then the pen, about a minute. **Pasture**: a scattered flock on an open field with trees, rocks and the odd bull, to be gathered and penned. Every player gets the same two fields. You work one dog with spoken commands, the sheep behave like sheep, and you get **one scored run at each per day**; after that it is practice. Your score, your rank and the day's best run (replayable, command for command) go on that game's board in the day's post.

Players see the game's own names, **Competition** and **Pasture** (Q18); the first plan's "The Trial" and "The Gather" are dropped. Reddit shows only these two games (Q19).

## 2. Where things stand (2026-11-27)

### Done

| Thing | State |
|---|---|
| The game | TypeScript, three.js, in `src/`. The sim (`src/game/sim/`) and the session (`src/game/session.ts`: params, sim, fixed-step loop) are DOM-free, so a server can run them |
| The Devvit app | `reddit/app`, app name `one-dude-and-his-dog`, Devvit 0.15.4, dev subreddit `r/one_dude_and_his__dev`. Entry points `default` (splash), `game`, `leaderboard` (the board page), `probe`. `pnpm reddit:playtest` and `pnpm reddit:upload` build and ship it |
| The game on Reddit | The `game` entry hands the web view to the same `dist/` as the website; the copy step adds Reddit's host config to it (M0). It loads and plays on an iPhone in the Reddit app (WebGL, decoders, 14 MB of assets) |
| Layout (was Spike C) | Expanded mode is upright, 420 × 672 px on the test phone, cannot turn or go full screen. The game has an upright page: a 790 × 850 field seen from above, the command pad under it, an icon bar at the foot (`docs/decisions.md` 2026-11-23) |
| Controls and help | On Reddit one command pad, Arcade (the website also offers Shepherd). A commands summary that animates every button on a small real sim, opened from the recorded games' popup. The welcome popup and the help popup are gone (`docs/decisions.md` 2026-11-25) |
| Recorded games (issue #46, R1 to R4; not in the first plan) | A finished run is captured as a block, filed with `pnpm recording:add` under `src/game/recordings/` and replayed by `recordings.test.ts`. `src/game/playback.ts` plays one into the live session and reports `replayed exactly` or not. It is watched as a **replay**, a **demo** (stops at each command and says what it means and why now, `coach.ts`) or a **tutorial** (the same stops; the watcher presses the lit button). Three ship: Nice and Easy, medium-1, Minor Bull Stuff-1:39. This is the player S2 needs and most of M12 |
| First visit | Once per browser a popup asks whether to watch a tutorial first, `yes, play tutorial` or `no, just play game` (`src/ui/welcome.ts`, `App.askTutorial`): first on Reddit only (M10), on the website too since fixes 2026-11-27 b. Asked only where the page has a recorded game to show: the website's landscape page has none, so it asks nothing there. The flag is in `localStorage` (`sheep.welcomed.v1`), and since M15 on Reddit in Redis too, so an upload no longer shows it again |
| Score on the upright page (most of M7) | A count-up timer and the strike marks during play. At the end an overlay over the pad: the earned title, the score rolling up, scoring detail on request, a `par` row when the course is a recorded game's, stacked buttons (play new, watch last run). The player's last ten runs are kept on the device (`run-history.ts`) |
| Diagnostics by allow-list | On Reddit the diagnostics button, and capture with it, shows only to handles in the subreddit setting `diagnosticsUsers` (`GET /api/diagnostics/allowed`, the first real endpoint). The probe button is off the splash |
| Rules changed since 23 Nov | A bust scores 0, in the sim (`SIM_VERSION` 4). The dog across the stream at the gate busts the rush up (`SIM_VERSION` 5). The sheep go out of the pasture through the gate: no text a player reads says "pen". After a ram's stand-off the dog stays there |
| Publishing | `publish-everywhere` builds once, uploads to Reddit, installs on the dev subreddit and pushes the website. In use several times a day |
| Demo handler | `src/game/sim/auto.ts`, plays by pad commands only |
| Sound | Jason's prototype sound, ported (spoken commands, bleats, chewing, panting), with a mute button and volumes |
| Golden replay test | `src/game/sim/replay.test.ts`: the same seed and commands give the same run, bit for bit, in Node |
| Command recorder and `simVersion` (M3) | `Session` records every input that changes a run with the tick it landed on: pad commands as the sim takes them, the special buttons (`nip`, `takeThis`, `turn`, `leaveIt`, `takeThese`, `getIn`, `leaveThese`), the F key's end of the run, and the demo handler's presses. `session.runLog()` gives the log; `replayRun` in `src/game/runlog.ts` plays it on a fresh session and reads the score; `SIM_VERSION` (5 since 2026-11-26: 2 for stdlib's maths, 3 for the dog staying there after a stand-off, 4 for a bust scoring 0, 5 for the crossed stream) is stamped into every log and guarded by a fingerprint test. Only a run begun on a new sim replays (`fresh`): one begun with restart or "new" is refused, so M5 and M10 must begin the scored run with a page load, `reset` or `setMode` |
| Host config (M0) | The game no longer asks whether it is on Reddit. It reads a `Host` (`src/ui/host.ts`: `modes`, `upright`, `pad`, `fullscreen`, `install`) whose defaults are the website's, so the build on function-bucket.com runs with no config and no server. Reddit's config is `reddit/app/src/host/`, built to `host.js` and added to the copied page by `copy-game.sh`. `?platform=reddit` is gone; `pnpm reddit:preview` shows Reddit's page locally. No function is declared yet: each server call is added to the host by the step that first needs it |
| The sim on the server (M4) | `reddit/app`'s server bundle is built from the game's own `src/game/runlog.ts` (one import, in `reddit/app/src/server/core/sim.ts`; no copy), 239 KB more and nothing from the browser. A throwaway endpoint for Spike B, `POST /api/spike/replay`, replays a posted run log and logs and returns the claimed score, the replayed score, whether they match, the time and a fingerprint of where everything ended; it refuses logs over 20,000 ticks. `pnpm reddit:check` runs the app's type check, lint, build and a replay of the two recorded runs through the bundled route. In Node on a Mac: Competition (4,443 ticks) 0.26 s, Pasture at 80 sheep 0.86 ms a tick (`docs/decisions.md` 2026-11-24). M5 deletes the endpoint |
| Float determinism (Spike B) | **Answered 2026-11-25: they do not agree.** A Competition run on the iPhone in the Reddit app (11,622 ticks) replayed on Reddit's server to another end: 12,063 points and 8 penned on the phone, 900 and 0 on the server, parting after tick 1,500. The phone's own replay of the log matched its game, so the recorder is sound; the two engines round `sin`, `cos`, `tan`, `asin`, `atan2`, `hypot`, `pow` and `log` differently. The server took 0.18 ms a tick, about three times the Mac. Results in [spike-b-playtest.md](spike-b-playtest.md), the decision in `docs/decisions.md` 2026-11-25: M5 on bounds, M20 beside it. The sender, the box on the page and `POST /api/spike/replay` stay until M20's phone test is done |
| The sim's maths from stdlib (M20) | **Done and merged (pull request #45); the phone retest matched (2026-11-25):** a Pasture run of 80 sheep and 5,754 ticks on the iPhone replayed on Reddit's server to the same score, the same fingerprint and 95 of 95 checkpoints, in 7.7 s (1.338 ms a tick). The code a replay runs takes `sin`, `cos`, `asin`, `atan2`, `pow` and `log` from stdlib and `hypot` from `sqrt`, through `src/core/dmath.ts`; eslint forbids it the engine's own; `SIM_VERSION` is 2 and the fixtures are recorded again. At the desk Node, Chrome, JavaScriptCore and a Linux Chrome now give the same bits, and a commanded Competition run and an 80-sheep Pasture run played in the Linux Chrome replay in Node in full. +28 KB in the game and in the server bundle; replays are no slower (Competition 0.034 ms a tick, Pasture at 80 sheep 0.72, on the Mac). The retest is in Pasture, where the limit is the server's time: it stops at 20 s and answers for what it reached ([spike-b-playtest.md](spike-b-playtest.md), `docs/decisions.md` 2026-11-25) |
| The daily course (M1) | `src/game/daily.ts`: day number from a UTC date and back (Day 1 is 27 Nov 2026), a seed per game by a fixed hash of the day and the game's name, Pasture's flock for the day (50 to 80), the day's data and its parser; pure, pinned by `daily.test.ts`. Only Pasture is a daily (owner 2026-11-27). Every post the server makes carries the day's course as its post data (`{ day, pasture: { seed, sheep } }`) and writes `day:{N}:meta` in Redis; `GET /api/day` answers a post's own day from that data. The game is told through the host (`Host.daily`, null on the website) and lays the first Pasture game of a page load on the day's seed and flock; any game after it, and every Competition game, is a course of its own. A run log carries the flock (`sheep`) when it is the day's, so such a run replays. `pnpm reddit:preview` answers `/api/day` with today's course. The day is asked for by Reddit's host script as the page loads, ahead of the game's script and its assets, and the game waits at most 4 s for it from when it starts; with no answer it plays a course of its own and the console says so (fix of 2026-11-27, `docs/decisions.md`). **Seen on the dev subreddit (owner, 2026-11-27):** a post carries its day and two devices get the same Pasture. Not recorded: how long `/api/day` takes on the phone |
| The scheduled daily post (M2) | One post per UTC day, whoever asks: the scheduler task `daily` (`devvit.json`, cron `0 13 * * *`, `POST /internal/scheduler/daily`), the install trigger, and the moderator's menu item "Post today's now" (`/internal/menu/new-day`) all call `ensureDayPost` (`reddit/app/src/server/core/daily-post.ts`). The first makes the post, titled `One Dude and His Dog · Day #4 · Mon 30 Nov`; a later asker that day makes nothing (the menu item opens the post there is and says `Day #N is already posted`). A post that was removed or deleted is replaced on the same course. The new post is pinned and the day before's unpinned. Once-a-day is held in `day:{N}:meta`: `postId`, and a `posting` claim while a post is being made. No stickied scores comment: cut with Comment my score (owner 2026-11-27). The template's counter, example form and menu items are gone. Proven with fake Reddit and Redis by `tools/test-daily-post.mjs`, inside `pnpm reddit:check`. **Uploaded and seen on the dev subreddit (owner, 2026-11-27):** the scheduler makes the post at 13:00 UTC, it is pinned, and two devices open the same Pasture course with the same flock. Not yet on the public subreddit: that is M16 |
| Straight into the day's Pasture (M10) | On Reddit there is no start menu: Play opens Pasture, on the day's course (`Host.startMenu` false, `modes` Pasture only; `?mode=` is not read). Competition is not on Reddit for now. The day's run comes first (`Host.dayFirst`, `src/ui/day-gate.ts`): until it is finished `+` is greyed while it is played, the `?` (recorded games) and library buttons are greyed, and `+` or `today's game` from a tutorial leads to it; once it is finished everything works as before, `new run` and `repeat last run` included. Since M5 the server says whether it was finished (`GET /api/day`); the device's own memory (`odhd.daily.done`, the day's number) is only what the page falls back on when no server answers. A first visit gets a popup, `yes, play tutorial` (the recorded game Nice and Easy, `src/ui/welcome.ts`) or `no, just play game`. Before the day's run begins the page asks `ready to play today's run?` and holds the run until `yes` (`src/ui/ready.ts`, fixes 2026-11-27 a): on opening the day's game each day, and when a first visitor moves on from the tutorial; not after `no, just play game`. While that run is played its day shows beside the clock in blue (`Day #1 · Fri 27 Nov`). Only the day's run goes to the server (M5). `watch last run` ends on the result as it stood, with no second count-up. The pad's home button shows only to the diagnostics allow-list and opens diagnostics. The splash shows the post's day. **Uploaded and seen on the dev subreddit (owner, 2026-11-27):** Play goes straight into the day's Pasture, the splash names the day, and the buttons come back when the day's run is finished |
| Run submission, on bounds (M5) | Built 2026-11-27; uploaded and seen on the dev subreddit that day (version 0.0.60). One scored Pasture run a day is the server's to say. The game tells its host when the day's run has its first input from the player (`Host.runStart`, the attempt is spent there), every 5 seconds and when the page is hidden (`runCheckpoint`), and when it finishes (`runEnd`); the website's host does nothing with any of them. The server (`reddit/app/src/server/core/runs.ts`, which imports nothing from Devvit) stores the log, checks its shape and the time floor (`run-check.ts`), lists the claimed score unverified, and counts a run closed mid-way as it stood at its last checkpoint. The first 10 of a day are replayed by a one-off scheduler job and take the replay's own score; `verify a run` in the diagnostics popup replays any one run for a player on the allow-list. `GET /api/day` says whether the attempt is spent, so the page holds nothing back on a second device. The spike (`Host.spikeRunEnded`, `src/game/spike.ts`, `POST /api/spike/replay`) is deleted. `pnpm reddit:preview` keeps runs in memory by the same rules |
| Today's board (M6) | Built 2026-11-27; uploaded and seen on the dev subreddit that day (version 0.0.60). `GET /api/board` answers the board of the post's own day, Pasture's: the best five runs and the asker's own row, each with its place, name, the title its score earns on the day's course, its points, and whether the server replayed it (`reddit/app/src/server/core/board.ts`, which imports nothing from Devvit; `tests/reddit-board.test.ts`). A run of no points is on no board (owner 2026-11-27): left out on reading, not counted, and its player has no place; what M5 stores is unchanged. The title is the game's own rule, in one copy (`src/game/rank.ts`), which the server asks with the day's course. The game asks through `Host.board`, and the "you have played today's run" popup shows the board under the title and the score, with the player's own row below the five when it is not among them (`src/ui/played.ts`). The local preview answers `/api/board` by the same rules (`ODHD_BOARD=demo pnpm reddit:preview` starts the day's board with made-up runs). The end overlay's place came with M7 and the splash's best three with M8; the board page is its own step, built 2026-11-28 (its row below) |
| Streaks (M11) | Built 2026-11-27; uploaded and seen on the dev subreddit that day (version 0.0.60). A day counts for a player when their run of it is on the day's board (a run with points), and only while its post is the newest day's (`reddit/app/src/server/core/streak.ts`, which imports nothing from Devvit; `tests/reddit-streak.test.ts`). Kept as one bitfield a player, `streak:pasture:{userId}`. `GET /api/streak` answers `{ current, best, today }`; the game asks through `Host.streak` and says it as one line of the "you have played today's run" popup (`streak · 3 days · best 7`). The local preview answers it too, beginning at nothing each time it starts |
| The result card's Reddit half (M7) | Built 2026-11-27; uploaded and seen on the dev subreddit that day (version 0.0.60). Under the score of the day's run, on the end overlay over the pad: the place on the day's board (`today · 3 of 41`) and the streak, from the same `Host.board` and `Host.streak` answers the popup gets, so no new route and no new `Host` entry. A run of no points has no place and shows the streak only; neither line shows on the website or in a run that is not the day's. A bust says its cause in one line under BUST (`third strike: a sheep hit the fence`), in every game on every host, and the popup at the finish of the day's run says BUST and the same line (`src/ui/result.ts`, the one copy of those words). The sim is unchanged. Known and left: the day's game opened again later still says `Lost Tourist · 0 points` for a bust, because `/api/day` answers the score and not that it was a bust (`docs/decisions.md`) |
| The real splash (M8) | Built 2026-11-27; uploaded and seen on the dev subreddit that day (version 0.0.60). The inline post: the name, the description, the post's day (`Day #4 · Mon 30 Nov`), one card for Pasture (Play; once the day's run is spent, its title and score and Practice), the streak, the day's best three with the player's place in the heading, and `by Function Bucket` (`reddit/app/src/client/splash.*`, `splash-page.ts`, `shared/splash-view.ts`). Play and Practice both open the day's Pasture. The name, the day and Play need no request; the rest comes from `GET /api/day`, `/api/board` and `/api/streak`, asked together, and a part that fails or takes over 4 s is left out. No new endpoint. 16 kB in all, no three.js and no game code (`tools/test-splash.mjs`, in `pnpm reddit:check`). `pnpm reddit:preview` serves it at `/splash.html`. Its visual pass is phase D's |
| The board page | Built 2026-11-28, not yet seen on Reddit. A page of its own, the entry point `leaderboard` (`reddit/app/src/client/leaderboard.*`, `leaderboard-page.ts`, `shared/board-view.ts`), opened in expanded mode by `full board`, a button beside the heading of the splash's best three. It shows the name, the post's day, the heading with the player's place and the day's best 25 runs (owner 2026-11-28: `BOARD_PAGE`), each with its place, name, title, points and a tick where the server replayed it, the popups' five columns; the rows scroll, the player's own row is marked among them or pinned at the foot when it is not, and an empty board, a visitor who is not logged in and a board that could not be read each say so. It asks `GET /api/board?top=25` and `/api/day` together and loads no game code (`tools/test-leaderboard.mjs`, in `pnpm reddit:check`; its words in `tests/reddit-board-page.test.ts`). The server answers up to 25 rows now (`topAsked`); the trophy button's popup keeps its ten. `pnpm reddit:preview` serves it at `/leaderboard.html`; `ODHD_BOARD=full` starts the day's board with 33 made-up runs. Not built, as decided: a Play button on it, earlier days' boards, a tab per game (Pasture is the only daily), week and all time (S6), tap a row to watch (S2). Left: to see it on Reddit, where a second expanded entry point opened from the splash has never run |
| Eight more games | Sheep Jerky, Standoff City, Gold Rush, The Nursery, Black Sheep Row, Skittish Flats, Bell Town (unfinished), Assault (not playable). Not in the first plan. **Hidden on Reddit** (Q19); they stay on the website |

### Not done

| Thing | State today |
|---|---|
| Server | Since M5: the day's scored run (`/api/start`, `/api/checkpoint`, `/api/run`, `/api/verify`, and `/api/day` says whether the attempt is spent), beside `/api/diagnostics/allowed`, the scheduler's daily post and its one-off `verify` job, the install trigger and the menu item. Redis: `day:{N}:meta`, `day:{N}:pasture:run:{userId}`, `day:{N}:pasture:board`, `day:{N}:pasture:players`. Since M6 `/api/board`; since M11 `/api/streak` and the key `streak:pasture:{userId}`. Since M15 `GET` and `POST /api/settings` and the key `settings:{userId}`. Since M13 `GET` and `POST /api/subscribe` and the key `joined:{userId}`. Not there: a stored run's log for S2 (`/api/replay`). The day and the daily post have run on the dev subreddit (2026-11-27); the run, board and streak routes have not: they need an upload |
| Join the community (M13) | Built 2026-11-27. **Off on Reddit since 2026-11-28:** Reddit refuses every subscribe, `permission not granted for [SUBSCRIBE_TO_SUBREDDIT]` (seen on both subreddits, version 0.0.72, an uploaded and unpublished app), so the server offers the button to nobody (`SUBSCRIBE_GRANTED` in `reddit/app/src/server/routes/join.ts`) until a subscribe is seen to work. As built: `join the community`, a button of its own on the end overlay of every finished run, until the player has joined. Comment my score and the stickied scores comment are cut (owner 2026-11-27): none of it is built |
| Loading state | Since M9 a loading screen shows until the pasture has been drawn (`html.booting`; `src/ui/boot.ts`, `boot.css`): the sheep, the name, a thin green bar that creeps while the scripts load and then fills as each of the 21 files arrives, `loading…`, and after 10 s `still loading… a slow connection`. On the website too, and on Reddit's hand-over page (`game.html`). Seen on Reddit 2026-11-27 (owner, version 0.0.60). Measured in the preview ([first-frame-load.md](first-frame-load.md)): 1,004 kB before the first frame, 2.1 s on fast 4G and 8.8 s on slow 4G; no sound is waited for, and 1,986 kB of sound follows |
| Settings and flags | Since M15 the settings and the "seen it" flags come back from Redis after an upload (seen on Reddit 2026-11-27, version 0.0.60). Records, run history and bests are still in `localStorage` only, wiped by every upload |
| Pasture cost on the phone (Spike D's other half) | The server is measured: 80 sheep, 1.17 to 1.34 ms a tick, a run past par (17,885 ticks) verified whole in 21 s inside the 26 s stop. The phone's frame rate at 30, 50 and 80 sheep was never written down |
| Other devices | Android app, mobile web and desktop Reddit are untested. Sound inside the Reddit app is not recorded as confirmed |
| Submission pieces | No `README.md` in `reddit/app`, no public demo subreddit (the dev one is private), no Journeys events, Devpost registration not recorded here |
| Housekeeping | Nothing open: issues #44 (Spike B) and #46 (recorded games) are closed |

## 3. What is left, by answer to "what else?"

The two things named, daily games and the leaderboard, need more than themselves to exist. Everything left, in three tiers:

### Where each item stands (2026-11-27)

| # | State | What is left |
|---|---|---|
| M0 | Done | — |
| M1 | Done, for Pasture; seen on the dev subreddit 2026-11-27 | Not recorded: how long `/api/day` takes to answer on the phone (the game waits 4 s). Competition as a daily, if the owner opens it |
| M2 | Done; seen on the dev subreddit 2026-11-27 | The scheduler's post at 13:00 UTC, the pin, and the same Pasture course and flock on two devices were seen there (B1's exit test, met). Left: the same on the public subreddit once M16 exists. The stickied scores comment is cut (owner 2026-11-27, with M13) |
| M3 | Done | — |
| M4 | Done | — |
| M5 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | One scored Pasture run a day, the server's to say: started at the first input, stored every 5 s, listed on bounds (shape checks and the 10 s floor for a win; no ceiling on the score), a run closed mid-way counted as it stood. The first 10 are replayed by a background job; a player on the diagnostics allow-list can have any one run replayed from the diagnostics popup. The spike is deleted. Left: an upload, and a look at it on Reddit (the one-off scheduler job, `keepalive` checkpoints in the Reddit app's web view, Redis's `zRange` in reverse) |
| M6 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | Today's board for Pasture: `GET /api/board`, `Host.board`, and the board in the "you have played today's run" popup (the best five, and the player's own row). The owner saw it working there (Redis's `zRange` by rank answers; the board never asks it in reverse). Not M6's: the board page (built 2026-11-28, its row in the table above: not yet seen on Reddit), week and all time (S6). The end overlay's place came with M7, the splash's best three with M8 |
| M7 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | The Reddit half of the result card: under the score of the day's run, on the end overlay, the place on today's board (`today · 3 of 41`) and the streak. A bust's one-line cause under BUST, on every host, and in the popup at the finish. The owner saw it working on Reddit, a real scoring run through the board with it; whether the popup's BUST line was among what was seen is not recorded. Not M7's: Join the community, which is M13's, button and route alike (Comment my score is cut, owner 2026-11-27) |
| M8 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | The real splash, as section 2 has it. The owner saw it working in the feed on a phone: it fits the inline post without scrolling, the inline view may ask `/api/*`, and Play opens the game. Not recorded: how fast it is up. In a browser only a spent run of no score was seen; a run with a score, and the streak line, by tests. The look is phase D's |
| M9 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | A loading screen from Play to the pasture, on every host: the sheep, the name, a bar that creeps while the scripts load and then fills file by file, `loading…`, and `still loading… a slow connection` after 10 s. Reddit's hand-over page shows the same. The owner saw it on a phone. Not recorded: how long the load takes off wifi (trim assets if over about ten seconds, section 10). Seen only in a desktop browser with the network slowed |
| M10 | Done 2026-11-27, changed by the owner; seen on the dev subreddit that day | Reddit always opens straight into Pasture on the day's course, with no start menu and no Competition; the day's run comes first. One scored run a day on the server is M5 |
| M11 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | A streak for Pasture: a day counts when the player's run of it is on the day's board (a run with points), and only while its post is the newest day's. `GET /api/streak`, `Host.streak`, and one line in the "you have played today's run" popup (`streak · 3 days · best 7`). The owner saw it working there (Redis's `bitfield` answers). The streak on the result card came with M7 and on the splash with M8 |
| M12 | Done 2026-11-28, by another road; not yet seen on Reddit | The first visit's tutorial of a recorded game stands in for the fixed two-gate course. The tutorial is Nice and Easy and stays so for now: no gentle course is recorded for it (owner 2026-11-28, "just use nice and easy for now"). The flag is in Redis (M15). A tutorial never spends the scored attempt: `scoredDay` (`src/ui/day-gate.ts`) is the page's one rule for whose run is up, and `src/ui/day-run.test.ts` plays the real tutorial through it, to its end and with `take the dog` mid-way, with nothing told to the host, and then the day's run scored. On Reddit the first visit's popup is a question, `yes, play tutorial` or `no, just play game`. Left as it is (owner 2026-11-28): the library cannot be opened until the day's run is finished, so a returning player who has not played today has no tutorial to reach before it. Left: to see it on Reddit, which needs an upload |
| M13 | Built 2026-11-27; off on Reddit since 2026-11-28 | **Off on Reddit since 2026-11-28:** Reddit refuses every subscribe, `permission not granted for [SUBSCRIBE_TO_SUBREDDIT]` (seen on both subreddits, version 0.0.72, an uploaded and unpublished app), so the server offers the button to nobody (`SUBSCRIBE_GRANTED` in `reddit/app/src/server/routes/join.ts`) until a subscribe is seen to work. As built: Join the community only: Comment my score and the stickied scores comment are cut (owner 2026-11-27). A `join the community` button of its own on the end overlay (`src/ui/join.ts`), on every finished run, the day's and free play's alike, until the player has joined: pressed, it subscribes the player to the subreddit (`POST /api/subscribe`, Devvit's `subscribeToCurrentSubreddit` as the player, `SUBSCRIBE_TO_SUBREDDIT` in `devvit.json`), reads `joined` and is off on that result, and is not there on any later result or visit: the server remembers the press (`joined:{userId}`; `reddit/app/src/server/core/join.ts`, `tests/reddit-join.test.ts`). A failed join says `could not join: try again` and can be pressed again. A visitor who is not logged in is offered none; the website has none (`Host.mayJoin`, `Host.join`). Left: seeing it subscribe on Reddit, which needs an upload, and the new permission that upload shows |
| M14 | Done 2026-11-27, not yet seen on Reddit | `GET /api/day` tells a visitor who is not logged in so (`run: { state: 'logged-out' }`). The game then holds nothing back and plays as practice: a popup before the day's course (`you are not logged in: this is practice`, with `log in` and `play as practice`), and on the result of a run on that course that it is practice, the day's best runs, and `log in to play for today's board`. The splash's button reads `Practice`, with that line under it. The run stays practice after a login: the one scored attempt is still to play. `log in` is Devvit's `showLoginPrompt` (`Host.logIn`). Left: to try it on Reddit, logged out, where it has never run: does the prompt open from the game's page, and does the page come back logged in by itself or need a reload (M18) |
| M15 | Done 2026-11-27; seen on the dev subreddit 2026-11-27 (owner, version 0.0.60) | The settings and the "seen it" flags are kept in Redis for each player, one hash `settings:{userId}`: the first visit's popup was shown, the settings popup's values (volumes, mute, pad side, vibrate and the rest), the pad, the two button hints. `GET /api/settings` is asked ahead of the game, with the day, and laid over the device's storage before anything reads it; a change is posted to `POST /api/settings` a second later, several as one. Graphics quality stays on the device: never sent, never stored, and the device's own is kept when the server's settings arrive. Records, the last runs and the best game of each course stay on the device and are still lost on an upload. A player who is not logged in is kept nothing (M14). Left: to see on Reddit that an upload no longer brings the welcome back |
| M16 | `r/AFlockToTalkAbout` made and the app installed there (owner, 2026-11-28); left: the scheduler's Day #4 post on Mon 30 Nov, and a scored run each day | The owner's steps are in [public-subreddit.md](public-subreddit.md): create it public, install the uploaded app by Sun 29 Nov (the install makes that day's post, Day #2 or #3, which is accepted), see the scheduler's Day #4 post on Mon 30 Nov, play the day's run daily so the board is not empty. Left: all of it done by the owner, and the subreddit's name recorded there |
| M17 | Not started | All of it |
| M18 | Not started | iPhone app only so far |
| M19 | Done 2026-11-28 | The diagnostics button is hidden from players, the probe button is off the splash. The template counter, the example form and the template's menu items went with M2. The spike's sender, box and endpoint went with M5. Credits: a third tab, `credits`, in the library popup (`src/ui/credits.ts`) names the art (all of it built by code an AI model wrote, read from the manifest's `provenance`), the shepherd's voice (AI-generated speech, ElevenLabs), the Pixabay sound effects and their contributors, and the code libraries; the build writes their licences to `THIRD-PARTY-NOTICES.txt` beside the page. The credits name only what a player can see: the gate friends and the Assault-only models are left out (`NOT_SHOWN`). The dog's bark, which had no recorded source, and nine models the game never loaded are out of the build. Left for the owner: ask Jason which ElevenLabs plan the voice was made on (`docs/asset-sources.md`, open item 2) |
| M20 | Done | — |
| M21 | Built 2026-11-28; not yet seen on Reddit | The library's boards (owner 2026-11-28, section 12): every recorded game of the library has an all-time board of its own. One scored run a day on each, begun by the library's `play`; only the last one is kept, so its score stands even when it is lower, and a bust takes the place away. Each row of the library shows the player's place and points with a `board` button for the game's best ten; `play` reads `practice` once today's run on that game is spent; the end overlay says `all time · 3 of 41`. Checked on bounds and the leaders replayed, as M5. Left: seen on Reddit; what `zAdd` over a member already there answers on Reddit's Redis (the tests' store replaces the score) |
| Spike B | Done | Nothing; issue #44 is closed |
| Spike D | Half done | The server is measured. The phone's frame rate by flock size is not |
| S2 | Half done | The player exists (`playback.ts`, the replay bar). Left: fetch a stored log from the server (M5 stores them; `/api/replay` is still to write) and a button for it |
| S1, S3 to S8 | Not started | All of each |

### Must (the entry does not qualify or reads as broken without it)

| # | Item | Why it is not optional |
|---|---|---|
| M0 | **Host config in place of the platform flag**: the game reads a `Host`; the website's build has no config and no server; Reddit supplies a config that can hold the functions the game calls for server work | One `dist/` goes to both places. Every server call of M1, M5 and M15 would otherwise be another "am I on Reddit?" in the game, and one the website could reach by mistake |
| M1 | **Daily course from the server**: day number, a seed per game, the course preset, written into the post's data | Everyone must get the same two fields, and not from the phone's clock |
| M2 | **Scheduled daily post**, an install trigger that makes the first one, a moderator "post today's now" menu item | The post is the daily content. It must run unattended through 16 Dec |
| M3 | **Command recorder and `simVersion`** in the session | The board, the replay check, checkpoints and "watch the best run" all rest on it |
| M4 | **The sim on the server**: `reddit/app`'s server bundle imports `src/game/` | One copy of the physics (Q3). `reddit/app` is its own npm package, so the import path and build need settling first |
| M5 | **Run submission, on bounds**: `/api/start`, `/api/checkpoint`, `/api/run`. The server stores the run's log and lists the claimed score as unverified when it passes the shape checks and the time floor (section 7, layers 1 and 3; there is no ceiling on the score); it does not replay on submission (Spike B). Only the leaders' runs are replayed, the first 10, each by a background job as it arrives, from their stored logs; every other run stays on bounds. A player on the diagnostics allow-list can ask for any one run to be verified, from the diagnostics popup (Q21, owner 2026-11-27). **Done 2026-11-27** | One scored run per game per day (Q4), a closed run counts as it stands (Q4a), and the log is kept so a replay can verify it |
| M6 | **Boards**: today per game, shown on the splash, the result card and a board page. **Done 2026-11-27**, the board page 2026-11-28 | The leaderboard |
| M7 | **Score and result card on the upright page** | Hidden today. The first plan assumed the prototype's score UI; the upright page needs its own compact one, and one end card with separate buttons. **Done 2026-11-27**; the buttons are M13's |
| M8 | **The real splash**: name, day and date, a card per game (Play, or your score and Practice), streak, today's leader, attribution. No three.js, under a second. **Done 2026-11-27** | The organisers list exactly these for a start screen; inline rules require the speed |
| M9 | **A loading state** between Play and the pasture. **Done 2026-11-27** | 14 MB of assets on a phone connection is a blank wait today |
| M10 | **The start menu goes on Reddit**: the splash picks the game, the page opens straight into it with the day's seed, and no other game can be reached there, by menu or by `?mode=` (Q19) | Today Play lands on the website's ten-game menu. **Changed by the owner 2026-11-27:** the splash picks nothing, Reddit is Pasture only and always opens into it; see section 12 |
| M11 | **Streaks**, one per game (Q14), day taken from the post. **Done 2026-11-27**, for Pasture | Named in the brief |
| M12 | **A guided first run** before a new player's first scored run | One scored run a day is unforgiving, and the judges arrive cold. The controls popup and the demo handler are the raw material |
| M13 | **Join the community**, a button of its own on the result card. **Done 2026-11-27**. **Comment my score** is cut (owner 2026-11-27) | Named in the brief; never merged with play |
| M14 | **Logged-out play** as practice, with "log in to put this on the board". **Done 2026-11-27**, as "log in to play for today's board": the practice run itself is never handed in (owner) | Platform guide asks for it; judges may open the post logged out |
| M15 | **Settings and "seen it" flags in Redis** (welcome seen, guided run done, pad choice, volumes) | `localStorage` is wiped by every new app version, so each upload would show every player the welcome again |
| M16 | **A public demo subreddit** under 200 members, the uploaded app installed by Sun 29 Nov (the install makes that day's post, Day #2 or #3), the scheduler's daily posts from Day #4 on 30 Nov. **Runbook written 2026-11-27** ([public-subreddit.md](public-subreddit.md)); the doing is the owner's | Required; and the boards must not be empty when a judge arrives |
| M17 | **`README.md` in `reddit/app`** for non-developers, the Devpost text, the survey | Required by the rules |
| M18 | **Device matrix**: iPhone app, Android app, mobile web, desktop Reddit, logged out, a non-moderator account | Desktop Reddit opens a modal, not a phone-shaped view; whether it gets the upright or the landscape page is undecided and untested |
| M19 | **Clean-up**: remove the example form and the template counter, hide the diagnostics link from players, licence and credits for every sound and AI-made asset shown in the game | Polish criterion; contest requires owned or licensed assets |
| M20 | **The sim's maths from stdlib**: `@stdlib/math-base-special-*` in place of the engine's `Math.sin`, `cos`, `atan2`, `asin`, `hypot`, `pow` and `log` in the sim, a lint rule against the engine's own, `SIM_VERSION` 2, fixtures recorded again, then Spike B's phone test once more. **Done**: merged, and the retest matched (section 2) | An iPhone's run does not replay on the server (Spike B). Without it no score can be verified, and "watch the best run" (S2) shows another run on another device |

### Should (raises the score, in this order)

| # | Item |
|---|---|
| S1 | Devvit Journeys events (`App.Ready`, `Journey.Start`, `Progress` at each quarter of the flock penned, `End` with win and score): five events a full run, laid out under "S1: the Journeys events" below. Instrumented even if events are dropped before review |
| S2 | Watch the best run, from the stored command log |
| S3 | Rank flair in the subreddit (Farmhand to One Dude and His Dog) |
| S4 | Solvability check: the demo handler runs each candidate seed; one it cannot finish in a time budget is skipped |
| S5 | Weekly rhythm (gentle Monday, hard Saturday) and a daily modifier shown on the splash |
| S6 | Weekly and all-time boards |
| S7 | Snoovatars on the board |
| S8 | A one-minute video on a phone: feed, play, result, board |

### S1: the Journeys events

Journeys is Reddit's view of the funnel: who opened the game, who pressed play, how far they got, how it ended. It is not the record of the run. The events have small fixed fields ([platform-notes.md](platform-notes.md)) and no place for a run log, and Reddit sees only what the page emits. The whole run, every command in it, already goes to our server (`runEnd` → `/api/run` → Redis, M5) and is what a replay verifies.

| Event | Our moment | Where the page already knows it |
|---|---|---|
| `App.Ready` | The pasture is drawn and the loading screen goes | the end of `src/ui/boot.ts` |
| `Journey.Start` | "Yes" on "ready to play today's run?": an explicit press, as Reddit's rule asks, never a page view | `src/ui/ready.ts` |
| `Journey.Progress` | The share of the flock penned crosses a quarter: `progress` 0.25, 0.5, 0.75 | beside `runCheckpoint` |
| `Journey.End` | The run finishes: `complete: true`, `win`, `score`. A bust is `win: false` | `runEnd` |
| `Journey.End`, `complete: false` | The page is hidden mid-run and does not come back | the hidden-page checkpoint |

- **Progress is by milestone, not by sheep.** One event a sheep would be up to 80 a run. It is sent on the highest share reached so far, so a sheep that leaves the pen and comes back sends nothing twice; `Journey.End` stands for 1.0. A full run is five events whatever the flock's size. Quarters are our judgement: our notes record no rate limit and no guidance from Reddit on how fine `Progress` should be; tenths (nine events) would do if finer drop-off is wanted.
- **`Journey.Interaction` is not sent per command.** A run has hundreds and they are in the log. It is for the result's buttons only (Practice, join, log in), which is the re-engagement loop the judges name.
- **Practice games** (after the day's run, and a logged-out visitor's, M14) are journeys too, with no score in `End`, so Reddit's numbers match the board. Their `Start` is the press that begins them (`play as practice`, `new run`).
- **In the code:** one function on `Host` (say `journey(event, fields)`) whose default does nothing, so the website is untouched and `src/` imports nothing from Devvit. Reddit's host (`reddit/app/src/host/`) calls the SDK, `@devvit/analytics/client/reddit`, and `devvit.json` gains `permissions.journeys: true`. Nothing in the sim changes: no `SIM_VERSION` bump.
- **Not checked against Reddit's live docs:** whether an event takes any free-form field. The risk that events are dropped until review stands (section 10).

### Later or cut

| Item | Status |
|---|---|
| Ghost "beat this run", realtime "u/x took first" toast, the collection | Stretch; first to go |
| Community-made courses | After the contest |
| The eight other games (Sheep Jerky, the special-sheep games, Assault) | Not on Reddit (Q19) |
| Push notifications, payments, a cross-subreddit board | Cut |

## 4. Player flow

| Step | Where | What the player sees |
|---|---|---|
| 1. Feed | Inline post, `tall`, taps only | The splash (M8) |
| 2. Play | Expanded mode, upright | A loading state, then the pasture from above, the command pad, a compact score line, mute. First-timers get the guided run |
| 3. Result | Same screen, one card | Score, rank, stars, time, place on today's board, streak, and separate buttons: **Practice** (or **Play the other game** if its scored run is unused), **Watch the best run**, **Join the community** (until the player has joined; Comment my score is cut, owner 2026-11-27) |
| 4. Board | Entry point `leaderboard`, opened by the splash's `full board` (built 2026-11-28) | Today's board, Pasture's: the best 25 runs, the player's own row marked or pinned at the foot. Not there: a tab per game (one daily), week and all time (S6), tap a row to watch that run (S2). In the game the trophy button's popup shows the best ten |

## 5. Architecture

| Path | Contents |
|---|---|
| `src/game/sim/`, `src/game/session.ts`, `src/game/modes.ts` | The one copy of the physics, used by the web client and by the Reddit server |
| `src/game/runlog.ts` | The run-log format, `SIM_VERSION` and `replayRun` (M3). `Session` only records. Pure, tested in Node |
| `src/game/daily.ts` | Day number ↔ UTC date ↔ seed per game; Pasture's flock for a day; the day's data and its parser. Pure, tested in Node (M1) |
| `src/ui/` | The upright page gains the score line, the result card and the guided run; it calls the server only through the host (`src/ui/host.ts`, M0): each call is a function on the `Host` whose default, the website's, does nothing |
| `reddit/app/src/host/` | Reddit's host config: its values (Pasture only, no start menu, always upright, the arcade pad) and the functions that talk to `/api/*`. Built to `host.js` and loaded ahead of the game's script |
| `reddit/app/src/client/splash.*`, `splash-page.ts`, `reddit/app/src/shared/splash-view.ts` | The inline splash (entry `default`), plain DOM (M8): what it says and its states are in `splash-view.ts`, which imports nothing |
| `reddit/app/src/client/leaderboard.*`, `leaderboard-page.ts`, `reddit/app/src/shared/board-view.ts` | The board page (entry `leaderboard`), plain DOM, no game code: what it says and its states are in `board-view.ts` |
| `reddit/app/src/server/` | The endpoints below; imports the game code above |
| `reddit/app/devvit.json` | Entry points, permissions (redis, reddit with `asUser`, journeys), one scheduler task, menu items, install trigger |
| `reddit/app/README.md` | Player-facing description and how to play |

The server replays through `Session`, not the bare sim, with the upright field: `modeParams(mode, seed, true)`. A seed lays a different course on Reddit than on the website, so the two never share records.

### Server endpoints

| Endpoint | Caller | Does |
|---|---|---|
| `GET /api/day` | Reddit's host script, as the page loads and before the game's script runs (M1); the splash (M8) | The post's own day and course, read from its post data, and since M5 the player's attempt at it: `{ daily: { day, pasture: { seed, sheep } }, run: { state: 'unused' \| 'spent', score? } }`. `run` is `{ state: 'logged-out' }` for a visitor who is not logged in (M14), who has no attempt and plays as practice, and null only when it could not be read; `{ daily: null }` for a post with no day. A run still open from a page that is gone is counted here as it stood (Q4a) |
| `GET /api/init` | splash, game | **Not built.** What the page needs at start-up comes with `GET /api/day` (the day, the course, the attempt). The streak has its own route (M11) and the splash asks `/api/day`, `/api/board` and `/api/streak` together (M8), so only the player's name still needs a home, with the step that needs it. Saved settings and flags have `GET /api/settings` (M15) |
| `POST /api/start` | game, at the player's first input of the day's run (M5) | `{ day }`. Spends the player's one scored attempt at the post's day: `{ scored: true }`. Refused if already spent, if the day is not the post's, or logged out (`{ scored: false, reason }`); the client then runs as practice and sends nothing more |
| `POST /api/checkpoint` | game, every 5 seconds of the run and on `visibilitychange` (M5) | `{ day, log }`. Stores the run log so far, if it passes the shape checks; an older one never replaces a newer |
| `POST /api/run` | game, when the run finishes (M5) | Receives `{ day, log }`, the run log of `src/game/runlog.ts` (`simVersion`, `inputs: [[tick, kind, …]…]`, `ticks`, `claimed`); validates (section 7, layers 1 and 3); stores the log and lists the claimed score; answers `{ scored, rank, of }`. With no open attempt it is practice and nothing is kept. A run among the first 10 is handed to the `verify` job. The streak is M11's |
| `POST /api/verify` | the diagnostics popup's `verify a run` row (M5, Q21) | `{ day, username }` (blank: the asker's own). Only for a player on `diagnosticsUsers`. Replays that stored run within 26 s and answers the verdict: `match`, `mismatch` (the replay's score replaces the claim), `out-of-time` or `unreplayable` |
| `GET /api/streak` | game, for the "you have played today's run" popup (M11) and the end overlay (M7); the splash (M8) | The asker's streak, Pasture's: `{ streak: { current, best, today } }`. `current` is the days in a row up to the newest day that has a post (while that day is still to be played, up to the day before it), `best` the longest there has been, `today` whether the newest day counts already. The same answer from any post. `{ streak: null }` when logged out or when it could not be read |
| `GET /api/board` | game, for the "you have played today's run" popup (M6) and the end overlay (M7); the splash (M8); the trophy button's popup (`?top=10`); the board page (`?top=25`) | The board of the post's own day, Pasture's: `{ board: { day, of, top: [{ rank, username, title, score, ticks, verified, you }], you } }`, the best five (or as many as `top` asks, never more than 25) and the asker's own row (null when logged out, not played, or a run of no points: those are on no board). `{ board: null }` for a post with no day. It takes `top` only: `game`, `scope=day\|week\|all` and `day=N` come with a second daily or S6 |
| `GET /api/replay?day=N&game=…&user=…` | game | **Not built** (S2). The stored log of that run |
| `GET /api/settings` | Reddit's host script, as the page loads and before the game's script runs (M15) | The settings and "seen it" flags kept for the asker: `{ settings: { key: value } }`, a key of the page's storage and the string the page wrote; `{}` when nothing is kept yet, `{ settings: null }` logged out |
| `POST /api/settings` | game, a second after a setting or flag changes and when the page is hidden (M15) | `{ settings: { key: value } }`: keeps those entries over what is there, `{ ok: true, saved: n }`. Only the keys of `src/game/saved.ts`, values to 2000 characters, never graphics quality; anything else is left out. `{ ok: false, reason }`: `logged-out`, `body`, `error` |
| `GET /api/subscribe` | Reddit's host script, as the page loads (M13) | `{ offer: boolean }`: whether `join the community` is offered to the asker. Not to a visitor who is not logged in, nor to a player who pressed it before |
| `POST /api/subscribe` | the end overlay's `join the community` (M13) | Subscribes the player to the subreddit, as themselves, and remembers the press (`joined:{userId}`). `{ ok: true }`, or `{ ok: false, reason }` (`logged-out`, `reddit`, `error`) |
| `GET /api/library` | game, each time the library opens (M21) | The asker's standing on every library game's board: `{ standings: { loggedOut, games: { id: { today, score, rank, of } } } }`. `?fresh=1` on a page load's first ask, which counts a run closed mid-way as it stood |
| `GET /api/library/board?game=id` | the library's `board` button (M21) | That game's board: `{ board: { game, of, top, you } }`, its best ten (`?top=` to 25) and the asker's own row |
| `POST /api/library/start` | game, at the first input of a run begun by the library's `play` (M21) | `{ game }`. Spends the player's one scored run of the server's UTC day on that game, and takes the run that stood off the board: `{ scored: true }`. Refused if spent today, no such game, or logged out |
| `POST /api/library/checkpoint` | game, every 5 seconds of that run and on `visibilitychange` (M21) | `{ game, log }`. Stores the run so far, as `/api/checkpoint` |
| `POST /api/library/run` | game, when that run finishes (M21) | `{ game, log }`. Checked as `/api/run` against the game's course, stored and listed: `{ scored, rank, of }`; a run of no points is scored with no place |
| `POST /internal/scheduler/daily` | cron, 13:00 UTC (M2) | Makes the day's post unless the day has one, pins it and unpins yesterday's. Later steps add: closing yesterday's board, flair. No stickied scores comment: cut with Comment my score (owner 2026-11-27) |
| `POST /internal/scheduler/verify` | a one-off job, asked for when a run lands among the day's first 10 (M5) | Replays that run from its stored log, within 26 s. A replay that ends makes the run verified with the replay's own score; one that runs out of time leaves it listed and unverified, and the log says so. Then the next leader no replay was tried on is asked for |
| `POST /internal/triggers/on-app-install` | install (M2) | Makes the day's post unless the day has one |
| `POST /internal/menu/new-day` | moderator menu (M2) | "Post today's now", for the demo subreddit and for recovery: makes the day's post, or opens the one there is; replaces one that was removed |

### Redis keys (per subreddit installation)

| Key | Type | Holds |
|---|---|---|
| `day:{N}:meta` | hash | postId, `simVersion`, per game its seed and preset. Since M1: `postId`, `date`, `simVersion`, `pasture.seed`, `pasture.sheep`. Since M2 `postId` is what holds a day to one post, and `posting` (a time in ms) is there while a post is being made |
| `day:{N}:{game}:board` | sorted set | member userId, score = points (ties broken by time, in the fraction) |
| `day:{N}:{game}:run:{userId}` | string (JSON) | The scored run (M5): `state` (`started`, `finished`, `abandoned`, or `refused` when the finished log failed the checks), `userId`, `username`, `startedAt`, `endedAt`, its `log` (the last checkpoint while started), its `summary` as listed (`score`, `penned`, `ticks`, `won`, `bust`), `verified`, and the last replay tried (`verify`). A log is capped at 20,000 ticks and 64 KB |
| `day:{N}:{game}:players` | hash | user id to username: who has spent the day's attempt (M5). Its `hSetNX` is what holds a player to one |
| `week:{isoWeek}:board`, `all:board` | sorted sets | Sums, when S6 lands |
| `user:{userId}` | hash | username, rank title, totals, settings and flags |
| `streak:pasture:{userId}` | bitfield | The streak (M11): bit N is set when Day #N counts for the player. One key a player, with no year in it (days are numbered from launch) and no expiry |
| `lib:v{sim}:pasture:{seed}:board` | sorted set | A library game's board (M21): member userId, score as the day's. A player whose run is under way, or was a bust, is listed with no points, which no board shows |
| `lib:v{sim}:pasture:{seed}:run:{userId}` | string (JSON) | The player's last scored run on that game (M21): the day's stored run with the UTC `day` it was begun on |
| `lib:v{sim}:pasture:{seed}:day:{N}:players` | hash | user id to username: who has spent day N's run on that game (M21). Kept two days |

Run, board and players keys expire 30 days after they were last written; a command log is a few hundred bytes. The library's boards and runs (M21) never expire: the sim's version is in their keys, so a bump of `SIM_VERSION` starts every one of them empty and leaves the old keys behind.

## 6. The daily course

| Decision | Plan |
|---|---|
| One course for everyone | Day number N = whole UTC days since launch day, counted from 1: Day 1 is Fri 27 Nov 2026 (owner 2026-11-27), so Mon 30 Nov is Day #4, the first post the scheduler makes on the public subreddit (the install's own post there is an earlier day, Day #2 or #3, and stays: M16). Each game's seed = a fixed hash of N and the game. Only Pasture is a daily for now (owner 2026-11-27), so the server writes `{ day, pasture: { seed, sheep } }` into the post's data and the client needs no clock; a `competition: { seed }` entry joins it if Competition becomes a daily |
| The post | One post a day carrying both games (Q1a), created at about 13:00 UTC (Q8). No stickied scores comment (cut, owner 2026-11-27). Old posts stay playable but score only on their own day's board and never count toward a streak |
| Attempts | One scored run per game per day, then practice (Q4). The attempt is spent at the first command; a run closed mid-way counts as it stands (Q4a) |
| Pasture flock size | Varies by day, any whole number in **50–80** (owner 2026-11-27; it was 30–80, Q13). The upright field is smaller than the prototype's (790 × 850 against 1120 × 720) and 420 px wide on a phone, so Spike D measures the top of the range for frame rate and replay time; a flock the server cannot replay in time is scored by bounds (section 7), it is not made smaller |
| Bulls and special sheep | As the sim draws them (Q10). A ram's stand-off and the Take This turn are timing games inside the sim, so their button presses are part of the run log |
| Side objectives | Off on the upright field today (`modeParams`) |
| Variety (S5) | The seed already picks gate count, path, pen side and the flock's start. Later: a weekly rhythm and a named daily modifier |
| Solvable (S4) | Each candidate seed is driven by the demo handler in the daily job or at build time; one it cannot finish is skipped |

## 7. Leaderboards and verification

| Board | Scope | Tier |
|---|---|---|
| Today, per game | Points on that day's course; two boards | Must |
| This week, all time | Sums across both games | Should |
| Per subreddit | Automatic: Redis is siloed per installation | — |
| Cross-subreddit | Cut: needs an outside service | — |

The server can replay any submitted run, because the sim is deterministic and DOM-free. **Owner, 2026-11-27 (Q21): it replays only the leaders.** Every run goes on the board on bounds (layer 3); the first 10 are replayed from their stored logs (layer 2), each by a background job as it arrives, and get their tick, with the replay's own score in place of the claim; everything else stays on bounds. A player on the diagnostics allow-list can ask the server to verify any one run, from the diagnostics popup. A replay that reaches the 26 s stop leaves the run as it was: listed, unverified.

| Layer | What it checks | Cost |
|---|---|---|
| 1. Shape | The day is the post's day, `simVersion` matches, the log is sorted, every input is one the pad can send, tick count under a hard cap, small payload | Trivial |
| 2. Replay | Build the session from the server's seed and preset, step it `ticks` times applying each input at its tick, read the score. The server's total goes on the board; the client's claim is only compared | Competition (8 sheep, about 5,000 ticks): well under a second. Pasture: cost grows roughly with the square of the flock; the old sim cost about 2.5 ms a tick at 80 sheep, so a four-minute run was about 36 s, over the 30 s request limit. To be re-measured on the TypeScript sim (Spike D) |
| 3. Bounds | Every run is listed on these, with its log stored and marked unverified (no tick). **Owner, 2026-11-27:** a won run is at least 10 seconds long (600 ticks; the fastest recorded win is 19 s), and there is no ceiling on the score: the sim's reference score is a textbook run, real runs reach 3 to 5 times it, and the leaders' replay is the guard. An unverified run can be first for the minute before its replay lands | Trivial |
| 4. One attempt | `/api/start` is the only way to open a scored run, once per user per game per day; a `/api/run` with no open attempt is practice | Trivial |

Two spikes decide how much of layer 2 survives, and they come first this week:

| Spike | Question | If the answer is bad |
|---|---|---|
| B | Does a run recorded on an iPhone (JavaScriptCore) replay to the same score in Node (V8)? | Layer 3 for every run, or deterministic replacements for the few transcendental calls, checked against the golden replay |
| D | How long does a Pasture replay take by flock size, and what frame rate does a phone hold? | The flock range stays 30–80 (Q13). In order: a faster neighbour search if it keeps the golden replay intact, a run-length cap against par, layer 3 above a measured size. Sliced replay across requests is the last resort (Q17) |

**Spike B's answer (2026-11-25): an iPhone's run does not replay to the same end on Reddit's server.** So the board opens on layer 3 for every run (M5), with the log stored. M20 puts the sim's maths on stdlib (built, waiting on the phone retest); if the phone test then matches, layer 2 is switched on, as a background job over the stored logs of the top scores, not on submission. Reddit's server is about three times slower than the Mac (0.18 ms a tick in Competition), so a big Pasture replay is likely over 30 s whatever the maths (Spike D). **The retest matched (2026-11-25):** on stdlib an iPhone's Pasture run of 80 sheep replays on Reddit's server bit for bit, at 1.338 ms a tick, so layer 2 is possible again; a three-minute run would take about 14.5 s. How M5 uses it was decided on 2026-11-27 (Q21, section 12): only the leaders are replayed.

## 8. Onboarding

| Element | Plan |
|---|---|
| Guided first run (M12) | **Built another way (2026-11-25):** a recorded game watched as a tutorial. It opens on the goal of the game, stops at each command, says what the command means and why it is given now, and waits for the player to press the lit button; `take the dog` hands over at any point. On a first visit its popup comes up by itself. This replaces the fixed two-gate course with three prompts. **Done 2026-11-28:** the tutorial stays Nice and Easy for now (owner), the "seen it" flag is in Redis (M15), and a test plays the tutorial and shows it never spends the scored attempt. A returning player who skipped it has none to reach before the day's run: left so (owner 2026-11-28) |
| The pad teaches itself | Done: the commands summary and its animations open from the `?` button's popup, never a wall of text before play |
| Watch him work | Done: the same popup plays a recorded game as a demo or a replay. A run a recording was played into is never a best and is not sent |
| Fail softly | Changed (owner 2026-11-26): a bust scores 0. The end overlay still shows what was earned in its detail; and, since M7, the cause in one line under BUST; Practice is left to do |
| Plain words | "Circle left / circle right" beside "come by / away" |

## 9. Schedule

| Phase | Dates | Work | Exit test |
|---|---|---|---|
| A. Foundations and spikes | Mon 23 – Wed 25 Nov | **Over.** Done: M0, M3, M4, Spike B, M20, the server half of Spike D, most of M7, and (unplanned) recorded games with demo and tutorial. Carried into B1: `src/game/daily.ts`, M10's second half. Owner, not recorded: Devpost registration, the public subreddit (M16) | Met: a phone's run replays on the server to the same score |
| B1. The day | Thu 26 – Sat 28 Nov | **Over, a day early (27 Nov).** `src/game/daily.ts`; M1 the day's two courses from the server, in the post's data; M2 the scheduler, the install trigger and "post today's now"; M10 the splash's button opens the day's game with no start menu. Q21 was answered on Fri 27. Carried on: M16, the owner's | **Met (owner, 2026-11-27):** a post made by the scheduler on the dev subreddit opens the same Pasture course, with the same flock, on two devices |
| B2. The board | Sun 29 Nov – Tue 1 Dec | **Built and merged on 27 Nov, ahead of its dates; uploaded as version 0.0.60 and seen working on the dev subreddit that day (owner).** M5 run submission (start, checkpoint, run, every run on bounds; a replay of the leaders only, and of one run on request from the allow-list, Q21; delete the spike); M6 today's boards; M11 streaks; M7's Reddit half; M8 the real splash. "Pasture as the second daily" is no longer a step: Pasture is the only daily (owner 2026-11-27). The five were uploaded and seen on a phone on 27 Nov (owner). Left: M16, the app installed on the public subreddit by Sun 29 Nov ([public-subreddit.md](public-subreddit.md)) | **Minimum cut reached, 1 Dec.** Mon 30 Nov's post is made by the scheduler on the public subreddit; scores are on the board from 1 Dec, eight days before the deadline |
| C. Onboarding and Reddit features | Wed 2 – Fri 4 Dec | **Built by 28 Nov, ahead of its dates:** M15, M12 (the Nice and Easy tutorial stands in, owner 2026-11-28), M13, M14, M19 and the board page (section 2 says which of them have been seen on Reddit). Left: S2 (cheap now: the player exists) and S1 | A first-time tester gets the flock out on the first daily without being told anything |
| D. Polish | Sat 5 – Sun 6 Dec | M18 device matrix with the phone's frame rate by flock size (Spike D's other half); visual pass on splash and cards; M17 README and Devpost text; S8 video. S3 to S7 only if C finished early | Section 11 checklist is green |
| E. Freeze and submit | Mon 7 Dec | `pnpm reddit:upload` the final version; submit on Devpost a day early | Submitted |
| Buffer | Tue 8 Dec until 6:00 pm Pacific | Fixes only | — |
| Judging week | 9 – 16 Dec | Keep the daily post running; watch the logs; no risky changes | The game is up every day |

What the recalculation costs: the minimum cut is two days later (1 Dec, was 29 Nov), phase C loses a day and phase D loses a day. What pays for it: M12, M7 and S2 are far smaller than planned, M20 and both spikes need no more days, and S3 to S7 are no longer scheduled. There is no slack left before the freeze: a day spent on anything not in this table comes out of phase D.

**2026-11-27:** B1 ended a day early and B2's five steps were built the same day, so the building is about four days ahead of this table (B2 was to end on 1 Dec). The five were uploaded (version 0.0.60) and seen working on Reddit that same day (owner), so the slack is real. Phase C can start on Sat 28 Nov.

The fixes of each day (the pad, wording, the tutorial's popups) have been taking the whole day since 24 Nov. From here they need a ceiling, or phase B does not start: the daily loop first each day, fixes after. (Phase B was built on 27 Nov; the same ceiling holds for phase C.)

### Minimum cut (end of phase B2, 1 Dec)

Daily Pasture on the upright page (the only daily since the owner's decision of 2026-11-27; the first plan had Competition too), the real splash, a scheduled daily post, a verified or bounded daily board with one scored run then practice, streaks, and one result card. The README moves to phase D. As of 27 Nov every piece of it is built and seen working on the dev subreddit; it is reached when the scheduler posts on the public subreddit (M16).

### Cut order if a phase slips

S7 snoovatars → S6 weekly board → S5 rhythm and modifiers → S4 solvability check → S3 flair → S1 Journeys → S2 watch the best run → the board page (the splash and the result card then carry the board). Never cut: onboarding, the daily post, the board, both daily games, the result card.

## 10. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Phone and server floats differ, so honest runs replay to another score | **Happened** (Spike B, 2026-11-25), and answered: M20's retest matched | M5 on bounds (layer 3) with the leaders replayed; the maths from stdlib (M20) |
| Pasture at the top of its range: unreadable at 420 px, slow on a phone, over the replay limit, and a high bust rate on a one-run game | High | Spike D; the range stays (Q13), so: a run-length cap, bounds above a measured size, the weekly rhythm keeping most days in the lower half, the solvability check |
| The game is too hard for a cold first-time player | High if untreated | Guided run, soft fail, practice before the scored run, gentle Mondays; three people who have never seen it by 3 Dec |
| Game work keeps changing the sim under recorded runs (Q12: no freeze) | Certain, and faster than planned: `SIM_VERSION` went 2 → 3 → 4 → 5 on 25 and 26 Nov | Each day's meta pins its `simVersion`; a new sim version only starts with a new day; old days replay on their own version or are marked unreplayable. Watch-the-best-run only offers runs of the current version. From the first scored day (1 Dec) a version bump is uploaded only at the day's rollover, and each bump also costs the shipped tutorials, which must be recorded again |
| The daily loop keeps waiting behind the day's fixes | **Happened** (24 to 26 Nov); over on 27 Nov, when the loop was built | The same ceiling on fixes through phase C (section 9) |
| Every upload wipes `localStorage` | Certain | M15 (done): settings and flags come back from Redis. Records and the library's bests are still lost |
| 14 MB first load on mobile data | Medium | M9's loading screen is built (2026-11-27); left: measure on a phone off wifi; trim assets if over about ten seconds |
| Desktop Reddit and Android behave differently from the iPhone | Medium | M18 early in phase C, not at the end |
| Journeys events are dropped for an unpublished app | High | Instrument anyway; say so in the Devpost text; ask on Discord |
| A closed app never sends its run | Medium | Checkpoints every few seconds and on `visibilitychange`; an attempt with no checkpoint scores zero |
| The sound's source and licence | Low, one item open | Recorded 2026-11-28 (M19): every sound the game can play has its source and licence in `src/ui/credits.ts`, held by a test, and the bark that had none is out of the build. Open: which ElevenLabs plan the shepherd's voice was made on (commercial use needs a paid one); ask Jason, and make the voice again if it was the free plan |
| The handler's look and the name's nod to a BBC programme | Low while it stays a nod | Generic bathrobe, shades, beard; no film name, quotes, music or likeness anywhere |
| Fifteen days, one person, two games, and the special-sheep games still in motion | High | The minimum cut lands on day 7 of 15; the cut order is agreed above; the special-sheep games are not on Reddit (Q19), so work on them cannot hold the entry up |

## 11. Submission checklist

| # | Item | Done when |
|---|---|---|
| 1 | Registered for the hackathon on Devpost | Owner's account shows it |
| 2 | App uploaded, not published | `developers.reddit.com/apps/one-dude-and-his-dog` opens |
| 3 | Demo subreddit public, under 200 members | Opens in a private browser window |
| 4 | Demo post running the final build, pinned | Plays logged out and logged in, on phone and desktop |
| 5 | At least a week of daily posts with real scores | Boards are not empty |
| 6 | `reddit/app/README.md` | Describes the game and how to play, for a non-developer |
| 7 | Devpost text | Features, Reddit features used, what was built since 11 Nov; says plainly that the flock simulation predates the contest |
| 8 | Video under one minute, public | Feed → play → result → board, on a phone |
| 9 | Public repository link (optional) | Q7 |
| 10 | Developer feedback survey (optional, $200) | Submitted with specific notes from the port |
| 11 | Scheduler runs unattended | Three automatic posts in a row observed |
| 12 | Devvit Rules check | No merged actions, mute button, no inline scroll, no outside requests, no template leftovers |

## 12. Decisions

### Owner, 2026-11-18

| # | Question | Decision |
|---|---|---|
| Q1 | Which mode is the daily? | Two daily games: the competition course and the open pasture |
| Q1a | How do the two appear? | One post a day carrying both, each with its own board |
| Q2 | Enter as a port? | No. New game only |
| Q3 | Where does the Devvit project live? | Same repository, one copy of the physics (now `reddit/app`) |
| Q4 | Attempts per day | One scored run per game, then practice |
| Q4a | An abandoned or closed run | Counts as it stands |
| Q5 | Command set | The full pad |
| Q6, Q15, Q16 | Name | **One Dude and His Dog**: the game, the app (`one-dude-and-his-dog`) and the top rank |
| Q8 | Daily post time | About 13:00 UTC |
| Q9 | Sound | Yes, committed |
| Q10 | Bulls on the daily pasture | Yes, as the sim draws them |
| Q11 | The handler figure | A dude, generic: bathrobe, shades, long hair, beard, sandals |
| Q12 | Keep building game features before 8 Dec? | Yes, in parallel; versions are pinned per day |
| Q13 | Pasture flock range | 30–80 (confirmed 2026-11-23) |
| Q14 | What keeps a streak alive? | Separate streaks, one per game |

### Owner, 2026-11-23

| # | Question | Decision |
|---|---|---|
| Q13 | Shrink the Pasture flock range for the upright field? | **No. Keep 30–80** |
| Q18 | What the two dailies are called to players | **Competition and Pasture** |
| Q19 | The eight other games on Reddit | **Hidden on Reddit. Only Pasture and Competition** |
| Q7 | Public repository in the submission? | Still open; decide by 4 Dec |

### Owner, 2026-11-27

| # | Question | Decision |
|---|---|---|
| Q1 | Which mode is the daily? | **For now only Pasture.** Competition may be opened as a second daily later; it stays on Reddit's start menu as a game with a course of its own each time. This sets Q1 and Q1a of 2026-11-18 aside until then |
| Q13 | Pasture flock range | **50–80**, any whole number (was 30–80) |
| Q23 | Which date is Day 1? | **Fri 27 Nov 2026 (UTC).** Posts on the dev subreddit count from 1; the public subreddit's first post is the install's, Day #2 or #3 (owner 2026-11-27, M16), and the scheduler's first there is Day #4 on Mon 30 Nov |
| Q24 | How far the game uses the day's course before M10 | The start menu stays. The first Pasture game of a page load is the day's seed and flock; "play new" after it is a course of its own, as before |
| Q1 (again) | What Reddit opens into | **"reddit version should always go straight into pasture in all cases."** No start menu and no game selection on Reddit, on a first visit or a later one, before or after the day's run. Competition is not on Reddit for now (this changes the Q1 row above, which kept it on the start menu) |
| M10 | The day's run comes first | Until the day's Pasture run is finished: `+` is disabled, `?` (the recorded games and tutorial popup) is disabled and not available, greyed in place with the reason as title. Once it is finished: `+` is enabled, `new run` and `repeat last run` are never disabled, "so basically, after they play the daily, it works like it does today, until further changes". Only the first run of the daily game is recorded to the server |
| M10 | A first-ever visit | A popup that says new players are encouraged to watch a tutorial before playing for the first time: `yes, play tutorial` starts the Nice and Easy tutorial ("we will adjust this later"), `no, just play game` the day's game |
| M10 | Diagnostics with no start menu | The pad's home button shows only to the allow-list on Reddit and opens diagnostics directly |
| M10 | The end of `watch last run` | The run's result, shown still: no second count-up, nothing recorded again |
| M10 | The splash | It shows which day the post is, `Day #1 · Fri 27 Nov` |
| M10 | Ready? | "after the introductory tutorial, should they choose it, there should be a 'ready to play today's run?' popup before beginning today's play. the same popup should happen when playing the daily game each day". During the daily game the day and date (`Day #1 · Fri 27 Nov`) show in small blue text to the right of the clock |
| Q25 | What makes a post that carries the day, before M2 | The template's menu item and install trigger: every post they make carries today's course. Names and the title stay until M2 |
| Q21 | How M5 verifies a run | **Only the top scores: replay just the leaders; everything else stays on bounds.** And, in the owner's words: "with the permission that allows me to capture, i also want to be able to request verification of any specific game". **Settled when M5 started (owner, 2026-11-27):** the leaders are the first 10, each replayed as it arrives by a background job; a player on the diagnostics allow-list (`diagnosticsUsers`, the same permission that shows capture) asks from a `verify a run` row in the diagnostics popup: a username (blank is their own), the day, and the verdict shown there |
| Q17 | A run that reaches the 26 s stop | Stays unverified: listed on bounds with no tick, and the server logs that it ran out of time. The game sends no per-second fingerprints |
| M5 | The ceiling on a claimed score | None. Bounds are the shape checks and the time floor only; the leaders' replay is the guard on the score |
| M5 | The time floor | A won run is at least 10 seconds |
| M11 | What makes a day count for the streak | A run of that day with points, which is a run on the day's board. A bust or a run of nothing breaks the streak. A run closed mid-way counts as it stood |
| M11 | Until when a post counts | While it is the newest day's post: until the next day's post is made |
| M5 | What M5 delivers | Start, checkpoint and run; shape checks and bounds; a closed run counts as it stands; the page learns from the server that the attempt is spent; the leaders' replay; verify on request; the spike deleted |
| M2 | The daily post | Title `One Dude and His Dog · Day #4 · Mon 30 Nov`. Today's post is pinned and yesterday's unpinned. A post that was removed or is gone is replaced by the menu item, the scheduler and the install trigger alike, same day, same course. No stickied scores comment: it was to come with M13 and is cut with Comment my score (owner 2026-11-27) |

### Owner, 2026-11-27: M13 is Join the community only

| Question | Decision |
|---|---|
| Comment my score | Cut. No comment button, no `/api/comment`, no stickied "Scores for Day #N" comment. The risk of `runAs: 'USER'` comments posting as the app account goes with it |
| Where the Join button goes | The end overlay only, a button of its own under the result; not in the "you have played today's run" popup, not on the splash |
| On which results | Every finished run, the day's and free play's alike, until the player has joined |
| After joining | Never shown again. The server remembers the press; a member who joined elsewhere sees it once, presses, and it goes. On the result where it was pressed it reads `joined` and is off |

### Owner, 2026-11-28: the library's boards (M21)

| Question | Decision |
|---|---|
| An all-time board for the library's games? | **Yes, built now, before the freeze.** The time comes out of phase D |
| Which boards? | **One a game.** Scores on different courses are never compared; no overall ladder |
| How often may a player score? | **Once a day on each game**, the server's UTC day |
| Which score stands? | **The last one**, even when it is lower: a player who tries to climb can drop |
| A bust on the day's run? | **It replaces the score:** the player is off that board until another day's run |
| Where is it shown? | **In the library:** the place in each game's row, and a `board` button for that game's best ten |

Decided in the building, to be said if wrong: the run that stood is off the board from the new run's first input, not from its finish; a run closed mid-way counts as it stood at its last checkpoint; a `SIM_VERSION` bump empties every board with the recorded games.

### Settled by measurement, 2026-11-23

| Question | Answer |
|---|---|
| Does expanded mode rotate or go full screen? | No. The game has an upright page and field |
| Does the game's build run on Reddit unchanged? | Yes, on an iPhone in the Reddit app |

### Open

| # | Question | Options | Needed by |
|---|---|---|---|
| Q7 | Public repository in the submission? | Yes · no | 4 Dec |
| Q20 | Desktop Reddit: upright page or landscape page? | Upright everywhere on Reddit · landscape in the desktop modal | After the first desktop test |
| Q22 | A tutorial for each daily game | Record one gentle run per game on the upright field for the first visit · keep offering whichever recorded game is first in the list | 2 Dec |

## 13. Next things

Done, and seen on Reddit:

- 2026-11-27: `src/game/daily.ts` and M1 (section 2), playtested on the dev subreddit (owner, 2026-11-27): a post carries its day and two devices get the same Pasture. Fixed the same day: the day is asked for ahead of the game's assets, so a slow connection no longer gets a course of its own (`docs/decisions.md`). Not recorded: how long `/api/day` takes on the phone.
- 2026-11-27: M2 (section 2), uploaded and seen on the dev subreddit (owner, 2026-11-27): the scheduler makes the post at 13:00 UTC, it is pinned, and two devices open the same Pasture course with the same flock. B1's exit test is met.
- 2026-11-27: M10 (section 2), as the owner changed it that day, uploaded and seen on the dev subreddit (owner, 2026-11-27): Play goes straight into the day's Pasture, the splash names the day, and the buttons come back when the day's run is finished.

- 2026-11-27: M5 run submission (#92), M6 the day's board (#94), M11 streaks (#95), M8 the real splash (#96), M7 the result card's Reddit half (#97) and M15 settings and flags, uploaded as version 0.0.60 and seen on the dev subreddit (owner, 2026-11-27). B2 is built; the minimum cut waits only on M16.

Built and merged, not yet seen on Reddit (section 2 has each one's row):

- M13 join the community, M14 logged-out play (2026-11-27); M19 credits and licences, M12 the guided first run (2026-11-28).
- The board page (2026-11-28): the `leaderboard` entry point, opened by the splash's `full board`.

Next, in this order:

1. **Look at phase C's steps on a phone** in the dev subreddit. What is first tried there:
   - The board page: that `full board` on the inline splash opens a second expanded entry point, that the page may ask `/api/board?top=25`, that the rows scroll and the pinned row stays put in the Reddit app's web view.
   - M14: logged out, does the login prompt open from the game's page, and does the page come back logged in by itself or need a reload.
   - M13: the join, as the player; M12: the first visit's tutorial spends no attempt.
2. **Owner: the public demo subreddit (M16)**, by its runbook ([public-subreddit.md](public-subreddit.md)): the uploaded app installed by Sun 29 Nov 23:59 UTC, so that Day #4's post on Mon 30 Nov is the scheduler's own (the install's post, Day #2 or #3, stays). The app is uploaded, never published ([contest.md](contest.md)).
3. **The rest of phase C** (section 9): S2 watch the best run (`/api/replay` and a button; the board page's rows are where it would be tapped), then S1 Journeys.
4. **Phase D** (section 9).

Known and left:

- The day's game opened again after a bust says `Lost Tourist · 0 points`, not BUST: `/api/day` answers the score and not that it was a bust. It needs a server change (`docs/decisions.md`, M7).
- In a headless run of the preview the page showed a DEMO line and `exit demo` after A then F on the day's run (M7's builder, 2026-11-27). Not looked into.

Owner: register on Devpost. Issues #44 (Spike B) and #46 (recorded games) are closed.

## 14. The steps and what each depends on

Every step of the schedule (section 9), grouped by phase and read top to bottom. An arrow runs from a step to one that cannot start without it. The codes are the items of section 3.

```mermaid
flowchart TD
  subgraph A["A. Foundations and spikes · 23–25 Nov · over"]
    M0["M0 · Host config in place of the platform flag"]
    M3["M3 · Command recorder and simVersion"]
    M4["M4 · The sim on the server"]
    SB["Spike B · Phone run replayed on the server"]
    M20["M20 · The sim's maths from stdlib"]
    REC["Recorded games · replay, demo, tutorial (not planned)"]
    M7["M7 · Score and result card on the upright page (its Reddit half was built in B2)"]
  end
  subgraph B1["B1. The day · 26–28 Nov · over"]
    DAILY["src/game/daily.ts · Day number, seeds, presets"]
    M1["M1 · Daily course from the server"]
    M2["M2 · Scheduled daily post (on the public subreddit once M16 exists)"]
    M10["M10 · Reddit opens straight into the day's Pasture (done)"]
    REG["Owner · Register on Devpost"]
    M16["M16 · Owner · Public demo subreddit"]
  end
  subgraph B2["B2. The board · 29 Nov – 1 Dec · built 27 Nov, to be seen on Reddit"]
    M5["M5 · Run submission and verification"]
    M6["M6 · Boards"]
    M11["M11 · Streaks"]
    M8["M8 · The real splash"]
    SEEN["Upload · the five seen on Reddit"]
    CUT(["Minimum cut reached · 1 Dec"])
  end
  subgraph C["C. Onboarding and Reddit features · 2–4 Dec"]
    M15["M15 · Settings and seen-it flags in Redis"]
    M12["M12 · A guided first run (done: the tutorial)"]
    M13["M13 · Join the community"]
    M14["M14 · Logged-out play"]
    M9["M9 · A loading state"]
    M19["M19 · Clean-up"]
    M21["M21 · The library's boards (built 28 Nov)"]
    BOARD["The board page"]
    S2["S2 · Watch the best run (the player exists)"]
    S1["S1 · Devvit Journeys events"]
  end
  subgraph D["D. Polish · 5–6 Dec"]
    M18["M18 · Device matrix"]
    SD["Spike D · Frame rate on the phone by flock size (the server is measured)"]
    VIS["Visual pass on splash and cards"]
    M17["M17 · README and Devpost text"]
    S8["S8 · One-minute video"]
    S3["S3 · Rank flair (if early)"]
    S4["S4 · Solvability check (if early)"]
    S5["S5 · Weekly rhythm and daily modifier (if early)"]
    S6["S6 · Weekly and all-time boards (if early)"]
    S7["S7 · Snoovatars on the board (if early)"]
  end
  subgraph E["E. Freeze and submit · 7–8 Dec"]
    UP["Upload the final version"]
    SUB["Submit on Devpost"]
    BUF["Buffer · fixes only until 8 Dec, 6:00 pm Pacific"]
  end
  subgraph J["Judging week · 9–16 Dec"]
    RUN["Keep the daily post running"]
  end

  M0 --> M1
  M0 --> M5
  M0 --> M7
  M0 --> M10
  M0 --> M15
  M3 --> M4
  M3 --> REC
  REC --> M12
  REC --> S2
  SD --> M18
  M3 --> DAILY
  M4 --> SB
  DAILY --> M10
  DAILY --> M1
  M4 --> M1
  M1 --> M2
  M1 --> M5
  SB --> M5
  SB --> M20
  M20 --> S2
  M5 --> M6
  M5 --> M11
  M6 --> M8
  M11 --> M8
  M5 --> SEEN
  M6 --> SEEN
  M11 --> SEEN
  M7 --> SEEN
  M8 --> SEEN
  SEEN --> CUT
  M16 --> CUT
  M2 --> CUT
  M7 --> CUT
  M8 --> CUT
  M10 --> CUT
  M7 --> M12
  M15 --> M12
  M7 --> M13
  M2 --> M13
  M5 --> M13
  M5 --> M14
  M6 --> BOARD
  M7 --> S1
  M5 --> S2
  BOARD --> S2
  M6 --> S3
  DAILY --> S4
  CUT --> M18
  M8 --> VIS
  BOARD --> VIS
  VIS --> S8
  M1 --> S5
  M6 --> S6
  BOARD --> S7
  M18 --> UP
  VIS --> UP
  M19 --> UP
  M12 --> UP
  M17 --> SUB
  S8 --> SUB
  REG --> SUB
  UP --> SUB
  SUB --> BUF
  BUF --> RUN

  classDef done fill:#cfe8cf,stroke:#3a7a3a,color:#123;
  class M0,M3,M4,SB,M20,REC,DAILY,M1,M2,M10,M5,M6,M11,M7,M8,M9,M19,BOARD done;
```

Green is done, which for M5, M6, M11, M7, M8 and M9 means built and merged: seeing them on Reddit is the step `Upload`. M16 is not green: its runbook is written, the subreddit is not made. M2 no longer waits on M16 (it runs on the dev subreddit); the minimum cut does. M17 and M19 depend on nothing and can be done at any point in their phase.
