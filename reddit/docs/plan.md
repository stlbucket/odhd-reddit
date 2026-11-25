# Plan: One Dude and His Dog as a Reddit daily game

Trued up 2026-11-23 (first written 2026-11-18). Goal: the Devvit Web app in [../app/](../app/), running in a public demo post, submitted to Reddit's Game of the Day Hackathon before **Tuesday 8 December 2026, 6:00 pm Pacific** (15 days out), aimed at **Best Daily Game ($15,000)**, entered as a new game and not flagged as a port. The contest facts are in [contest.md](contest.md) and the platform facts in [platform-notes.md](platform-notes.md).

What changed since the first version: the game was rewritten in TypeScript in this repo (`src/`), it already runs in a Reddit post, and a phone test settled the layout question. The Reddit side itself (server, daily loop, boards) is still the wizard's template. This version says what exists, what is left, and in what order.

## 1. The pitch

Two sheepdog games a day, in one post. **Competition**: eight sheep, four to six numbered gates in order, then the pen, about a minute. **Pasture**: a scattered flock on an open field with trees, rocks and the odd bull, to be gathered and penned. Every player gets the same two fields. You work one dog with spoken commands, the sheep behave like sheep, and you get **one scored run at each per day**; after that it is practice. Your score, your rank and the day's best run (replayable, command for command) go on that game's board in the day's post.

Players see the game's own names, **Competition** and **Pasture** (Q18); the first plan's "The Trial" and "The Gather" are dropped. Reddit shows only these two games (Q19).

## 2. Where things stand (2026-11-23)

### Done

