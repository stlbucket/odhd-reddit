# Sheep: Decision log

Short, append-only records of decisions, newest first. One entry per decision.
Agents: add an entry whenever you make a choice a teammate might otherwise undo.

## 2026-11-24: The host config takes the place of the platform flag
- Context: step M0 of `reddit/docs/plan.md` (issue #41). The game asked "am I on Reddit?" in seven places, from `?platform=reddit` or a `devvit.net` host name, and the first server calls were about to be added the same way. Kevin: the standalone game on function-bucket.com must keep running with no config and no server, and Reddit should supply a config that can hold the functions the game calls for server work.
- Decision (Kevin): the game reads a `Host` (`src/ui/host.ts`). With no config it is the website's: every game, upright only on a phone held upright, the player's pad, tap for full screen, the install button. The entries are `modes`, `upright: 'auto' | 'always'`, `pad: PadId | null`, `fullscreen`, `install`. It declares no function yet: the step that first needs a server call adds it (M1 onward), with a default that does nothing.
- Decision (Kevin): `?platform=reddit` and `?platform=web` are gone, and so is the host-name test. Reddit's page is seen locally with `pnpm reddit:preview`, which builds, copies and serves `reddit/app/public/game/`.
- Decision (Claude, shown to Kevin): Reddit's config is TypeScript in `reddit/app/src/host/`, built to one plain script (`host.js`, `reddit/app/tools/vite.host.config.ts`) by `copy-game.sh`, which adds it to the copied `index.html` ahead of the game's script and fails the copy if it is not there. It sets `window.__sheepHost`; the game lays it over the defaults at start-up and ignores, with a `[host]` warning, an entry it does not know or cannot use. The CSS classes are named for what they do (`html.no-install`, `html.fixed-pad`); `html.reddit` is gone. `REDDIT_MODES` left `src/game/modes.ts` for that config.
- Decision (Claude, shown to Kevin): `reddit/app`'s `tsc --build` refuses any import from the repo's `src/`, so `reddit/app/src/host/` is type-checked by the repo's `pnpm typecheck` (`tsconfig.json` includes it) and linted by `reddit/app`'s eslint against that same tsconfig. Its test is `tests/reddit-host.test.ts`, in the game's Vitest.
- Rule: the website's build runs with no config and no server. A call to a server goes only through the host. `src/` imports no Devvit package and never tests for Reddit. `src/ui/host.test.ts` fails if any of that stops being true.
- Consequences: `pnpm reddit:copy` now needs `npm ci` to have run in `reddit/app` (it builds `host.js` with that package's vite). The website can no longer be asked to show Reddit's page; a phone held upright still gets the upright page there, with all ten games. This entry replaces the "picked at start (`src/ui/platform.ts`)" part of 2026-11-23's upright-page decision.

## 2026-11-24: The Reddit server runs the game's own sim (M4)
- Context: step M4 of `reddit/docs/plan.md` (issue #40). The server is to replay a run and compute the score itself, from the same files the web client is built from (Q3). `reddit/app` is its own npm package outside the pnpm install.
- Decision (Claude, Kevin did not object): the server reaches the game through one module, `reddit/app/src/server/core/sim.ts`, which holds the single relative import of `src/game/runlog.ts` and re-exports `replayRun`, `replayFingerprint`, `SIM_VERSION` and the log types. Every other server file imports the game from there. `vite build` bundles it with no alias and no copy step.
- Decision (Claude, Kevin did not object): the server's tsconfig (`reddit/app/tools/tsconfig.server.json`) is a plain no-emit project, no longer `composite` and no longer in `reddit/app/tsconfig.json`'s references, because a composite project refuses files outside its own folder. `test:types` is `tsc --build && tsc -p tools/tsconfig.server.json`; the game files are checked by following the imports. `noUnusedParameters` is off for that project only: game code is judged by the root's rules (one parameter in `sim/flock.ts` is unused), and no sim file was edited.
- Decision (Kevin): the endpoint is a throwaway for Spike B, `POST /api/spike/replay` in `reddit/app/src/server/routes/replay.ts`, deleted by M5. Anyone who can open the post may call it. A log of more than 20,000 ticks (`MAX_REPLAY_TICKS`, five and a half minutes of play) is refused before any replay. It answers `{ ok: true, simVersion, claimed, replayed, matches, ms, fingerprint }`, or HTTP 400 `{ ok: false, reason, message }` with the reason one of `version`, `not-fresh`, `tuned`, `mode` (those four are `replayRun`'s), `too-long`, `bad-log`. It logs `[replay] competition seed 7 ticks 4443: claimed 59397, replayed 59397, match, 260 ms`.
- Decision (Kevin): the fingerprint is `replayFingerprint` in `src/game/runlog.ts` (FNV-1a over the JSON of the final bodies and the result, 8 hex digits), moved there from `runlog.test.ts` so the test and the server share one copy. The fixture's fingerprints are unchanged.
- Decision (Claude, Kevin did not object): the proof is `npm run test:replay` in `reddit/app` (`tools/test-replay.mjs`). The built server cannot answer a request outside Reddit (Devvit's `createServer` needs Reddit's headers), so the script bundles the replay route alone as the server bundle is built (one minified CommonJS file, everything inlined), posts the two runs of `runlog.fixture.json` to it in-process and compares scores and fingerprints, tries every refusal, and checks the real `dist/server/index.cjs` for browser code. `pnpm reddit:check` at the root runs `reddit/app`'s type check, lint, build and that script; `pnpm reddit:upload` runs it too. `pnpm check` is unchanged and still does not look at `reddit/app`.
- Measured (2026-11-24, Node 24.20 on Kevin's Mac, the bundled route): the server bundle went from 1,521,308 to 1,760,209 bytes (+239 KB; no package comes along, the game code imports none, and much of the growth is the settings drawer's text in `sim/settings.ts`). Competition seed 7, 8 sheep, 4,443 ticks: about 260 ms, 0.06 ms a tick. Pasture seed 2026, 80 sheep, 1,860 ticks: about 1.6 s, 0.86 ms a tick. At 60 ticks a second a four-minute Pasture run at 80 sheep is 14,400 ticks, about 12 s here, against Devvit's 30 s a request; Reddit's own server speed is not measured (Spike D).
- Consequences: `sim/settings.ts` prints its `[levers] … OK` line when imported, so the server logs it at every cold start. A change to the sim can now break the server's type check or replay without `pnpm check` noticing: run `pnpm reddit:check`. The spike route does no shape check beyond "is a run log with a whole number of ticks"; those checks, the attempt rule and Redis are M5.

## 2026-11-24: Every game has the road; the paddock pen is gone
- Context: the road that runs off the screen was drawn only on the upright page (Reddit, a phone held upright), so the desktop and landscape pages still drew the paddock pen. Kevin: "all games should always have the road".
- Decision: `src/game/view/course.ts` draws the road in every game and layout, and the paddock (floor, fence, standing slots) is removed along with the `road` switch. Penned sheep always walk off down the road and are no longer drawn. The top camera frames the pasture with a 48 px margin everywhere (200 in the assault), enough to see the gate and the start of the road. Trees are kept off the road as they were kept off the paddock.
- Consequences: nothing shows the penned flock standing together any more; the count is the score's. The upright page still differs in its field size, layout and opening camera.

## 2026-11-24: The run log: what is recorded, where, and `SIM_VERSION`
- Context: step M3 of `reddit/docs/plan.md` (issue #38). The Reddit server is to replay a run and compute its score itself, so the game has to record every input that changes a run.
- Decision (Kevin): one input is a short tuple of the sim's verb and options: `[tick, "cmd", "come_by", {"easy":true}]`, `[tick, "nip"]`, `[tick, "takeThis"]`, `[tick, "turn"]`, `[tick, "leaveIt"]`, `[tick, "takeThese", 1]`, `[tick, "getIn"]`, `[tick, "leaveThese"]`, `[tick, "finish"]`. One format covers the player and the demo handler.
- Decision (Kevin): a run begun with restart (R, the end card's replay) or "new" is marked, and nothing about how it plays is changed. `restart()` and `setSeed()` re-lay the course on the same sim and the dog keeps where he stood, so such a run does not play out as a fresh session's does (measured: 3 of 4 and 4 of 4 cases differed over 1,500 ticks). Its log says `fresh: false` and `replayRun` refuses it. The scored run on Reddit must begin on a new sim: a page load, `reset` or `setMode` (M5, M10).
- Decision (Kevin): `SIM_VERSION` is a whole number bumped by hand, now 1, guarded by a test: `src/game/runlog.test.ts` replays the two runs recorded in `src/game/runlog.fixture.json` (the demo handler on Competition and on Pasture, upright field) and fails when a fingerprint changes. Then: bump the number and record the fixture again with `UPDATE_RUNLOG_FIXTURE=1 pnpm vitest run src/game/runlog.test.ts`.
- Decision (Kevin): the format, `SIM_VERSION` and `replayRun` live in `src/game/runlog.ts`; `Session` only records. In the browser there is a console helper on the dev server only, `window.__sheepRun.log()` and `.verify()`.
- Decision (Claude): the recording is made at `Session`'s entry points (`issue`, `heelNip`, `takeThis`…, and a new `finishRun` for the F key) and for the demo handler's calls, not in the `sim.setCommand` wrapper: the sim calls its own `setCommand` inside a tick (take this, get in's lie down, the recall at a reseed), and a replay would give those twice. A press that never reaches the sim (a nip with no stand-off on) is not an input; one the sim refuses is. Ticks count from the run's start, and an input lands before its tick is stepped. `tuned: true` marks a run whose params are not the mode's own for its seed and field (the dev drawer, the sliders); `goal`, which the sim writes itself, is left out of that comparison.
- Consequences: a change to the sim, the session or a mode's params that alters a recorded run now fails one test until the version is bumped. Assault keeps state outside the sim, so its runs are recorded but not promised to replay. Nothing is sent anywhere and nothing checks a log's shape or size yet (M5).

## 2026-11-23: Reddit has only Pasture and Competition
- Decision (Kevin): the other eight games are hidden on Reddit; they stay on the website. The two dailies are called Competition and Pasture there, and the Pasture flock range stays 30–80 (`reddit/docs/plan.md`, Q13, Q18, Q19).
- Decision (Claude): `REDDIT_MODES` in `src/game/modes.ts` lists the two. On Reddit the start menu draws only those cards and no "more games" heading, and a `?mode=` naming any other game is ignored (`src/main.ts`), so the menu opens instead.
- Consequences: the special-sheep games can only be tried on Reddit's upright page through a phone held upright on the website.

## 2026-11-23: The landscape orbit view starts closer in
- Context: Kevin zoomed the orbit camera in on his phone until the pasture filled the screen and asked for that as the default (screenshot, 2026-11-23).
- Decision: on a landscape view `homePose` (`src/game/view/camera.ts`) frames the fenced pasture as his screenshot did: 31.4° down, the near fence across 93% of the view's width and 87% of the way down it; a field too deep for that is stood back from until its far fence is in view. An upright view keeps the older, further pose (29° down), since the upright page opens in the top camera.
- Alternatives: only raising the old pose's fill factors (it could not put the near fence that low without changing the pitch and target as well).
- Consequences: the far corners of the wide pasture now sit under the score block and the command pad on a phone; `new`, replay and the 1 key all return to this view.

## 2026-11-23: The upright page: Reddit, and a phone held upright, get their own layout and field
- Context: the Reddit app shows a Devvit post's web view upright and the page cannot change that. Measured with a probe app on an iPhone (iOS 18.7, Devvit 0.15.4; `reddit/docs/platform-notes.md`): expanded mode is 420 x 672 CSS px of a 420 x 912 screen, it does not turn with the phone, and the web view has no Fullscreen API and no `screen.orientation.lock`. The unmodified build does load and run there.
- Decision: one build, two layouts, picked at start (`src/ui/platform.ts`): `?platform=reddit` or a `*.devvit.net` host means Reddit, `?platform=web` forces it off. On Reddit: the session lays the upright field (`UPRIGHT_FIELD` in `src/game/modes.ts`, 790 x 850, scaled by 0.7 for the small-field games); the game opens in the top camera, which fits the pasture to the canvas; the pen is drawn as a short fenced road that bends and runs off the screen at a seeded angle, on whichever side the gate is, and penned sheep walk off down it and are no longer drawn (`road` in `src/game/view/course.ts`); there are no side objectives; the page (`html.reddit` in `src/ui/game.css`) stacks the pasture on top, the command pad under it, and under that a bar of icon buttons: a switch between the top and orbit cameras, pause, overlays, the guide, mute, settings, scoring (after its card is dismissed) and new. No rotate overlay and no full-screen request there.
- Also decided the same day: a phone held upright anywhere else gets the same upright page (class `html.upright`), in place of the "rotate your phone" screen, and goes back to the landscape page when it is turned. The field belongs to the course: turning the phone changes the page at once and the field from the next new course. The landscape orientation lock on full screen and in the web manifest is gone, or the upright page could never be reached. One repo ships both: the Devvit app lives in `reddit/app` and carries the same `dist/` as function-bucket.com (`pnpm reddit:copy`).
- Alternatives: drawing the landscape game turned 90 degrees with CSS (works, a 672 x 420 area, but touch input needs remapping and Reddit's bars end up sideways); a separate Reddit build or fork (two games to keep in step); a fixed gate side (tried top, then left or right; the owner settled on any side).
- Consequences: a seed lays a different course on Reddit than on the web (another field size), so seeds and records are not comparable across the two. Hidden on Reddit for now: score block and banners, stress bar, home, demo, controls, install, the command flash. The special buttons (nip, take this, turn and the rest) sit in a row along the top of the pasture there; that placement has not been played yet.

## 2026-11-21: The ram's boldness and stress in the stand-off
- Decision (Kevin): an individual ram's boldness affects the size of the stomp band, both its starting width and how fast it reaches the auto-stomp point. His current stress affects the speed of the slider: more stress, faster.
- Decision (Claude): boldness is a factor on the band, `1 + standoffBold × (boldness − boldMean) / 0.5`, kept between ×0.25 and ×2 (`standoffBold` 0.5). A ram of average boldness (0.3) plays the bar as it was; the factor scales the band's width at the start and close in, measured back from the nip band, and the rush speed. At boldness 0.8 that is ×1.5: the band starts at 65 instead of 75, is at 27.5 instead of 50 when the dog arrives, and rushes at 60 %/s. At boldness 0 it is ×0.7: 81, 63.5 and 28 %/s. The bar sweeps `1 + standoffStressSpeed × stress` times as fast (`standoffStressSpeed` 1), read from the ram's `stress` each tick and capped at 1.
- Consequences: a ram's stress during a stand-off comes almost only from the dog in front of him, discounted by `ramFleeScale`, so over a four-minute Standoff City demo run it stayed between 0.44 and 0.51. Every bar is therefore about 1.5 times as fast as before, and it differs little from ram to ram. A meek ram's band rushes slowly enough that the 8 s timeout (a feint) can come before the auto-stomp.

## 2026-11-21: The sheep card, and fences stay up in a close-up
- Decision (Kevin): while the game is paused, a click on a sheep opens a small popup with that sheep's attributes. Fences no longer disappear during a stand-off close-up; everything else about the close-up stays as it was.
- Decision (Claude): the card (`src/ui/sheep-card.ts`) sits beside the sheep and follows it as the camera moves; it shows the kind, what the sheep is doing, boldness, stress now and lately, condition, what it would pay penned this instant, whether it is a wanderer, its group, and a lamb's mother. A gold ring marks the picked sheep. A click on empty ground, the ×, Esc or resuming closes it. The pick is a ray against a sphere per sheep (`src/game/view/pick.ts`), with 6 px of slack for a mouse and 20 px for a finger; a drag of more than 8 px is still the camera's. The tier a sheep would pen at is now `FlockSim.penTier` / `penBase`, which `onPenned` uses too, so the card and the score cannot disagree.
- Decision (Claude): "fences" is the perimeter fence's posts and rails. The drive gates' hurdle panels, the trees, the rocks and the bulls are still hidden when they stand in the close-up's sight lines.
- Consequences: a stand-off near the fence can have rails across the picture. The card's "penned now" points leave out the chain multiplier and the conditional kinds' bonuses (lamb, bellwether, yearling), which are only settled at the crossing.

## 2026-11-21: The ram's stomp jump, and a random start for the bar
- Decision (Kevin): when the ram stomps he rears up on his hind legs and jumps forward 10 px, landing on all four legs, as the dog disengages. During a stand-off the slider starts at a random location each time.
- Decision (Claude): the jump is in the sim (`standoffStompJump` 10 px over `standoffStompJumpT` 0.6 s): the ram really moves 10 px along the line to where the dog stood when he stomped, so the dog's back-off and walk back on are measured from where he lands. He is up for the first 30% of the time, then jumps. `standoff.rear` and `standoff.hop` (both 0–1) are the pose the view draws: the body tips back about the hind hips, the forelegs are held out, and the jump lifts him off the ground. The `stomp` phase lasts at least as long as the jump. The bar's start is one roll of the sim's Rng per bar (`standoffRandomStart`, on): a random point of the whole sweep, so it may be going up or coming down, and a rematch after a stomp rolls again.
- Decision (Kevin, later the same day): the nip band is 5% of the bar, not 10%: `standoffNipAt` 95. The stomp band now ends at 95.
- Consequences: a bar can start inside the nip band, so a quick press at the start sometimes wins outright. The dog starts 17 px away and backs off faster than the ram jumps, so the ram never reaches him.

## 2026-11-21: The stomp rush, and what a stomp does
- Decision (Kevin): once the dog is in his final position the stomp band quickly grows on down to 10%; if it gets there with no press, a stomp occurs. A stomp is a near miss (the ram never hits the dog): the dog disengages and moves back to about 20 px outside the radius, then at once walks on to the ram again, where a second confrontation is 80% likely; 20% of the time the ram bolts.
- Decision (Claude): the rush is 40 %/s (`standoffStompRush`, floor `standoffStompFloor` 10), so about a second from 50 to 10. A stomp no longer restarts the bar in place: the game goes `stomp` (the dog backs off to `interactionRadius` + `standoffBackoff`, 60 px) → `walk` (straight back on to the ram at walk-on pace) → at the radius one roll of the sim's Rng against `standoffRematch` (0.8): a new `bar`, or `bolt` (the ram runs flat out, un-nipped, no points either way). The roll is made every time, so a rematch that ends in another stomp goes round again. The walk back on is the game's own move: the dog's command is untouched, as in the rest of the game, and the close-up holds throughout. A stomp from the rush costs the same 10000 as a pressed one.
- Consequences: doing nothing is now the worst choice (a stomp, −10000, about 4.5 s in), where it used to be a feint at the 8 s timeout (−1000); the timeout is only reached with the rush turned off.

## 2026-11-21: The stand-off bar's bands, the creep and its points
- Decision (Kevin): the dog stops creeping in about 6 px from the ram. The nip band is always 10% wide (90 to 100). The stomp band starts at 75 and ends at 90, and grows as the dog creeps in until it starts at 50. A nip that lands is +5000 points, a stomp −10000, a feint that drives the ram away −1000.
- Decision (Claude): `standoffNipAt` 90, `standoffStompAt` 75, new `standoffStompNear` 50, `standoffCreepLens` 0.5 (6 px). The band's start (`standoff.stompAt`) goes linearly from 75 at the distance the game started from to 50 where the dog stops, and is frozen while a result shows. The nip is paid when the bite lands, not on the press. No press in time is a feint and costs the same 1000. The penalties are flat (no chain or run multiplier) and go through a new `FlockSim.fine()`: the total can now go below zero, which it never could. The end card has a "Stand-offs" line, shown when it is not zero. Penalty pops are red.
- Decision (Kevin, later the same day): 6 px was too close; the dog stops 17 px from the ram and stays crouched there until the press. The setting is in px now: `standoffCreepTo` 17 replaces `standoffCreepLens`.
- Consequences: the stomp band is 15 wide at the start and 40 wide at the end, so waiting for the dog to close makes the press harder, not easier. The demo handler still presses at 95.

## 2026-11-21: The dog's interaction radius
- Decision (Kevin): the furthest a stand-off can start from is a third of what it was. The dog gets a new radius, the interaction radius, which triggers the interaction between him and his target, for every special kind. Until the other kinds have games of their own, theirs is the trigger and the close-up: the camera closes in and the sheep is rooted for a moment; only the ram gets the bar game.
- Decision (Claude): `interactionRadius` is 40 px, a third of the flee radius (120 px), which was the old limit. A special sheep inside it sets `FlockSim.interaction` (`{ i, kind, t }`), the one hook the view's close-up reads and the later games can start from. The ram must still be standing the dog off as well (his stand, or `defy`), and his quick heel nip is locked outside the radius, as it was outside the pressure zone. The other five kinds trigger on distance alone, are held for `interactionHold` (1.5 s) with the dog's eye on them, then are `met`: they trigger nothing more until they have been outside the radius again. `standoffGap` separates any two interactions. The pad flashes the kind's name; there is no nip during one.
- Consequences: stand-offs are rarer, since the dog has to get within 40 px of a standing ram: the Standoff City demo run meets 21 in four minutes, where it met 71. The dog is still put back to 3 body lengths (36 px) when a game starts nearer than that, so the creep is now 36 to 40 px down to 12.

## 2026-11-21: Secondary buttons a tenth larger
- Decision (Kevin): all the secondary buttons are 10% larger.
- Decision (Claude): "secondary" is every button in the line beside the camera buttons (the icons, demo, controls, and settings / capture in dev mode); the two camera buttons keep their size and sit centred on the taller line. One factor, `--cs2` in `src/ui/game.css`, scales their width, height, icons and text.
- Decision (Kevin, later the same day): all the buttons that are not the command pad are 10% bigger, and the new / demo / controls row goes under the icon buttons, its ends justified to theirs.
- Decision (Claude): "not the pad" is the camera buttons and the stack beside them, so the camera buttons grow too and the stack is now 21% over its first size (`--cs-w`, `--cs-h` and the new `--cs-f` in `src/ui/game.css`; `--cs2` is unchanged). The buttons that come up beside the pad (nip, turn, the takes, get in) are sized from the pad's cells and are left alone, as are the popups' and the end card's buttons. The score moves down one row, since the second row would otherwise lie across it.
- Decision (Kevin, later again): all the command pad buttons are 10% larger.
- Decision (Claude): the pad's column, row height, text, key hints and pressure circles are each a tenth larger, on desktop and phone; the gaps are unchanged. The special buttons beside the pad take their size from its cells, so they grow with it, and their text is a tenth larger too.

## 2026-11-21: The gate friends: Mary, Bo, Red and Mod
- Decision (Kevin): four new characters. Mary: a cute little girl in a blue dress and bonnet, with a shepherd's stick. Bo: a slender tall girl with blond hair, a white dress, blue eyes and a shepherd's stick. Red: a slender tall girl with red hair, a red riding jacket, brown riding pants and black boots. Mod: a normal-height woman with reddish-yellow hair and a bathrobe like One Dude's, except closed and the belt tied. Each appears near the gate entrance opposite One Dude when her special sheep is under take this. A small comment from her appears as the sheep is penned, with a reply a second later from the Dude: Mary (lamb) "I'm off to school!" / "I'm proud of you"; Bo (black sheep) "Thank you for finding my sheep." / "It's what you pay me for"; Red (yearling) "You are a brave little ewe!" / "Oh, you two..."; Mod (golden ewe) "This will make a lovely rug!" / "The rug is not the issue here." They go in a section at the end of the main cast popup.
- Decision (Claude): the table is `src/game/sim/friends.ts`. The sim says who is at the gate (`FlockSim.friend()`: the friend of the taken sheep's kind) and queues the words when a taken sheep is penned (`sim.talk`); a sheep penned that the dog had not taken gets no comment, since nobody is there. The view stands her at One Dude's place mirrored across the gate mouth (`friendPos`), facing her sheep, and keeps her six seconds after the pen so the exchange can be read (`Friends` in `src/game/view/actors.ts`). The words are bubbles over their heads (`src/ui/talk.ts`), the reply timed by the page so it still comes when that pen ends the run. No sound: nothing is recorded.
- Decision (Claude): the models are `public/assets/{Mary,Bo,Red,Mod}/*.glb`, about 400 to 480 triangles each, no textures, built by `Art/Generators/gate_friends/build.py`, a plain Blender script (the Dude's generator needs `weld_kit`, which is not on this machine). Claude wrote the script, so the sidecars say `aiGenerated: true`. Heights: Mary 1.25 m, Bo and Red 1.95 m, Mod 1.72 m (the Dude is 2.08 m). No `Art/<Name>/` library records were made for them.
- Decision (Kevin, later the same day): the cast cards lose their grey line (the colour circle, the look and where they turn up): a card is its drawing, its name and worth, and its paragraph. The words and their reply have no box or border.
- Decision (Claude): the cast popup ends with a section "At the gate", one card each with a side-on drawing. The target games' own popup is unchanged.

## 2026-11-21: Cards and a big pause button in a confrontation
- Decision (Kevin): all dog-sheep confrontations show the attribute cards for the dog and the sheep on the opposite side from the command palette, sheep on top, dog below. A big pause button sits to the left of the turn or nip button when the confrontation starts.
- Decision (Claude): the cards are the paused game's (`sheepCardHtml`), in `#face-off`, up while `sim.interaction` is set (the stand-off, the turn, a bellwether's hold) and rewritten five times a second; they shrink on short screens. The pause button is one more special button (`pause` in `SPECIAL_IDS`) in the slot beyond Turn or the nip, so it is to their left with the pad on the right and to their right with the pad on the left. It reads "resume" while paused. Space and shift-space never press it: P does.

## 2026-11-21: A target game's `?` popup says how it is played, and opens on first entry
- Decision (Kevin): for the question-mark menu on each of those games (Gold Rush, The Nursery, Black Sheep Row, Skittish Flats), replace the cast with a description of that particular game. The popup should occur the first time they enter the game no matter what.
- Decision (Claude): `gameGuide` in `src/ui/sheep-guide.ts`: the target kind's card, then the rules as a numbered list, with the counts, points and costs read from the live params and field. The cast is not shown in those four games; every other game's `?` is unchanged.
- Decision (Kevin, later the same day, on seeing it): leave out the rules on the Turn, the miss and working a taken sheep, and keep only the first sentence of the one on taking her. The list is now three rules (pen them all, leave the rest out, take her to get her on her own), plus Claude's one line on the kind for the lamb, black sheep and yearling.
- Decision (Claude): "the first time" is once per browser per game (`odhd.gameguide.<mode>` in localStorage; once per page load where storage is refused). It opens whether the game was picked from the start menu or by `?mode=`, and holds the course while it is up. When it opens, the first-visit welcome is put off to the next start so the two popups never stack.

## 2026-11-21: The target games end when their kind is penned
- Decision (Kevin): golden ewe, black sheep, skittish and nursery: each of these games is over when all of the sheep of the target type are penned. −10000 for each regular sheep that is also penned.
- Decision (Kevin, later the same day): none of these games has any side objectives; then, wider: only the pasture has side objectives for now (`sideObjectiveCount` 0 in `modeParams` for every other mode, competition and assault included).
- Decision (Claude): sim `targetKind` (`MODE_TARGET` in `src/game/modes.ts`: golden, lamb, black, yearling) and `targetStrayCost` (10000). The run is won the tick every target still on its feet is through the gate (a down or lost one does not hold it open; with none penned the ordinary rule applies). The cost is taken at the gate as each other sheep crosses (`onPenned`, kind `stray`, its own line on the end card); that sheep still pays its ordinary crossing and counts in the chain.
- Decision (Claude): "regular sheep" is read as every sheep that is not the target kind. In The Nursery that is the mothers, so a lamb has to be taken from its mother and penned without her, and the lamb's old bonus for following her in now costs more than it pays.
- Decision (Claude): the rank's reference run for these games is the target sheep alone, penned calm in one chain; the end card's "Full flock" multiplier reads "Every one of them penned".
- Consequences: the demo handler still drives the whole flock in, so a demo of these four games scores badly.

## 2026-11-21: Black Sheep Row and Skittish Flats are mixed flocks
- Decision (Kevin): the black sheep and skittish games should have individuals mixed in with regular ewes, not big flocks of the target type.
- Decision (Claude): five of the kind among twenty-five ewes (`KIND_MIXED` in `src/game/modes.ts`; sim `flockKindCount`, 0 = the whole flock as before), picked at random by the seed, so they are scattered through the spawn groups. Standoff City, Bell Town and The Nursery are unchanged.

## 2026-11-21: The lamb, the black sheep and the yearling have the turn, with more cycles
- Decision (Kevin): these special sheep games work the same as the golden ewe's except: lamb, two Take This cycles (on the first hit the slider reverses and the target area moves at random), capture 50000; black sheep, three cycles, reversing after each, capture 100000; yearling, four cycles, a random slider direction for each, capture 200000. Every cycle must succeed or the sheep bolts with a quick decay.
- Decision (Claude): one table, `FlockSim.turnSpec(kind)`: cycles, points (`lambTurnPoints`, `blackTurnPoints`, `yearlingTurnPoints`), how the marker turns, and whether the bolt is the quick one. Take This is offered on any kind in it (`takeThisTarget`), and those kinds no longer start a hold by walking into the interaction radius; only the bellwether still does. `goldTurn` has `cycle` and `cycles`; `turn()` on the green with cycles to go calls `nextTurnCycle`.
- Decision (Claude): the target moves at random for every cycle of all three kinds, not only the lamb's, to somewhere between a quarter and three quarters of the ring from the marker so a press cannot land two at once. The marker carries on from where it was pressed. The timeout (`goldTurnTimeout`) restarts with each cycle. Only the last hit pays; the ones before it pop "TURN 1 OF 3".
- Decision (Claude): "bolts with a quick decay" is a bolt of `turnBoltQuick` (1.5 s) back at her group, flat out at first with force and top speed dying away to her own over it. The golden ewe's bolt is as it was (4 s flat out through her herdlet). A failure costs `goldTurnCost` (50000) whichever kind it is: Kevin gave no figure, so the one setting serves all four.
- Decision (Claude): a taken lamb does not go after its mother while it is taken; otherwise it would walk straight out of the take.
- Consequences: the mode blurbs for The Nursery, Black Sheep Row and Skittish Flats name the game. In those modes every sheep (or every lamb) is a target, so the gold ring is always up.

## 2026-11-21: The turn is harder, and the dog has a card
- Decision (Kevin): the Take This game should be more difficult: a faster marker, a success area of about 15%, and the sheep's stress as a multiplier on the marker's speed, faster when she is nervous. Also, paused, a click on the dog shows his attributes.
- Decision (Kevin, later the same day): a little easier, a slightly slower slider: `goldTurnPeriod` 1 → 1.25 s.
- Decision (Claude): `goldTurnPeriod` 1.5 → 1 s and `goldTurnGreenFrac` 0.25 → 0.15. The marker goes round 1 + `goldTurnStressSpeed` (new, 1) × her stress times as fast (`FlockSim.goldTurnSpeed`), as the ram's bar does, so twice as fast at full stress. Her stress is the higher of this instant's and her smoothed one (`stressAvg`): she is rooted in the game, so the instant value alone would mostly read what the dog in his corner does to her, not how she was brought to it.
- Decision (Claude): the dog's card is the sheep card (`dogFacts` in `src/ui/sheep-card.ts`; `View.pickSheep` returns `DOG_PICK` for him): what he is doing, pace as a share of `dogVMax`, what he is working, lengths to his flock's middle, his pressure reach, commands this run and taken ewes that got away. He has no nature of his own in the sim (no boldness, stress or condition), so the card has none.
- Consequences: the points for the turn are unchanged (+10000, −50000). The demo handler still never presses Take This.

## 2026-11-21: Come In is called Take This
- Decision (Kevin): the command that sends the dog in on a golden ewe is called Take This, not Come In. A green Turn still calls and pops "TAKE THIS", so it is said on the press and again when she is his.
- Decision (Claude): renamed throughout the code and the GDD: `takeThis`, `takeThisTarget`, `takeThisRadius`, `dropTakeThis`, `dog.takeThis`, the settings `takeThisRadiusFrac`, `takeThisSpeed`, `takeThisTimeout`, the command count `take_this`, `#take-this-btn`. The sim method that hands a turned ewe to the dog, which had the name `takeThis(i)`, is now `takeEwe(i)`. The key stays I. The press flashes TAKE THIS but is not spoken; the green Turn's call is.
- Consequences: the entries below keep the old name: read Come In, `comeIn…` and `takeThis(i)` there as Take This, `takeThis…` and `takeEwe(i)`. A tuned `comeIn…` setting saved in a browser is dropped for the default.

## 2026-11-21: A ram nipped twice gives up
- Decision (Kevin): a ram that has been nipped once should lose half its boldness; twice and it won't try again.
- Decision (Claude): the half was already there (`standoffBoldLoss`, on every result of the stand-off game). New: each nip that lands is counted on the ram (`nips`; a feint is not one), and at `ramNipsDone` (2) he does not stand the dog off again that course (`flee`), so no further stand-off game starts on him.
- Consequences: a feint still halves his boldness, as before, but never retires him.

## 2026-11-21: Space is the only key for the special buttons
- Decision (Kevin): on the web every special, temporary command is triggered by the space bar: no V, no T and so on. If there are two, the one on the left is triggered by shift-space. The button itself says so on the web version.
- Decision (Claude): the letters N, I, T, V, G, H and U are gone. `App.special` presses the one button up, or of two the right-hand one on space and the left-hand one on shift-space, Leave It and Leave These included. Each button's key hint is written every frame on a line under its label ("space", "⇧ space") and hidden on touch. A Leave button is deaf to space for 0.6 s after it comes up, so the press that wins a ewe does not also let her go. The big pause button beside Turn or the nip stays P's. R (reset), P, M and the other keys that are not special buttons are unchanged.
- Consequences: this supersedes the letter keys in every entry below, the "lone Leave It is not on space" rule, and "Take These and Take Those are always space and shift-space" in the Get In entry: they follow the left and right rule like any other pair, so with the pad on the left Take These is shift-space.

## 2026-11-21: Never more than two special buttons, and the nip is the stand-off game's only
- Decision (Kevin): there should be no situation with three special buttons. Asked which should give way, he answered: the nip command is removed; a nip only happens in the ram stand-off game.
- Decision (Claude): the page no longer offers the nip outside a stand-off's live bar, and `Session.heelNip` does nothing without one. The sim's free nip (`FlockSim.heelNip` with no stand-off, `nipTarget`) is left in place, unreachable from the game: its tests and the controls popup's animation still use it. A sheep other than a ram that stands the dog off (`defy`) can no longer be nipped; a ram's stand always becomes the game.
- Decision (Claude): that alone still left three: Take This + Take These + Get In, Take These + Take Those + Get In, and Take This + Get In + Leave These with a flocklet taken. So Get In gives way: it is only shown while fewer than two other special buttons are (`App.standoffFrame`). Take This, the takes and Leave always show. The big pause button beside Turn or the nip is not counted: it is P's, not space's.
- Consequences: with a flocklet taken and one of its special sheep in the gold ring, Get In is not offered until the dog moves off her.

## 2026-11-21: Get In splits a group in two
- Decision (Kevin): Get In is a special command, offered when the dog is near a flocklet that can be split. Issued, the dog moves quickly across the weak spot in the sheep wall, splitting it into two flocklets, and Take These and Take Those become available at once for the two new groups. A perfectly round flocklet can't be split; as it flattens out under the dog's pressure the opportunity comes up.
- Decision (Claude): "near" is a sheep of the group inside the Take This radius (the gold ring). Any group can be split, the main flock included; with a flocklet taken it is that flocklet. Flatness is the group's length over its depth: the root of the ratio of the two principal variances of its sheep's positions, 1 for a round group. The offer needs `getInFlat` (1.6) or more and `getInMinSide` (2) sheep to go each side. The weak spot is the widest gap between neighbours along the wall that leaves that many each side (`FlockSim.getInTarget`).
- Decision (Claude): pressed, he runs at `getInSpeed` (165 px/s, one and a half times his flanking pace) to the gap and `getInPast` (80 px; 40 at first, but a wall of eighteen parted cleanly only with him further through) beyond it across the wall, then lies down of his own accord (not counted; the press is). From the press the two sides ignore each other in cohesion and alignment (`ownSide`), so they do not close up behind him. Once he is in the gap the split is open: `takeTheseTargets` returns its two sides, nearer first, wherever they are, and nothing else, so there is no Take This until one is taken. Untaken, it lapses after `getInHold` (6 s) and the sides are one group again if they are still together. A command before he reaches the gap calls it all off; after, only his run. `getInTimeout` (4 s) ends a run something blocks.
- Decision (Claude): the button is orange, beside the take buttons, key U and space; a dotted line runs from it to the weak spot. "GET IN" has a line key (`Shepherd.Command.GetIn`) but no recording, so it is text only. The demo handler never presses it.
- Decision (Kevin, later the same day): Get In commanded while a set is taken lets that set go: Take These, Take Those and Leave These are never up together. Get In never happens on a taken flocklet of ten or fewer (`getInTakenMax`): there you might Take This, but you do not split the flocklet. When Take These and Take Those are both available they are always space and shift-space on a keyboard, whatever else is up and whichever side the pad is on.
- Decision (Kevin, later again): Get In is never available until a flocklet of more than 15 sheep is within the dog's pressure radius, or the flocklet is taken. It cannot be commanded against the entire herd. Take These and Take Those only apply to a herd of 20 sheep or fewer.
- Decision (Claude): `getInMinGroup` (15) and `takeTheseMax` (20). Nearness for Get In is now `R_flee` (120 px), not the gold ring; a taken flocklet keeps its own floor, more than `getInTakenMax` (10). "The entire herd" is every sheep still on the field in the one group. The 20 limit applies to flocklets standing apart and to the halves of a split alike, so a split can offer one take or none; a half over 20 is split again once the split lapses. This supersedes "the gold ring" and "any group" in the lines above.
- Decision (Kevin, later again): after Get In there is a 2 second pause for the player to choose Take These or Take Those, and each group is outlined in the appropriate colour.
- Decision (Claude): the pause is in the sim (`getInPause`, 2 s; `FlockSim.choosing`): from the moment he is in the gap `step` does nothing, so it is the same in a replay, and the view's animation clock stops with it (`Session.holding`). A take or any command ends it at once; untaken, play goes on, he finishes his run and the takes stay on offer for the rest of `getInHold`. The outlines are two dashed lines in `Overlays`, blue for Take These and purple for Take Those as their buttons and lines are, drawn whenever a take is on offer, not only after a Get In.
- Decision (Kevin, later again): the Take This button is the same colour as its sheep. Built from the view's own table (`KIND_HEX`, a lamb in plain wool): gold, wool white, black, the yearling's buff, with dark or white lettering whichever reads (`--kind`, `--kind-ink`).
- Decision (Kevin, later again): the two second pause must have the Take These and Take Those groups worked out and both buttons showing.
- Decision (Claude): the 20 limit could hide one side (a group of 24 cut 22 and 2), leaving a pause with one button. The cut is now the widest gap that leaves both sides at `takeTheseMax` or fewer, so every group of up to 40 gives two buttons. A group over 40 is still cut at its widest gap, and the pause only happens when two sides are on offer.
- Decision (Kevin, later again): Take These is not available for groups of fewer than 10.
- Decision (Claude): `takeTheseMin` (10), for Take Those and the sides of a split as well. Get In's cut now leaves 10 to 20 on each side wherever the group allows it, which is any group of 20 to 40. A group of 16 to 19, or a taken flocklet of 11 to 19, can still be split but at most one side can then be taken, so there is no pause.
- Decision (Kevin, later again): on the arcade pad Take These, Take Those and Get In never appear; Take This still does.
- Decision (Claude): `App.standoffFrame` only asks the sim for the takes and the cut on the shepherd pad, the outlines go with them (`Overlays.takes`), and the controls popup leaves the three out of the arcade list. Leave These still shows on the arcade pad if a flocklet was taken before the pad was changed, so it can be let go.
- Decision (Claude): measured, the dog's run alone did not part a wall of 18 or 20 reliably: the gap went from 20 px to 30 at best and closed again. So once he is in the gap each side walks off along the wall, away from it, for `getInPartDur` (0.75 s; `FlockSim.openSplit`, `partT` in `flee`), at a stress of at least `getInPartStress` (0.3).
- Decision (Kevin, later again): the order after Get In: the dog runs in as the sheep split into two flocklets; then the Take These and Take Those buttons show, with the outlines round the flocklets and the lines to the buttons; then the game pauses; a choice unpauses it and play proceeds; with no choice it unpauses after 2 seconds.
- Decision (Claude): the pause no longer starts the moment he is in the gap. From there the sides walk apart for `getInPartDur` (0.75 s) while he runs on across and drops; only then is the split open (`split.open`): buttons, outlines, lines and the pause all start on that tick. A command during the parting ends his run but not the split.
- Decision (Kevin, later again): Get In should not cause a flock panic strike.
- Decision (Claude): during his run no sheep is put into a panic by his pressure (`flee`), and no panic that starts during the run or while the split is live counts towards the strike (`run.panics`).
- Decision (Kevin, later again): the range that can be taken is 7 to 30 sheep (`takeTheseMin` 7, `takeTheseMax` 30), not 10 to 20. Get In's cut therefore gives two takeable sides for any group of 14 to 60; read the 10, 20 and 40 in the lines above accordingly.
- Consequences: in Gold Rush the small group (6) can never be taken; its golden ewe is reached with Take This alone. Take These can now be offered on a half of the main flock, which before was never a flocklet. This is the "several separations" of the entry below made a command.

## 2026-11-21: Take These and Take Those, lines to the flocklets, and the dog's move on entering a take
- Decision (Kevin): the Take These radius is the same as for special sheep. If two flocklets are in the radius there is a Take These and a Take Those command and no Come In, even with special sheep there: the flocklet is isolated first, then the special sheep. There are never more than two takeable flocklets; a third in the radius is ignored and the player may need several separations. Each of the two buttons has a line from the button to the centre of its flocklet that moves with them.
- Decision (Kevin): on entering take this, take these or take those the dog circles to a side of the sheep or flocklet and goes easy, the sheep or flocklet walk easily away from him, and the camera goes instantly to the default orbit or top view, whichever the player has selected. Asked which side, he chose: between them and the flock, so they walk away from the other sheep wherever the gate is.
- Decision (Claude): the radius is `comeInRadius()` (two thirds of `R_flee`, 80 px, the gold ring); `takeTheseFrac` is gone. `takeTheseTargets` returns up to two flocklets, nearest first: "these" is the nearer, "those" the other (`takeThese(0 | 1)`). `comeInTarget` is -1 while there are two. Take Those is purple, key H. The lines are an SVG overlay drawn by `App.takeLine` from the nearest point of the button's edge to the flocklet's centre projected to the screen, every frame.
- Decision (Claude): the entry move is the ordinary flank, which already stops by itself behind the flock on the drive line and eases into a slow drive. `dog.splitAim` points that drive line away from the other sheep within `takeAwayReach` (200 px) of what was taken (all the others if none are that near), instead of at the pen (`enterTake`, `aim`). He takes the shorter way round. It is the dog's own move and is not counted as a command; the player's next command ends it and the drive line is the pen's again. While he has something taken a drive only reads the taken sheep (others near him no longer hold him up), and with one ewe taken it trails her no further off than `takeDriveFrac` × `R_flee` (72 px) so she stays inside his pressure radius.
- Decision (Claude): a green turn now ends the turn game on the spot (no 1.2 s result hold) so the camera can go home at once, and her forced walk away from her herdlet (`goldTurnWalkDur`) is gone: the dog's easy pressure moves her. `CameraRig.snapHome` does the camera.
- Consequences: this supersedes the half-radius and "Come In beside Take These" rule of the entry below when two flocklets are in reach (with one, Come In still sits beside Take These), and "she walks away from her herdlet" in the turn entry. As he circles, a taken ewe gives way to him and is pushed some way round before he is between her and the others.

## 2026-11-21: Take These works one flocklet
- Decision (Kevin): when the dog is within half his pressure radius of a small flocklet a special command, Take These, is available. If Come In is also available both buttons show side by side, going away from the main command palette. Taken, the flocklet is directly influenced by the dog and ignores other flocklets, and the main flock outline goes round just the flocklet. Getting close can still trigger Come In if there is a special sheep in it. A Leave These command is available in this mode.
- Decision (Claude): a flocklet is a cluster of sheep (`clusterLabels`, the look back clustering) other than the largest one on the field, which counts as the main flock and cannot be taken; there is no size limit beyond that. `takeTheseTarget` offers the cluster of the nearest sheep inside `takeTheseFrac` × `R_flee` (0.5, 60 px). `takeThese` sets `dog.these` and makes the cluster `dog.work`, so commands and the outline already follow it. Its membership is fixed at the press. Its sheep yield to the dog as a taken ewe does (`flee`), and it and the rest ignore each other in cohesion and alignment (`ownSide`). Unlike Take This there is no radius rule: it ends on Leave These, a look back, a new course, or when all of it is penned, down or lost. A green turn on its golden ewe takes her alone (Take This replaces it).
- Decision (Claude): the special buttons are now placed in slots (`Pad.showSpecials`): the first beside the grid, the next beside that, going away from the pad. Order: nip or Come In first, then Take These, then Leave It or Leave These. A game's own press (Turn, the bar's nip) has the place to itself. Take These is G and is also on space after Come In; Leave These shares V with Leave It. "TAKE THESE" and "LEAVE THESE" have line keys but no recording, so they are text only.

## 2026-11-21: A taken ewe yields to the dog, inside his pressure radius
- Decision (Kevin): the isolated sheep in take this mode no longer attempts to rejoin the others; she yields directly to the dog's control for as long as she stays inside the dog's natural pressure radius. Outside that radius take this is turned off, she tries to rejoin a flock, and she must be taken again with Come In.
- Decision (Claude): while `dog.take` is her, `integrate` gives her no cohesion, alignment or trot with the others, and `flee` returns the dog's pressure on her as it is: no stand, no protest, no "bold enough to ignore", no panic. The other sheep do not gather to her either (`cohesion` leaves her out), or her herdlet would walk over and end the isolation. The radius is `R_flee` (120 px), checked every tick once the turn's close-up is over (`pruneWork`); `dog.takeLost` counts the ewes that got away and the pad flashes "SHE'S AWAY". Her walk away after a green press is cut from 5 s to 1 s (`goldTurnWalkDur`, about 60 px), because 5 s at a walk took her out of the radius before the player could do anything.
- Consequences: this supersedes "does not end when she is near other sheep: only Leave It …" in the turn entry below: leaving the radius now ends it too. A dog recalled with that'll do walks away from her and loses her.

## 2026-11-21: Space is the special action key
- Decision (Kevin): on the browser version the space bar triggers any special action (Come In) and is the trigger for the timer bars in the gamelets.
- Decision (Kevin, later the same day): if two special buttons are available, shift-space presses the one on the left and space the one on the right. Built on the buttons actually shown (`specialsUp`): with two up it is by screen side (the pad's side decides which slot is left), whatever the buttons are, Leave It and Leave These included; with one up, space presses it with or without shift, except a lone Leave It or Leave These. This supersedes the fixed order in the next line.
- Decision (Claude): `App.special` in `src/ui/app.ts`, in this order: Turn while a golden ewe's ring is live, the nip on a stand-off's bar, a heel nip when there is something to nip, Come In when a golden ewe is in reach; otherwise nothing. Leave It is not on space (it stays on V), so the press that wins a ewe cannot also let her go. A held key counts once, and the key's release no longer clicks whichever pad button was clicked last. The letter keys (N, I, T) still work.

## 2026-11-21: The ram's stand-off starts at half the pressure radius
- Decision (Kevin): the ram's confrontation was starting from far too far away. It starts when half the pressure radius has been reached, and the dog quickly closes to within three sheep lengths of the ram to begin the confrontation ceremony.
- Decision (Claude): `startsRam` now asks for the ram inside `standoffStartFrac` × `R_flee` (0.5, 60 px). The game opens in a new phase, `close`: the ram is rooted, the dog runs in at `dogVMax` to `standoffStartLens` body lengths (3, 36 px), and only then does the bar start and the crouched creep begin. Nothing can be pressed while he closes. A dog already within half a length of that distance goes straight to the bar, and one nearer is still put back to it. The ram's quick nip is locked outside the same 60 px.
- Consequences: this supersedes "anywhere inside the pressure zone (120 px)" in the entry "Every special kind starts its confrontation by its own rule" below. A Standoff City demo run still meets 53, 67, 71 and 58 stand-offs in four minutes at seeds 6, 42, 7 and 99.

## 2026-11-21: How a stand-off sends the ram off
- Decision (Kevin): in the ram's confrontation a nip after the bar starts growing results in a bolt, an early nip in a fast trot, and a feint in a slow trot. All of these decay rapidly, and that ram's boldness is halved.
- Decision (Claude): "after the bar starts growing" is read as: after the dog has crept all the way in (`standoff.there`), which is when the stomp band starts its rush down the bar. A nip pressed before that, during the creep, is the early one. The bolt is the panic sprint (`vMax` × `panicMult`, 126 px/s), the fast trot the full trot (94.5), the slow trot `trotSlowSpeed` (80). Each is one burst straight away from the dog (`FlockSim.driveOff`, the sheep's `offV` and `offKind`): its speed halves every `standoffRunHalf` (0.6 s) and it is over under half a walk, about a second. Boldness is multiplied by `standoffBoldLoss` (0.5) each time, for the rest of the run, so a ram sent off twice is at a quarter. A no-press timeout is a feint. The stomp, and the bolt of a ram that will not stand again after one, are unchanged, as are the points.
- Consequences: these replace the 2.5 s flat-out run (`heelNipDur`) and the 3 s yield trot (`ramYieldDur`) the stand-off used; a plain heel nip outside the game still uses `heelNipDur`. A less bold ram has a narrower stomp band and gives ground to the dog sooner.

## 2026-11-21: Every special kind starts its confrontation by its own rule
- Decision (Kevin): Standoff City was broken: very few rams engaged. Each special sheep type has its own algorithm for starting its confrontation, kept separate from the others.
- Decision (Claude): the cause was the shared rule from "the dog's interaction radius" entry below, which made a ram's stand-off wait until the dog was within 40 px. The rules are now one small function per kind in `src/game/sim/flock.ts` (`startsRam`, `startsGolden`, `startsLamb`, `startsBlack`, `startsBell`, `startsYearling`, picked by `confrontStarts`). The ram's is what it was before that entry: he is standing the dog off, inside `heelNipReach` and the pressure zone (`R_flee`, 120 px), and his quick nip is locked only outside that. The golden ewe's never starts by distance (Come In). The lamb, black sheep, bellwether and yearling each keep the 40 px radius and the "must leave before it triggers again" rule, written out once per kind so any one can change alone.
- Consequences: this supersedes the ram's part of the interaction radius entry. A Standoff City demo run meets 70, 64, 66 and 59 stand-offs in four minutes at seeds 6, 42, 7 and 99, where it met 50, 14, 12 and 39.

## 2026-11-21: The turn, the golden ewe's confrontation
- Decision (Kevin): the golden ewe's confrontation is a game of its own. The camera pans in over the top of the ewe with about two dog lengths of radius. The dog moves to the most convenient corner of the shot and holds there. There is no bar: a circular slider surrounds the ewe, 25% of it green and the rest red, and the button is Turn, not nip. Hit on the green, she walks away from her herdlet. Hit on the red, she bolts toward the herdlet and beyond, and the herd acts by its existing rules.
- Decision (Claude): Come In still starts it. The sim state is `FlockSim.goldTurn` (`startGoldTurn`, `turn`, `resolveGoldTurn` in `src/game/sim/flock.ts`), beside `interaction`. The shot is `goldTurnShotLens` × L of ground each way (3.5, 42 px: the dog model is nearly two sheep long), north up, 5° off straight down (`topShotPose` in `src/game/view/camera.ts`). The corner is on the diagonal of that square nearest the dog, inside the circle, so it is in shot on a portrait phone too; on a wide screen he is short of the screen's own corner. The green arc is centred on the way away from her herdlet, which is the rest of her group (the rest of the flock if she is the last of it). A white marker goes round once every `goldTurnPeriod` (1.5 s), from a random point, either way. Green: she walks that way for `goldTurnWalkDur` (5 s). Red, or no press for `goldTurnTimeout` (8 s): she runs flat out the other way for `goldTurnBoltDur` (4 s). The result is held for `goldTurnShow` (1.2 s). The ring is drawn in the scene (`src/game/view/turn-ring.ts`), not with the overlays, so O does not hide it. The Turn button is green, in the nip button's place; T and space press it. It counts as a command.
- Decision (Kevin, later the same day): on success a new command sounds, with a quick text notification, "take this". Take this puts the dog into a mode where every command works only the isolated ewe. A temporary command, Leave It, takes the place of the nip / Come In button and gives the commands back to the flock as a whole. A successful take this scores +10000 and a failure −50000. After the confrontation the camera returns to the default orbit view or the top view, whichever is in use.
- Decision (Claude): take this reuses look back's working set: `dog.work` is the ewe alone and `dog.take` her index (`takeThis`, `leaveIt` in `flock.ts`), so flanks, drives and the perimeter are computed round her. Unlike look back it does not end when she is near other sheep: only Leave It (V), a look back, a new course, or her being penned, down or lost ends it. No Come In is offered while he has one; a nip keeps the button's place while one can happen. Failure is any bolt, the timeout included. The scores are `goldTurnPoints` and `goldTurnCost`, tallied with the stand-offs. "TAKE THIS" and "LEAVE IT" are in the shepherd's line table (`Shepherd.Command.TakeThis`, `.LeaveIt`) but no line is recorded, so both are silent for now; the pad flashes the words. The camera already backed out to the default orbit view, or to the top view, when an interaction ends (`CameraRig.stepDuel`); nothing changed there.
- Decision (Claude): the ram's stand-off game keeps its bar and its nip: "the current slider is removed" was read as "this game does not use it".
- Consequences: the plain 1.5 s hold a golden ewe had after Come In is gone. The demo handler still never presses Come In, so a demo run has no turn. The golden replay is unchanged.

## 2026-11-21: The shove goes, and Come In meets a golden ewe
- Decision (Kevin): the shove command goes away. While a golden ewe is inside the dog's full radius of influence (the disc, not the cone) a new button, Come In, appears; pressed, the dog closes the distance to her and the confrontation is triggered. A golden ewe no longer triggers it by being inside the interaction radius. Rams are unchanged.
- Decision (Claude): the shove the player could still give was the pulse from walk on while on easy (arcade pad, and the demo handler). A plain walk on from easy is now the full drive, as it always was on the shepherd pad. The sim's `shove` verb, its settings and the Shift (bark) and Alt (lean) flavoured pulses stay, unreachable from the pad's plain buttons, as decided on 2026-11-20.
- Decision (Claude): the radius of influence is `R_flee` (120 px). Come In (`FlockSim.comeInTarget`, `comeIn`) takes the nearest golden ewe inside it: she turns to face him and holds from the press, he goes straight in at `comeInSpeed` (70 px/s) and her interaction starts at `interactionRadius`, the same close-up and hold as before. Any command calls it off, as does `comeInTimeout` (6 s). It counts as a command. The button is gold, in the nip button's place (the nip keeps the place when both could show), key I. It works in every mode with a golden ewe, not only Gold Rush. The lamb, black sheep, bellwether and yearling still trigger by the radius.
- Decision (Kevin, later the same day): the Come In radius is half the dog's pressure radius, with an overlay of its own. Built as `comeInRadiusFrac` (0.5 × `R_flee`, 60 px; this supersedes "the radius of influence is `R_flee`" above) and a gold ring round the dog (`come_in_ring` in `src/game/view/overlays.ts`): shown while a golden ewe is still on the field, bright while one is inside it or he is on his way in, hidden with the other overlays (O).
- Decision (Kevin, later again): two thirds of the pressure radius, not half: `comeInRadiusFrac` is 2 / 3 (80 px).
- Consequences: the demo handler never presses Come In, so a demo run has no golden close-ups. The golden replay is unchanged (it gives no walk on from easy).

## 2026-11-21: Gold Rush is three groups with a golden ewe in each
- Decision (Kevin): the Gold Rush field has three groups of sheep, one large, one medium and one small, and each group has one golden ewe in it.
- Decision (Claude): the groups are 24, 12 and 6 sheep (`GOLD_RUSH_GROUPS` in `src/game/modes.ts`), 42 in all, three golden ewes and the rest ordinary ewes; no other special is rolled. Two sim settings carry it: the `fixed groups` sizes (`spawnGroupLarge`, `spawnGroupMedium`, `spawnGroupSmall`: the flock spawns as exactly these groups, a bigger group on a wider disc) and `goldenPerGroup` (a seeded pick in every spawn group). The mode also forces the whole-pasture layout, keeps the groups at least 260 px apart (`clusterMinGap`) and has no wanderers, so the three read as three until the dog works them.
- Consequences: `golden` is no longer a one-kind game (it left `MODE_KIND`); this supersedes "twenty golden ewes" in the entry below. With every new setting at 0 the spawn draws are the old ones, so the golden replay and every other mode are unchanged. The "save the best for last" side objective is lost at the first golden ewe penned, as it already is in Sheep Jerky. Gold Rush still has no game of its own.

## 2026-11-21: A one-kind game for every special sheep, and the start menu in two parts
- Decision (Kevin): every special sheep gets a mode of Standoff City's shape, because each is to have a game of its own (to be designed; the stand-off game is to be improved later too). The start menu keeps the two main games, Pasture and Competition, at the top; everything else is a section further down the page, three to a row on smaller cards.
- Decision (Claude): the modes are `golden` (Gold Rush), `lamb` (The Nursery), `black` (Black Sheep Row), `bell` (Bell Town) and `yearling` (Skittish Flats), beside `standoff`: the pasture with 20 sheep, all of that kind, through one sim param, `flockKind` (it replaces the day's `allRams`). The Nursery is ten ewes with a lamb beside each, since a lamb's rule is its mother. Each has its own records page key. The names and blurbs are placeholders of mine. In the lower section the playable games come first and Assault (coming soon) last. The menu scrolls when it does not fit.

## 2026-11-21: The stand-off game, and Standoff City
- Decision (Kevin): when a stand-off occurs the camera zooms in on the dog and the ram and the heel nip becomes a timing game. A bar sweeps from feint (0) to nip (100) and back; the press reads it: nip (the dog bites, the ram squeals and runs), stomp (a near miss, the stand-off starts again), feint (the ram turns and runs). Then the camera goes back to the default orbit or the top view. A fifth start-menu mode, Standoff City (`?mode=standoff`), is the pasture with a flock of 20 rams and nothing else.
- Decision (Claude): Kevin's bands read "top 75% nip, 70 to 75% stomp, below 75% feint"; built as nip at 75 and above, stomp from 70 to 75, feint below 70 (`standoffNipAt`, `standoffStompAt`). The game is for rams only: any other sheep standing the dog off keeps the quick heel-nip button of 2026-11-20, because a ewe holds her ground often enough that a close-up each time would take the pasture over. A ram counts when he is on his stand or has held his ground for `standOffWait`, inside `heelNipReach`.
- Decision (Claude): the game lives in the sim (`FlockSim.standoff`, `updateStandoff`, fixed ticks), so it replays and the demo handler plays it (he presses well inside the nip zone). The field does not freeze: the dog holds where he is with his eye on the ram, the ram is rooted, the rest of the flock and the clock carry on, and a command given meanwhile lands but only moves the dog once the game is over. While it is on, nothing else breaks the ram's stand (not a bark, a lie down or a held walk on). A feint is the ram's old yield (the slow trot for `ramYieldDur`); a nip is the old heel nip (flat out for `heelNipDur`); no press for `standoffTimeout` (8 s) is a feint. A result is held for `standoffShow` (0.9 s) and no new game starts for `standoffGap` (2 s), during which a ram cannot be quick-nipped either. `standoffPeriod` (1.6 s for the full sweep) set to 0 turns the game off.
- Consequences: the close-up is laid over whichever camera is live (`CameraRig.update`'s `duel`), and from orbit it goes back to the default orbit view, not to where the player had dragged the camera. The squeal is the alarm bleat pitched up until `Sheep.Squeal` has a sound. The stomp has no animation or sound of its own yet: the bar and the command flash say it. Standoff City keeps the ram's worth (×3 each) and has its own records (`standoff-3d`).

## 2026-11-20: He is "One Dude", never "the Dude"
- Decision (Kevin): nothing says "the Dude"; the handler is "One Dude" everywhere (the `?` popup's card, tooltips, docs). Older entries below keep the wording they were written with.

## 2026-11-20: Pressure pass: lie down, stand and the eye fade-in
- Context: a sheep straight ahead of the dog at the drive gap (60 px) felt 0.84 under lie down and 0.91 under stand, against 0.69 under walk on; panic is 0.7. Walk on and stand also landed at full strength in one tick (the flock's total pressure doubled off an easy, rose about tenfold off a lie down).
- Decision (Kevin, on Claude's proposal): `lieDownBlock` 1.4 → 1 (0.60 at the gap), `standPress` 1.25 → 1 (0.75 at the gap: his longer reach is what is left of stand), and a new `eyeFadeIn` (0.5 s): after a command changes, what a sheep feels from his eye may only rise at 1 / eyeFadeIn per second. Falls are immediate. The arcade push, bark, shove and the heel nip are not faded.
- Consequences: the golden replay (`test/golden-replay.json`) was recorded before this, so its test sets `lieDownBlock: 1.4, eyeFadeIn: 0` and must still match bit for bit. The `dogPresence` lever's lie-down range is now 0.6 / 1 / 1.6.

## 2026-11-20: Steady is slower than easy
- Decision (Kevin): steady goes a little slower than easy.
- Decision (Claude): a new setting, `steadySpeedFrac` (0.8 × easy's pace), on a steady drive (24 px/s, easy is 30) and a steady flank (44 px/s, the gentle flank is 55). It also slows the drive governor's closing rate the same way. Steady's eye on the sheep is unchanged: it is still easy's.

## 2026-11-20: Keys: ⇧↑ steady off an easy, ⇧↓ stand, J K L
- Decision (Kevin): on the keyboard ⇧↑ sends steady when the dog is on easy, ↓ is still lie down, ⇧↓ is always stand, and J / K / L are get out / get back / look back.
- Decision (Claude): ⇧↑ also sends steady when he is already steady (the sim ignores the repeat) so it never drops him back to easy. U (get out) is gone, L no longer stands him, and Y still sends steady. The rule holds on both pads.

## 2026-11-20: The sheep guide shows everyone on the field
- Decision (Kevin): the `?` popup opens on the Dude and his dog ("a nice varmint"), and also shows the bulls and the wolves.
- Decision (Claude): the order is the Dude, his dog, the sheep, the bull, the wolves. The wolves' card is in every mode and says `Assault only` outside Assault, as a special sheep's card says `not on this course`. The popup's heading is now `Who is on the field`. The drawings are SVG in the Art palette's colours, not renders of the models.

## 2026-11-21: New game is a text button before demo
- Decision (Kevin): the new field icon is out of the icon row. It is a text button, `new`, before `demo` (new, demo, controls). This replaces its place in the entry below.

## 2026-11-20: Two camera buttons; overlays and new field are icons
- Context: the centre stack had grown to three rows of text buttons over the field.
- Decision (Kevin): the handler and dog view buttons are gone, overlays is an icon toggle before new field, and new field is an icon between it and pause (home, overlays, new field, pause). The pad in use is named in green beside the `controls` button, which pulses green by the demo button's rules.
- Decision (Claude, following bark and shove): with no button, the 3 and 4 keys are gone too and C switches between orbit and top. The two cameras stay in the rig and `?cam=handler|dog` still starts on them.
- Consequences: a player on `?cam=handler` or `?cam=dog` has no button lit until they pick orbit or top.

## 2026-11-20: One button line in every view
- Decision (Kevin): orbit view lays the secondary buttons out as top view does: one line beside the camera buttons (icons, then daily / waves / demo / controls) instead of a centred stack.
- Decision (Claude): the handler and dog views (`?cam=` only) get the same line, so there is one layout. The score stays top left outside top view.
- Consequences: the command flash and the banners sit under that line, left of centre, in every view.

## 2026-11-20: Sheep Jerky, a fourth mode
- Context: a course rolls for each special sheep and carries at most one of each, so most runs show one or two of them.
- Decision (Kevin): a fourth start-menu mode, Sheep Jerky (`?mode=jerky`), with two or three of every special kind in the flock and nothing else changed.
- Decision (Claude): "the same" is the Pasture (no drive gates, default flock); each kind draws its own count from 2..3 on the specials' seeded stream (`specialsEachMin` / `specialsEachMax`, 0 = off everywhere else); every lamb gets a mother of its own; with several bellwethers a sheep follows the nearest one in earshot; records are kept under their own page key (`jerky-3d`).
- Consequences: only the first sheep through the gate can earn the bellwether's worth, so at most one of the two or three pays it. The start menu is four cards across.

## 2026-11-20: Heel nip for any sheep standing the dog off
- Context: the heel nip button only came up while a ram was on his stand, which needs the dog advancing inside `ramStandDist` (60 px). Walk-on stops short of that, so on a plain drive the stand never happened (0 s over 8 seeded courses) while the ram and other sheep stood still in front of the dog for long stretches with no button.
- Decision (Kevin): both. Any sheep inside `heelNipReach` of a working dog (a drive, a shove, a stand) that feels him close to its limit (the protest band, or mid-protest) and has not moved for `standOffWait` (1 s) is standing him off: the pad offers the nip and the view turns the sheep to face him. A ram in that state also takes his stand if the dog is inside `ramStandRelease`.
- Alternatives: the ram only; any still sheep in reach whatever it feels (rejected by Claude: on a stalled drive about four sheep are always still in reach, so the button would never go away).
- Consequences: the button shows more often, and for ordinary sheep. A ram now takes his stand on a stalled drive and stays rooted until he is nipped, barked at, lain down to or walked on.

## 2026-11-20: The shepherd pad's pressure row, and heel nip beside the grid
- Context: easy, steady and the stops are one scale (how hard the dog is leaning on the sheep), but they were four unrelated buttons over two rows.
- Decision (Kevin): the shepherd pad's second row is `easy | stand | lie down` and mirrors the dog's state (`pressureOf` in `src/ui/controls.ts`), whatever gave the command (pad, key, demo, or the dog easing himself on a stalled drive or at the end of a flank). On easy, the Easy button gives way to Steady with a green-yellow circle badged on its corner. On steady, the button gives way to two circles (green-yellow, yellow-red). Stopped (stand or lie down, from any level) shows three circles, the third red, with stand and lie down still offered. The circles are indicators, never buttons. Every other command clears them and puts him back to full pace: come by, away, walk on, that'll do, and now also get out, get back and look back (a sim change, `fullPace`, so it holds for the K / U / J keys on the arcade pad too). On the shepherd pad walk on is always the full drive (`walk_on_drive`, `{push: false}`); the short push from tapping walk on while on easy is the arcade pad's only. Stay there has no button and no T key; the sim verb and its tests stay. The grid is three rows: flanks and walk on, the pressure row, `get out | get back | look back`.
- Decision (Kevin): heel nip is no longer under the grid. On both pads it floats just off the left of the grid's third row, only while a nip can happen, flashing orange.
- Alternatives: circles you can tap to step back a level (chosen, then dropped by Kevin); the row as a counter of pad presses instead of a mirror of the dog; the circle in its own slim column instead of a badge; modifiers that leave the pace alone.
- Consequences: there is no button from steady back to easy (give a command, then easy again; ⇧↑ still does it on a keyboard). The entry below still lists stay there, a wide Easy and the T key.

## 2026-11-20: Bark and shove are off the pads and the keys
- Context: neither is a traditional command (border collies work silently); the shepherd pad is meant to be the real set.
- Decision (Kevin): no bark or shove button on either pad and no W / S key. The sim verbs, their settings and their tests stay, unused by the player, so they can come back.
- Alternatives: keeping the keys; keeping shove as the opposite of get back.
- Consequences: the short push from tapping walk on while on easy (the E3 impulse, with its Shift = bark and Alt = lean flavours) is a different mechanic and still works. The entry below still lists bark and shove on the shepherd pad. GDD §4 still describes them.

## 2026-11-20: Two dog pads (arcade, shepherd) and the traditional commands
- Context: the simplified pad of earlier today dropped commands some players want, and the game lacked half of the traditional set (docs/commands-analysis.md).
- Decision (Kevin): two pads, chosen in a popup behind a `controls` button beside `demo`, remembered per browser (`sheep.pad.v1`), arcade by default. **Arcade** is the old three rows of three (come by / walk on / away, come easy / easy / away easy, left down / lie down / right down), each button one fixed command. **Shepherd** has every traditional command: come by, walk on, away, Easy and Lie Down (which follow the flank he is on, as in the entry below), steady, stand, stay there, get out, get back, look back, plus bark and shove. The popup describes every button and plays an animation of it on a small real sim (`src/ui/preview.ts`). New sim verbs, first numbers to be tuned in play: `get_back` (backs off for `backTime`, a drive holds the wider gap for `backHold`), `get_out` (the live flank rides `perimeterMargin × flankWideMult`), `steady` (flank: gentle and wide; drive: easy plus half a get-back), `look_back` (the largest group left behind becomes the flock his flanks and drives are computed round, until it rejoins or he is told again), `stay_there` (a neutral stop on his feet). Keys on either pad: K get back, U get out, Y steady, J look back, T stay there.
- Alternatives: one pad with everything; leaving look back for its own spec (done here in a first form instead).
- Consequences: this supersedes the layout in the entry below (its Easy / Lie Down behaviour and the banner and Escape changes stand). The new verbs count as commands (Quiet Hand, Few words) and have no voice lines yet. The golden replay is unchanged when they are not used. Scoring's line-keeping still judges the whole flock while the dog works a group on look back. The demo handler does not use the new verbs.

## 2026-11-20: The pad: long Easy and Lie Down, Lean becomes Stand, no Bark / Shove buttons
- Context: the pad had twelve buttons (three easy, three lie-down, bark, shove, lean) and banners popped over the middle of the field.
- Decision (Kevin): one long Easy button and one Lie Down button. On a come by or away, Easy keeps the flank and makes it gentle; Lie Down drops the dog turned to that side. Both say only their own name and light together with the flank button. Lean is renamed Stand (sim verb `stand`, settings `standConeExt` / `standPress`; same behaviour) and has a pad button on the left third of the Lie Down row. The Bark and Shove buttons are removed; their keys (W, S) remain, and L is Stand. Banners (strikes, bust, gates, jackpots, objectives) show in the centre stack under the icon row, never over the middle of the field. Escape closes the end card.
- Alternatives: keeping the nine-button grid; dropping the Bark and Shove keys as well.
- Consequences: on a phone Bark and Shove cannot be given (only the shove pulse: Walk on while on Easy). The E3 impulse flavour is still called `lean` (`leanMult` / `leanDur` / `leanDecay`): it is a different thing from the Stand command. The shepherd has no "Stand" line yet, so Stand is silent (`Shepherd.Command.Stand` has no file; the old "Lean" recording is no longer used). The 2026-11-19 entry below still says Lean. See `docs/commands-analysis.md`.

## 2026-11-20: Weld is out of this repository
- Context: this checkout (odhd-reddit) is Kevin's own fork with no Weld hub behind it; the Weld gate, bridge, bug-report dialog and agent setup no longer did anything here.
- Decision: removed the Report bug dialog and the Esc pause menu that hosted it, the `window.__weld` bridge and `?smoke=1` runs, `scripts/t1.sh` and the budgets script, the Weld agents and the `weld-game-debug` skill. The audio runtime stays and moved from `src/weld/audio/` to `src/audio-engine/`. `pnpm check` replaces T1. Asset provenance (`public/assets/*/.weld.json`, `Art/`, `Audio/`) is kept. Entries below are history and still describe the Weld workflow as it was.
- Alternatives: keeping the vendored code unused (dead weight in the bundle and the docs).
- Consequences: no in-game bug reports, no automated performance budgets; audio and assets are placed by hand.

Template:

```
## YYYY-MM-DD: <decision title>
- Context: what problem or question prompted this.
- Decision: what we chose.
- Alternatives: what else we considered and why not.
- Consequences: what this makes easier / harder; follow-ups.
- Work item: <wrk_...> (optional)
```

## 2026-11-20: No swearing in this version of the game
- Context: the prototype's shepherd swore at the dog on mess-ups and muttered on smaller slips (Shepherd.MessUp.*), with a button to switch it off. Kevin: this version of the game is not going for that style of humour.
- Decision: the whole set is out. The shepherd only speaks commands; a mess-up or a slip is heard as the dog's whine, with the same timing as before. Removed: the lines and their rules in src/game/audio/, the swearing button and its saved setting, the Shepherd.MessUp slot, lines and files in public/audio/ (weld-audio.json and weld-dialogue.json edited by hand). The build no longer serves or copies the prototype's shepherd/MessUp.* files (vite.config.ts).
- Alternatives: swearing off by default behind the setting (the lines would still ship); clean replacement lines (none are written or recorded).
- Consequences: the prototype under web/sheep/ still has its swearing and its files. A Weld audio import from the Sheep project would bring the Shepherd.MessUp slot back into public/audio/: drop it again. docs/vision/ snapshots still describe the swearing.

## 2026-11-19: What Bark, Shove and Lean do
- Context: Pete put Bark, Shove and Lean in the game (GDD refinement); they needed behaviour.
- Decision (Pete): Bark = a one-shot startle burst at range (a short threat spike on every sheep in
  a wide radius, eye cone or not; unsticks a standing ram or refusing group; stresses everyone
  nearby). Shove = about 2 s walking straight in on the group in front, ignoring the trail gap,
  then back to the last command. Lean = hold the spot with a longer, stronger eye so the sheep in
  front ease away slowly (the calm option). No special scoring: they count as commands and their
  stress does the rest.
- Alternatives: Bark as a ranged ram-breaker only, or pure flavour; Shove held down; Lean as a
  creep forward; new awards (Never Barked, Leaned In).
- Consequences: the sim gets three new verbs (the golden replay must stay identical when they
  are not used); Bark needs a Dog.Bark sound; the numbers are tuned in play.

## 2026-11-19: The game's design settled with Pete (GDD and roadmap refined after kickoff)
- Context: kickoff seeded docs/gdd.md and .weld/roadmap.toml from the Vision board with every line
  "(proposed)"; Pete went through them on 2026-11-19.
- Decision (Pete):
  - Title: **One Dude and His Dog** (codename Sheep stays).
  - Pillars confirmed as ranked: 1 command the dog never the sheep, 2 a flock that behaves like
    sheep, 3 calm is the skill, 4 arcade score-chasing on top, 5 pick-up-and-play on a phone.
  - Structure: score attack only (seeded courses, daily, waves, records); no campaign.
  - Story: light flavour only (short lines, no cutscenes).
  - Assault (wolf mortars) and the neighbour / "Hump Away!" event are side modes, not the core.
  - Art: the low-poly toy diorama in docs/vision/art-direction.md is the final look.
  - Platforms: web only (desktop and mobile browsers). Controls: touch pad and keyboard, no gamepad.
  - New commands in the game: Bark, Shove, Lean, and Hump Away (neighbour event only); their
    behaviour is still to design.
  - Music: Jason makes it through the Weld audio slots.
  - Roadmap: Prototype is done (the port merged as a4b0d7c); the Vertical slice is the
    Competition trial at final quality.
- Alternatives: a career ladder (village show to national championship), gamepad support, app
  stores, and making the chaos modes core were offered and not chosen.
- Consequences: the Vision canvas still shows these cards as undecided: the canvas decisions need
  recording there too (the CLI has no `vision decide`; an agent with the weld MCP tools or the web
  canvas can). Open questions are listed in docs/gdd.md section 11.
- Work item: wrk_01a1f668ccbc75229a22b5a061feff66

## 2026-11-19: Jason's prototype sound ported; its files served from web/sheep/audio until the Weld slots have them
- Context: Jason built the game's sound into the prototype (web/sheep/lib/sheep-audio.js, files in
  web/sheep/audio/): spoken commands, swearing on mess-ups (with an on/off setting), bleats by
  flock state, the chewing rustle, panting, whines and the field background, all world sounds
  mono and panned to their place on screen. He has claimed the Weld audio slots but not imported
  the takes yet, so public/audio/weld-audio.json is empty.
- Decision: port the rules and numbers verbatim to src/game/audio/ (rules.ts pure and tested,
  backend.ts + grain.ts the Web Audio player, sheep-audio.ts fed read-only from the session each
  0.1 s; jitter from its own seeded Rng). A key Weld's audio runtime has a sound for plays from
  there; every other key plays the prototype file, which a Vite plugin (vite.config.ts
  `protoAudio`) serves at `audio-proto/` in dev and copies into the build, so the files are not
  duplicated in git. Strikes reach the sound through `Session.onStrike` (a wrapper like the
  command hook; the sim is unchanged).
- Provenance: the sound effects are library recordings from Pixabay under the Pixabay Content
  License (sources, authors and edits in web/sheep/audio/sfx/SOURCES.md, copied into the build
  with them). The shepherd's voice is AI-generated speech made with ElevenLabs, not a human
  recording: credit it as such (the build's audio-proto/CREDITS.txt says so).
- Alternatives: copying the mp3s into public/audio/ (a second copy in git, outside Weld's slots);
  importing them through `weld audio` ourselves (the slots are Jason's).
- Consequences: once Jason imports the takes through the Weld audio slots, each key switches to
  Weld's runtime by itself; then delete the fallback (backend.ts, `protoAudio`). The Weld path
  uses the runtime's own gain table and 3D placement, not the prototype's distance chain.
- Work item: wrk_01a1f5feecc8727dbdf996d7e62c7d6a

## 2026-11-19: Three's decoder scripts count as vendor code in the bundle budget
- Context: the game now loads its models through src/assets/loaders.ts in production. three's
  DRACOLoader / KTX2Loader name their decoders with `new URL(..., import.meta.url)`, so Vite emits
  draco_decoder / draco_wasm_wrapper / basis_transcoder `.js` files (~185 KB gzip) into
  dist/bundle/, which scripts/budgets.mjs counted as game JS (290 KB against 256 KB).
- Decision: classify those files as vendor chunks, like three and rapier. The game's own code is
  ~109 KB gzip. The budget itself is unchanged.
- Alternatives: dropping Draco / KTX2 support from the loaders (the asset pipeline may deliver
  either); raising gameJsGzipKB (it would hide real game-code growth).
- Consequences: the emitted decoder files are dead weight on disk (never fetched: the decoders
  come from public/decoders/); a Vite/three-side fix could drop them later.
- Work item: wrk_01a1f5feecc8727dbdf996d7e62c7d6a

## 2026-11-19: The 3D view ported from the prototype; Rapier left unused
- Context: porting web/sheep/3d*.html (renderer + UI) into the three.js template, drawn with the
  16 asset-library models exported from the prototype's own meshes.
- Decision: one view with three modes (pasture | competition | assault; start menu or `?mode=`).
  The sim (src/game/sim/) is a pure boids sim, so the template's Rapier starter (src/game/sim.ts)
  is gone and nothing imports Rapier (the dependency stays in package.json for now). The renderer
  keeps the prototype's look: no tone mapping, Lambert materials of the exported colours (the
  export had swapped them for matte Standard), one shadow-casting sun (1024² map on touch
  devices, 2048² otherwise; the prototype used 2048²/4096²). Models are baked per animated part
  (sub-meshes merged into one vertex-coloured mesh) to keep draw calls inside the mobile budget.
- Alternatives: keeping Rapier for collisions (the sim already does its own); MeshStandard (a
  different, darker look than the art direction's reference pages).
- Consequences: the rapier chunk no longer ships. Re-add it only with a feature that needs it.
- Work item: wrk_01a1f5feecc8727dbdf996d7e62c7d6a

## 2026-11-19: Project created from the Weld threejs-vite template
- Context: starting a new web game for desktop and mobile browsers, coordinated with Weld.
- Decision: plain three.js r187 (exact pin) with the WebGL renderer, Vite + TypeScript, Rapier
  (`@dimforge/rapier3d-compat`) for physics, Vitest for tests; a fixed-timestep loop and a
  seeded RNG so a seed replays a game; budgets sized for mid-range phones; Git + LFS without
  locks, lowpoly art style.
- Alternatives: React Three Fiber (later, if UI-heavy), the WebGPU renderer (not yet on enough
  mobile browsers), the non-compat Rapier build (smaller download, but needs wasm bundler
  plugins and top-level await).
- Consequences: rapier3d-compat inlines its wasm as base64, so its chunk is about 1.6 MB
  gzipped; the bundle budget allows for it. Game logic belongs in `src/game/` sims that run in
  Node tests; rendering only mirrors them.