| Thing | State |
|---|---|
| The game | TypeScript, three.js, in `src/`. The sim (`src/game/sim/`) and the session (`src/game/session.ts`: params, sim, fixed-step loop) are DOM-free, so a server can run them |
| The Devvit app | `reddit/app`, app name `one-dude-and-his-dog`, Devvit 0.15.4, dev subreddit `r/one_dude_and_his__dev`. Entry points `default` (splash), `game`, `probe`. `pnpm reddit:playtest` and `pnpm reddit:upload` build and ship it |
| The game on Reddit | The `game` entry hands the web view to the same `dist/` as the website; the copy step adds Reddit's host config to it (M0). It loads and plays on an iPhone in the Reddit app (WebGL, decoders, 14 MB of assets) |
| Layout (was Spike C) | Expanded mode is upright, 420 × 672 px on the test phone, cannot turn or go full screen. The game has an upright page: a 790 × 850 field seen from above, the command pad under it, an icon bar at the foot (`docs/decisions.md` 2026-11-23) |
| Controls and help | Two command pads, a controls popup that animates every button on a small real sim, a welcome popup, a sheep guide |
| Demo handler | `src/game/sim/auto.ts`, plays by pad commands only |
| Sound | Jason's prototype sound, ported (spoken commands, bleats, chewing, panting), with a mute button and volumes |
| Golden replay test | `src/game/sim/replay.test.ts`: the same seed and commands give the same run, bit for bit, in Node |
| Command recorder and `simVersion` (M3) | `Session` records every input that changes a run with the tick it landed on: pad commands as the sim takes them, the special buttons (`nip`, `takeThis`, `turn`, `leaveIt`, `takeThese`, `getIn`, `leaveThese`), the F key's end of the run, and the demo handler's presses. `session.runLog()` gives the log; `replayRun` in `src/game/runlog.ts` plays it on a fresh session and reads the score; `SIM_VERSION` (2 since the maths moved to stdlib, M20) is stamped into every log and guarded by a fingerprint test. Only a run begun on a new sim replays (`fresh`): one begun with restart or "new" is refused, so M5 and M10 must begin the scored run with a page load, `reset` or `setMode` |
| Host config (M0) | The game no longer asks whether it is on Reddit. It reads a `Host` (`src/ui/host.ts`: `modes`, `upright`, `pad`, `fullscreen`, `install`) whose defaults are the website's, so the build on function-bucket.com runs with no config and no server. Reddit's config is `reddit/app/src/host/`, built to `host.js` and added to the copied page by `copy-game.sh`. `?platform=reddit` is gone; `pnpm reddit:preview` shows Reddit's page locally. No function is declared yet: each server call is added to the host by the step that first needs it |
| The sim on the server (M4) | `reddit/app`'s server bundle is built from the game's own `src/game/runlog.ts` (one import, in `reddit/app/src/server/core/sim.ts`; no copy), 239 KB more and nothing from the browser. A throwaway endpoint for Spike B, `POST /api/spike/replay`, replays a posted run log and logs and returns the claimed score, the replayed score, whether they match, the time and a fingerprint of where everything ended; it refuses logs over 20,000 ticks. `pnpm reddit:check` runs the app's type check, lint, build and a replay of the two recorded runs through the bundled route. In Node on a Mac: Competition (4,443 ticks) 0.26 s, Pasture at 80 sheep 0.86 ms a tick (`docs/decisions.md` 2026-11-24). M5 deletes the endpoint |
| Float determinism (Spike B) | **Answered 2026-11-25: they do not agree.** A Competition run on the iPhone in the Reddit app (11,622 ticks) replayed on Reddit's server to another end: 12,063 points and 8 penned on the phone, 900 and 0 on the server, parting after tick 1,500. The phone's own replay of the log matched its game, so the recorder is sound; the two engines round `sin`, `cos`, `tan`, `asin`, `atan2`, `hypot`, `pow` and `log` differently. The server took 0.18 ms a tick, about three times the Mac. Results in [spike-b-playtest.md](spike-b-playtest.md), the decision in `docs/decisions.md` 2026-11-25: M5 on bounds, M20 beside it. The sender, the box on the page and `POST /api/spike/replay` stay until M20's phone test is done |
| The sim's maths from stdlib (M20) | **Built, on Spike B's branch (pull request #45), and the phone retest matched (2026-11-25):** a Pasture run of 80 sheep and 5,754 ticks on the iPhone replayed on Reddit's server to the same score, the same fingerprint and 95 of 95 checkpoints, in 7.7 s (1.338 ms a tick). The code a replay runs takes `sin`, `cos`, `asin`, `atan2`, `pow` and `log` from stdlib and `hypot` from `sqrt`, through `src/core/dmath.ts`; eslint forbids it the engine's own; `SIM_VERSION` is 2 and the fixtures are recorded again. At the desk Node, Chrome, JavaScriptCore and a Linux Chrome now give the same bits, and a commanded Competition run and an 80-sheep Pasture run played in the Linux Chrome replay in Node in full. +28 KB in the game and in the server bundle; replays are no slower (Competition 0.034 ms a tick, Pasture at 80 sheep 0.72, on the Mac). The retest is in Pasture, where the limit is the server's time: it stops at 20 s and answers for what it reached ([spike-b-playtest.md](spike-b-playtest.md), `docs/decisions.md` 2026-11-25) |
| Eight more games | Sheep Jerky, Standoff City, Gold Rush, The Nursery, Black Sheep Row, Skittish Flats, Bell Town (unfinished), Assault (not playable). Not in the first plan. **Hidden on Reddit** (Q19); they stay on the website |

### Not done

| Thing | State today |
|---|---|
| Server | The template's counter (`/api/init`, `/increment`, `/decrement`), an example form, a "create a new post" menu item, an install trigger that makes a bare post. No Redis keys of ours, no scheduler, no post data. It can replay a run (M4) but stores nothing |
| Daily course | `dailySeed()` in `src/ui/format.ts` still reads the device's date, and the daily mode has had no button since 20 Nov |
| Score on the upright page | The score block, banners, stress bar, command flash, demo and controls buttons are all hidden on Reddit. A player there sees no score and no end card |
| Splash | A placeholder: an emoji, the name, Play, a diagnostics link |
| Pasture cost (Spike D) | Not measured: frame time on a phone and replay time on the server by flock size |
| Other devices | Android app, mobile web and desktop Reddit are untested. Sound inside the Reddit app is unconfirmed |
| Submission pieces | No `README.md` in `reddit/app`, no public demo subreddit (the dev one is private), no Journeys package, Devpost registration not recorded here |

## 3. What is left, by answer to "what else?"

The two things named, daily games and the leaderboard, need more than themselves to exist. Everything left, in three tiers:

### Must (the entry does not qualify or reads as broken without it)

| # | Item | Why it is not optional |
|---|---|---|
| M0 | **Host config in place of the platform flag**: the game reads a `Host`; the website's build has no config and no server; Reddit supplies a config that can hold the functions the game calls for server work | One `dist/` goes to both places. Every server call of M1, M5 and M15 would otherwise be another "am I on Reddit?" in the game, and one the website could reach by mistake |
| M1 | **Daily course from the server**: day number, a seed per game, the course preset, written into the post's data | Everyone must get the same two fields, and not from the phone's clock |
| M2 | **Scheduled daily post**, an install trigger that makes the first one, a moderator "post today's now" menu item | The post is the daily content. It must run unattended through 16 Dec |
| M3 | **Command recorder and `simVersion`** in the session | The board, the replay check, checkpoints and "watch the best run" all rest on it |
| M4 | **The sim on the server**: `reddit/app`'s server bundle imports `src/game/` | One copy of the physics (Q3). `reddit/app` is its own npm package, so the import path and build need settling first |
| M5 | **Run submission, on bounds**: `/api/start`, `/api/checkpoint`, `/api/run`. The server stores the run's log and lists the claimed score as unverified when it is inside the course's bounds (section 7, layer 3); it does not replay on submission (Spike B) | One scored run per game per day (Q4), a closed run counts as it stands (Q4a), and the log is kept so a replay can verify it once M20 lands |
| M6 | **Boards**: today per game, shown on the splash, the result card and a board page | The leaderboard |
| M7 | **Score and result card on the upright page** | Hidden today. The first plan assumed the prototype's score UI; the upright page needs its own compact one, and one end card with separate buttons |
| M8 | **The real splash**: name, day and date, a card per game (Play, or your score and Practice), streak, today's leader, attribution. No three.js, under a second | The organisers list exactly these for a start screen; inline rules require the speed |
| M9 | **A loading state** between Play and the pasture | 14 MB of assets on a phone connection is a blank wait today |
| M10 | **The start menu goes on Reddit**: the splash picks the game, the page opens straight into it with the day's seed, and no other game can be reached there, by menu or by `?mode=` (Q19) | Today Play lands on the website's ten-game menu |
| M11 | **Streaks**, one per game (Q14), day taken from the post | Named in the brief |
| M12 | **A guided first run** before a new player's first scored run | One scored run a day is unforgiving, and the judges arrive cold. The controls popup and the demo handler are the raw material |
| M13 | **Comment my score** and **Join the community**, as separate buttons on the result card | Named in the brief; never merged with play |
| M14 | **Logged-out play** as practice, with "log in to put this on the board" | Platform guide asks for it; judges may open the post logged out |
| M15 | **Settings and "seen it" flags in Redis** (welcome seen, guided run done, pad choice, volumes) | `localStorage` is wiped by every new app version, so each upload would show every player the welcome again |
| M16 | **A public demo subreddit** under 200 members, the uploaded app installed, daily posts from 30 Nov | Required; and the boards must not be empty when a judge arrives |
| M17 | **`README.md` in `reddit/app`** for non-developers, the Devpost text, the survey | Required by the rules |
| M18 | **Device matrix**: iPhone app, Android app, mobile web, desktop Reddit, logged out, a non-moderator account | Desktop Reddit opens a modal, not a phone-shaped view; whether it gets the upright or the landscape page is undecided and untested |
| M19 | **Clean-up**: remove the example form and the template counter, hide the diagnostics link from players, licence and credits for every sound and AI-made asset shown in the game | Polish criterion; contest requires owned or licensed assets |
| M20 | **The sim's maths from stdlib**: `@stdlib/math-base-special-*` in place of the engine's `Math.sin`, `cos`, `atan2`, `asin`, `hypot`, `pow` and `log` in the sim, a lint rule against the engine's own, `SIM_VERSION` 2, fixtures recorded again, then Spike B's phone test once more. **Built** with Spike B, on its branch (section 2); what is left is the phone retest, in Pasture, and the merge after it | An iPhone's run does not replay on the server (Spike B). Without it no score can be verified, and "watch the best run" (S2) shows another run on another device. Must to try; if the retest still mismatches, the board stays on bounds |

### Should (raises the score, in this order)

| # | Item |
|---|---|
| S1 | Devvit Journeys events (`App.Ready`, `Journey.Start`, `Progress` per gate or share penned, `End` with win and score). Instrumented even if events are dropped before review |
| S2 | Watch the best run, from the stored command log |
| S3 | Rank flair in the subreddit (Farmhand to One Dude and His Dog) |
| S4 | Solvability check: the demo handler runs each candidate seed; one it cannot finish in a time budget is skipped |
| S5 | Weekly rhythm (gentle Monday, hard Saturday) and a daily modifier shown on the splash |
| S6 | Weekly and all-time boards |
| S7 | Snoovatars on the board |
| S8 | A one-minute video on a phone: feed, play, result, board |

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
| 3. Result | Same screen, one card | Score, rank, stars, time, place on today's board, streak, and separate buttons: **Practice** (or **Play the other game** if its scored run is unused), **Watch the best run**, **Comment my score**, **Join the community** |
| 4. Board | Entry point `leaderboard`, also from the splash | A tab per game; today first, then week and all time when they exist; the player's own row pinned; tap a row to watch that run |

## 5. Architecture

| Path | Contents |
|---|---|
| `src/game/sim/`, `src/game/session.ts`, `src/game/modes.ts` | The one copy of the physics, used by the web client and by the Reddit server |
| `src/game/runlog.ts` | The run-log format, `SIM_VERSION` and `replayRun` (M3). `Session` only records. Pure, tested in Node |
| `src/game/daily.ts` (new) | Day number ↔ UTC date ↔ seed per game; the course preset for a day. Pure, tested in Node |
| `src/ui/` | The upright page gains the score line, the result card and the guided run; it calls the server only through the host (`src/ui/host.ts`, M0): each call is a function on the `Host` whose default, the website's, does nothing |
| `reddit/app/src/host/` | Reddit's host config: its values (two games, always upright, the arcade pad) and the functions that talk to `/api/*`. Built to `host.js` and loaded ahead of the game's script |
| `reddit/app/src/client/splash.*` | The inline splash (entry `default`), plain DOM |
| `reddit/app/src/client/leaderboard.*` | The board page |
| `reddit/app/src/server/` | The endpoints below; imports the game code above |
| `reddit/app/devvit.json` | Entry points, permissions (redis, reddit with `asUser`, journeys), one scheduler task, menu items, install trigger |
| `reddit/app/README.md` | Player-facing description and how to play |

The server replays through `Session`, not the bare sim, with the upright field: `modeParams(mode, seed, true)`. A seed lays a different course on Reddit than on the website, so the two never share records.

### Server endpoints

| Endpoint | Caller | Does |
|---|---|---|
| `GET /api/init` | splash, game | Day number; per game its seed, preset and whether the player's scored run is unused, in progress or spent; the player's name, streaks, today's scores; today's top three; logged in or not; the player's saved settings and flags |
| `POST /api/start` | game, at the first command of a scored run | Spends the player's one scored attempt at `{ day, game }`. Refused if already spent; the client then runs as practice |
| `POST /api/checkpoint` | game, every few seconds and on `visibilitychange` | Stores the command log so far |
| `POST /api/run` | game, at the result card | Receives `{ day, game }` and the run log of `src/game/runlog.ts` (`simVersion`, `inputs: [[tick, kind, …]…]`, `ticks`, `claimed`); validates (section 7); writes the board and streak if this is the scored run; returns rank and place |
| `GET /api/board?game=…&scope=day|week|all&day=N` | board page, result card | Top N plus the caller's row |
| `GET /api/replay?day=N&game=…&user=…` | game | The stored log of that run |
| `POST /api/settings` | game | Saves settings and "seen it" flags |
| `POST /api/comment` | result card | Posts the score as the user, as a reply to the day's stickied comment |
| `POST /api/subscribe` | result card | Subscribes the user to the subreddit |
| `POST /internal/scheduler/daily` | cron | Creates the day's post, stickies the scores comment, closes yesterday's board, awards flair |
| `POST /internal/triggers/on-app-install` | install | Creates the first day's post |
| `POST /internal/menu/new-day` | moderator menu | "Post today's now", for the demo subreddit and for recovery |

### Redis keys (per subreddit installation)

| Key | Type | Holds |
|---|---|---|
| `day:{N}:meta` | hash | postId, sticky comment id, `simVersion`, per game its seed and preset |
| `day:{N}:{game}:board` | sorted set | member userId, score = points (ties broken by time, in the fraction) |
| `day:{N}:{game}:run:{userId}` | string (JSON) | The scored run: state (`started`, `finished`, `abandoned`), its log and summary, capped in size |
| `week:{isoWeek}:board`, `all:board` | sorted sets | Sums, when S6 lands |
| `user:{userId}` | hash | username, rank title, totals, settings and flags |
| `streak:{game}:{userId}:{year}` | bitfield | One bit per day |

Old `day:{N}:*:run:*` keys expire after a few weeks; a command log is a few hundred bytes.

## 6. The daily course

| Decision | Plan |
|---|---|
| One pair of courses for everyone | Day number N = whole UTC days since launch day. Each game's seed = a fixed hash of N and the game. The server writes it into the post's data (`{ day, competition: { seed }, pasture: { seed, sheep } }`), so the client needs no clock |
| The post | One post a day carrying both games (Q1a), created at about 13:00 UTC (Q8), with a stickied "Scores for Day #N" comment. Old posts stay playable but score only on their own day's board and never count toward a streak |
| Attempts | One scored run per game per day, then practice (Q4). The attempt is spent at the first command; a run closed mid-way counts as it stands (Q4a) |
| Pasture flock size | Varies by day, range **30–80** (Q13, confirmed 2026-11-23). The upright field is smaller than the prototype's (790 × 850 against 1120 × 720) and 420 px wide on a phone, so Spike D measures the top of the range for frame rate and replay time; a flock the server cannot replay in time is scored by bounds (section 7), it is not made smaller |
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

The server replays every submitted run, because the sim is deterministic and DOM-free.

| Layer | What it checks | Cost |
|---|---|---|
| 1. Shape | The day is the post's day, `simVersion` matches, the log is sorted, every input is one the pad can send, tick count under a hard cap, small payload | Trivial |
| 2. Replay | Build the session from the server's seed and preset, step it `ticks` times applying each input at its tick, read the score. The server's total goes on the board; the client's claim is only compared | Competition (8 sheep, about 5,000 ticks): well under a second. Pasture: cost grows roughly with the square of the flock; the old sim cost about 2.5 ms a tick at 80 sheep, so a four-minute run was about 36 s, over the 30 s request limit. To be re-measured on the TypeScript sim (Spike D) |
| 3. Bounds | If replay disagrees or cannot run, accept the run only at or below the course's reference maximum and at or above a time floor, marked "unverified": shown without a tick, never first place | Trivial |
| 4. One attempt | `/api/start` is the only way to open a scored run, once per user per game per day; a `/api/run` with no open attempt is practice | Trivial |

Two spikes decide how much of layer 2 survives, and they come first this week:

| Spike | Question | If the answer is bad |
|---|---|---|
| B | Does a run recorded on an iPhone (JavaScriptCore) replay to the same score in Node (V8)? | Layer 3 for every run, or deterministic replacements for the few transcendental calls, checked against the golden replay |
| D | How long does a Pasture replay take by flock size, and what frame rate does a phone hold? | The flock range stays 30–80 (Q13). In order: a faster neighbour search if it keeps the golden replay intact, a run-length cap against par, layer 3 above a measured size. Sliced replay across requests is the last resort (Q17) |

**Spike B's answer (2026-11-25): an iPhone's run does not replay to the same end on Reddit's server.** So the board opens on layer 3 for every run (M5), with the log stored. M20 puts the sim's maths on stdlib (built, waiting on the phone retest); if the phone test then matches, layer 2 is switched on, as a background job over the stored logs of the top scores, not on submission. Reddit's server is about three times slower than the Mac (0.18 ms a tick in Competition), so a big Pasture replay is likely over 30 s whatever the maths (Spike D). **The retest matched (2026-11-25):** on stdlib an iPhone's Pasture run of 80 sheep replays on Reddit's server bit for bit, at 1.338 ms a tick, so layer 2 is possible again; a three-minute run would take about 14.5 s. How M5 uses it is to be decided (`docs/decisions.md`).

## 8. Onboarding

| Element | Plan |
|---|---|
| Guided first run (M12) | A fixed two-gate course with four sheep, before the first daily. Three prompts, one at a time, each waiting for the player to do the thing: hold Walk On, tap Away, Lie Down. Skippable, never shown again (stored in Redis) |
| The pad teaches itself | The controls popup's animations already exist; on Reddit they are reachable from a help button, never a wall of text before play |
| Watch him work | A help button hands the dog to the demo handler for ten seconds, then hands back. A run it touched is not scored |
| Fail softly | A bust still gives a score and a result card with a one-line cause, and Practice |
| Plain words | "Circle left / circle right" beside "come by / away" |

## 9. Schedule

| Phase | Dates | Work | Exit test |
|---|---|---|---|
| A. Foundations and spikes | Mon 23 – Wed 25 Nov | M0 host config; M3 recorder and `simVersion`; M4 the sim in the server bundle; **Spike B and Spike D**; `src/game/daily.ts`; M7 score line and result card on the upright page; M10 the page opens straight into a game. Owner: Devpost registration, the public subreddit (M16) | A run played on the phone is replayed on the server and the two scores are compared in the log |
| B. Daily loop and board | Thu 26 – Sun 29 Nov | M1, M2, M5, M6, M8, M9, M11, M15; Pasture as the second daily; M19 clean-up | **Minimum cut reached.** Mon 30 Nov's post is made by the scheduler, so the subreddit has nine days of history by the deadline |
| C. Onboarding and Reddit features | Mon 30 Nov – Thu 3 Dec | M12, M13, M14, the board page; then S1, S2, S3, S4 in that order | A first-time tester pens the flock on the first daily without being told anything |
| D. Polish | Fri 4 – Sun 6 Dec | M18 device matrix, visual pass on splash and cards, M17 README and Devpost text, S8 video; S5–S7 only if C finished early | Section 11 checklist is green |
| E. Freeze and submit | Mon 7 Dec | `pnpm reddit:upload` the final version; submit on Devpost a day early | Submitted |
| Buffer | Tue 8 Dec until 6:00 pm Pacific | Fixes only | — |
| Judging week | 9 – 16 Dec | Keep the daily post running; watch the logs; no risky changes | The game is up every day |

### Minimum cut (end of phase B, 29 Nov)

Daily Competition on the upright page, the real splash, a scheduled daily post, a verified or bounded daily board with one scored run then practice, streaks, one result card, and the README. Pasture is due in the same phase; if it slips it lands at the start of phase C, ahead of every Should item.

### Cut order if a phase slips

S7 snoovatars → S6 weekly board → S5 rhythm and modifiers → S3 flair → S2 watch the best run. Never cut: onboarding, the daily post, the board, both daily games, the result card.

## 10. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Phone and server floats differ, so honest runs replay to another score | **Happened** (Spike B, 2026-11-25) | M5 on bounds (layer 3); M20 the maths from stdlib, then the phone test again |
| Pasture at the top of its range: unreadable at 420 px, slow on a phone, over the replay limit, and a high bust rate on a one-run game | High | Spike D; the range stays (Q13), so: a run-length cap, bounds above a measured size, the weekly rhythm keeping most days in the lower half, the solvability check |
| The game is too hard for a cold first-time player | High if untreated | Guided run, soft fail, practice before the scored run, gentle Mondays; three people who have never seen it by 3 Dec |
| Game work keeps changing the sim under recorded runs (Q12: no freeze) | Certain | Each day's meta pins its `simVersion`; a new sim version only starts with a new day; old days replay on their own version or are marked unreplayable. Watch-the-best-run only offers runs of the current version |
| Every upload wipes `localStorage` | Certain | M15 |
| 14 MB first load on mobile data | Medium | M9 loading state; measure on a phone off wifi; trim assets if over about ten seconds |
| Desktop Reddit and Android behave differently from the iPhone | Medium | M18 early in phase C, not at the end |
| `runAs: 'USER'` comments post as the app account for everyone but the owner on an unapproved version | Certain | Word the app-authored score line so it still reads well ("u/name: Shepherd · ★★ · 1:12"); say so in the README |
| Journeys events are dropped for an unpublished app | High | Instrument anyway; say so in the Devpost text; ask on Discord |
| A closed app never sends its run | Medium | Checkpoints every few seconds and on `visibilitychange`; an attempt with no checkpoint scores zero |
| The sound's source and licence | Unknown | Record who made each file and under what terms before 30 Nov; replace anything that cannot be cleared |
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

### Settled by measurement, 2026-11-23

| Question | Answer |
|---|---|
| Does expanded mode rotate or go full screen? | No. The game has an upright page and field |
| Does the game's build run on Reddit unchanged? | Yes, on an iPhone in the Reddit app |

### Open

| # | Question | Options | Needed by |
|---|---|---|---|
| Q7 | Public repository in the submission? | Yes · no | 4 Dec |
| Q17 | How a big Pasture flock is verified | Faster neighbour search · run-length cap · bounds above a measured size · sliced replay | Spike D, 25 Nov |
| Q20 | Desktop Reddit: upright page or landscape page? | Upright everywhere on Reddit · landscape in the desktop modal | After the first desktop test |

## 13. Next three things

- Decide how M5 verifies now that the retest matched (`docs/decisions.md` 2026-11-25): replay on submission or in a one-off scheduler job, every run or the top scores, and the time cap for Pasture. Then merge pull request #45.
- `src/game/daily.ts`, then M1: M5 (run submission, on bounds) waits on both.
- Time a Pasture replay in Node at 30, 50 and 80 sheep on the upright field, and watch the frame rate on the phone at the same sizes (Spike D).
- Owner: register on Devpost and create the public demo subreddit.

## 14. The steps and what each depends on

Every step of the schedule (section 9), grouped by phase and read top to bottom. An arrow runs from a step to one that cannot start without it. The codes are the items of section 3.

```mermaid
flowchart TD
  subgraph A["A. Foundations and spikes · 23–25 Nov"]
    M0["M0 · Host config in place of the platform flag"]
    M3["M3 · Command recorder and simVersion"]
    M4["M4 · The sim on the server"]
    SB["Spike B · Phone run replayed on the server"]
    SD["Spike D · Pasture replay time and frame rate"]
    M20["M20 · The sim's maths from stdlib (built), phone test again"]
    DAILY["src/game/daily.ts · Day number, seeds, presets"]
    M7["M7 · Score and result card on the upright page"]
    M10["M10 · The page opens straight into a game"]
    REG["Owner · Register on Devpost"]
    M16["M16 · Owner · Public demo subreddit"]
  end
  subgraph B["B. Daily loop and board · 26–29 Nov"]
    M1["M1 · Daily course from the server"]
    M2["M2 · Scheduled daily post"]
    M5["M5 · Run submission and verification"]
    M6["M6 · Boards"]
    M11["M11 · Streaks"]
    M8["M8 · The real splash"]
    M9["M9 · A loading state"]
    M15["M15 · Settings and seen-it flags in Redis"]
    PAST["Pasture as the second daily"]
    M19["M19 · Clean-up"]
    CUT(["Minimum cut reached"])
  end
  subgraph C["C. Onboarding and Reddit features · 30 Nov – 3 Dec"]
    M12["M12 · A guided first run"]
    M13["M13 · Comment my score and Join the community"]
    M14["M14 · Logged-out play"]
    BOARD["The board page"]
    S1["S1 · Devvit Journeys events"]
    S2["S2 · Watch the best run"]
    S3["S3 · Rank flair"]
    S4["S4 · Solvability check"]
  end
  subgraph D["D. Polish · 4–6 Dec"]
    M18["M18 · Device matrix"]
    VIS["Visual pass on splash and cards"]
    M17["M17 · README and Devpost text"]
    S8["S8 · One-minute video"]
    S5["S5 · Weekly rhythm and daily modifier"]
    S6["S6 · Weekly and all-time boards"]
    S7["S7 · Snoovatars on the board"]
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
  M3 --> SD
  M3 --> DAILY
  M4 --> SB
  DAILY --> M10
  DAILY --> M1
  M4 --> M1
  M1 --> M2
  M16 --> M2
  M1 --> M5
  SB --> M5
  SB --> M20
  M20 --> S2
  SD --> M5
  M5 --> M6
  M5 --> M11
  M6 --> M8
  M11 --> M8
  SD --> PAST
  M6 --> PAST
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
  PAST --> M18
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
```

M0, M9, M17 and M19 depend on nothing and can be done at any point in their phase.
