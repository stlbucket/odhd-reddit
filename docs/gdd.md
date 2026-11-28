# A Flock to Talk About: Game Design Document

> Living document. Work items link to sections here (`doc:gdd#<section>`), so keep
> headings stable. Record *why* decisions were made in `docs/decisions.md`.

| | |
|---|---|
| Title | A Flock to Talk About (codename `Sheep`) |
| Engine | three.js r187, WebGL, Vite + TypeScript (Rapier is installed by the template but unused) |
| Art style | Low-poly toy diorama: `docs/vision/art-direction.md` (final look) |
| Targets | Desktop and mobile browsers only (function-bucket.com, itch.io), installable to the home screen |
| Controls | Touch command pad and keyboard |
| Created | 2026-11-19 · refined with Pete 2026-11-19 |

> Seeded from the Vision board at kickoff (snapshots in `docs/vision/`),
> then refined with Pete. Ids like `v_7f3k2` are cards and `vdc_…` are decisions. Labels:
> **decided** (Pete, 2026-11-19, in `docs/decisions.md`), **in game** (built and playing on main),
> **(proposed)** (not decided yet).

## 1. Pitch

**decided.** A sheepdog-trial game: you're the handler at the gate, and you never touch a sheep.
You call the dog with real trial commands (come by, away, walk on, lie down, that'll do). He flanks,
holds his eye on the flock and pushes it, and a flock of sheep that each think for themselves
reacts. Gather them, drive them through the gates and pen them. Calm, quiet handling scores big;
rushing, scattering and over-commanding cost you. On top sits an arcade layer: chains, frenzies,
jackpots, awards and shepherd ranks, daily courses and waves. Built phone-first, played on a
one-thumb command pad. (`v_qx6np`)

- Key image: The shepherd and his dog Doug at the gate; every run opens on them, then pulls out to the
  pasture (`v_bskne`, in game).
- The original prototype stays playable at https://function-bucket.com/web/sheep/ and in
  `web/sheep/` as the reference (`v_y8xxj`).

### Pillars
_Ranked: when two pillars pull apart, the higher one wins. **decided**._

1. **You command the dog, never the sheep** (`v_tajgt`): all play goes through the dog, with real
   trial verbs. The dog has his own skills (flanking the herd's perimeter, holding his eye, keeping
   a trail gap on the drive); the skill is reading the flock and timing the call.
2. **A flock that behaves like sheep** (`v_zjh5x`): boids-driven sheep with real habits (grazing
   groups, wanderers, alarm spreading, panic, a gathered flock slowly coming undone); individuals
   differ, and special sheep have personalities.
3. **Calm is the skill** (`v_m6kne`): calm pens score more than rushed ones, long files chain, few
   commands earn Quiet Hand; panics, injuries and strikes cost. Flock stress is always on screen.
4. **Arcade score-chasing on top** (`v_n85qd`): every run ends on a graded card (points, chains,
   frenzy, run multiplier, A–D grades, a shepherd rank, % of a textbook run).
5. **Pick-up-and-play on a phone** (`v_63h29`): landscape thumb pad, home-screen install, seeded
   courses that replay instantly, a demo handler that shows how it's done.

### References
_What we take from each. (proposed: suggested at kickoff, not reviewed yet)_

- **One Man and His Dog (BBC TV)** (`v_a7rhp`): the trial format (outrun, gather, drive, gates,
  pen) and the gentle, dry tone; the top rank's name nods to it.
- **Real sheepdog trials** (`v_d6xmd`): the command vocabulary and the Competition course; footage
  of real trials is the reference for how dog and sheep move.
- **Sheep (2000)** (`v_afncm`): steer the herd, not the unit.
- **Flock! (2009)** (`v_vcp6y`): flock physics as the core toy, score attack.
- **Pikmin** (`v_td87q`): indirect control of a crowd through a few commands.

## 2. Structure

**decided: score attack only, no campaign.** A run is one seeded course, 1–5 minutes against
par. What keeps players coming back:

- **Seeded courses:** every course comes from a seed; replay or share it (in game).
- **Daily course:** one seed per day for everyone (in game).
- **Waves:** endless, scored by points (in game).
- **Records and collection:** bests per course and per flock-size band, run history, the award
  collection, shepherd ranks from Lost Tourist to A Flock to Talk About (in game).
- **Side modes (decided):** comic chaos is optional variety, never the core trial:
  - **Assault:** two-wolf mortar teams shell the flock while you pen it; *battle stations* command
    (`v_3wvws`, in game).
  - **The neighbour (Hump Away!):** now and then the neighbour runs in after a sheep; *Hump Away!*
    sends the dog to chase him off (`v_bsuz6`, Jason's idea; not built yet). Open questions on
    the card: does he scatter the flock or one sheep, and is there a bonus for a fast chase.

## 3. Core loop

**in game.** (`v_e8j2n`)

- **30 seconds:** read the flock → call a flank (come by / away) → stop the dog at the right spot
  (lie down) → walk on → small flanks to steer → watch the stress meter.
- **One run (1–5 min):** outrun → gather (flank round the back until the flock is one bunch) →
  drive (through the gates on a Competition course) → pen (easy at the gate, the sheep file in) →
  that'll do → the end card.
- **Session:** a few runs chasing a rank, the daily course, a new award, or a better % of a
  textbook run.

## 4. Player and controls

**decided: touch command pad and keyboard only (no gamepad).**

| Command | What the dog does | Keyboard | Touch |
|---|---|---|---|
| Come by | flank clockwise round the flock | ← | pad |
| Away | flank anticlockwise | → | pad |
| Walk on | drive the flock forward | ↑ | pad |
| Easy (Come easy / Away easy) | gentler drive; on a come by or away, the gentler flank | ⇧↑, and ⇧↑ again for steady (⇧← / ⇧→ direct) | one long pad button |
| Lie down (Left down / Right down) | stop; off a come by or away he drops turned to that side | ↓ (⌥← / ⌥→ direct) | one pad button |
| That'll do | call off, back to the handler | ⏎ | pad |
| Heel nip | only in a ram's stand-off game (no nip anywhere else since 2026-11-21): the camera closes in and the press is timed on a feint → nip bar (nip +5000, stomp −10000, feint −1000; a nip once the dog is right in makes him bolt, an early nip a fast trot, a feint a slow trot, each short, each halving his boldness; the stomp band grows as the dog creeps in; the bar starts at a random point each time; on a stomp the ram rears up and jumps 10 px at the dog) | space (shift-space for the left-hand button of two) | in game |
| Take this | while a golden ewe, lamb, black sheep or yearling is inside the gold ring round the dog: he goes straight in on her and her game, the turn, starts | space (shift-space for the left-hand button of two) | in game |
| Turn | the game of the golden ewe (one ring, +10000), lamb (two, +50000), black sheep (three, +100000) and yearling (four, +200000); every ring must be hit, the green moving and the marker turning back after each (a yearling's either way at random), and a miss is a short bolt that dies away (the golden ewe's is flat out through her herdlet). The golden ewe's game: the camera goes over the top of her, the dog holds in a corner of the shot, and a marker goes round a ring that is 15% green, once every 1.25 s and up to twice as fast the more worked up she is. On the green she walks away from her herdlet; on the red (or with no press) she bolts through it. Green +10000 and Take This; a bolt −50000 | space (shift-space for the left-hand button of two) | in game |
| Leave it | after Take This and a Turn on the green every command works that one sheep; Leave It gives the dog the whole flock back | space (shift-space for the left-hand button of two) | in game |
| Take these / take those | while a small group (7 to 30 sheep) apart from the main flock is inside the gold ring round the dog: that group becomes his flock (commands, outline), gives way to him directly and ignores the other sheep; the dog circles to the side facing the other sheep and eases it away from them. A line runs from the button to its group. With two groups in reach there are two buttons and no Take This | space (shift-space for the left-hand button of two) | in game |
| Get in | while a group of more than 15 sheep inside the dog's pressure radius, or the group he has taken, is flat enough to split (never the entire herd in one group), at least 1.6 times as long as it is deep with two sheep or more to go each side: he runs flat out across its weak spot, the widest gap along the wall, and drops on the far side. Take These and Take Those are offered on the two halves at once, the field holding still for 2 s for the choice, and for 6 s after; each group on offer is outlined in its button's colour (only a half of 7 to 30 sheep can be taken, and the cut is made to leave two such halves where it can). A round group cannot be split; his pressure flattens it. On a taken group it needs more than ten sheep, and the press lets the group go. A line runs from the button to the weak spot | space (shift-space for the left-hand button of two) | in game |
| Leave these | gives the dog the whole flock back | space (shift-space for the left-hand button of two) | in game |
| Battle stations | Assault only: man the fence guns | B | pad (Assault) |
| **Bark** | new, decided: a one-shot startle burst. Every sheep within a wide radius (bigger than the flee radius) feels a sharp spike of threat for about a second, eye cone or not. It unsticks a standing ram or a refusing group from a distance, but stresses everyone nearby and can tip them into panic | W | keys only (button removed 2026-11-20) |
| **Shove** | new, decided: for about 2 s the dog walks straight in on the group in front of him, ignoring his trail gap, then drops back to his last command. Forces a group stuck at a gate or the pen mouth; high stress, risk of rushed pens | S | none (button removed 2026-11-20, key and the walk-on-from-easy pulse 2026-11-21; the sim verb stays) |
| **Stand** (was Lean, renamed 2026-11-20) | new, decided: the dog holds his spot on his feet: his eye cone reaches further and presses harder, so the sheep in front ease away slowly. The calm alternative to walk on (slow, low stress, good at the pen) | ⇧↓ | pad |
| **Hump Away** | new, decided: neighbour event only, chase the neighbour off | — | pad (event) |

Cameras: orbit and top (C / 1–2); over the handler's shoulder and down the dog's eye are only reachable with `?cam=`. The shepherd
speaks every command (Jason's voice lines, `v_bya97`).

## 5. Systems
_One subsection per system. Code lives in `src/game/` (sim in `src/game/sim/`, pinned by the golden
replay test); the prototype's tuning page (`web/sheep/2d.html`) still holds the designer levers._

### 5.1 Flock
- Purpose: sheep that behave like sheep (pillar 2).
- Rules: boids (separation, cohesion, weak alignment), grazing groups and wanderers, flee from the
  dog's radius and eye cone, alarm spreading, trot and panic, calm-down delay, crowd tolerance;
  special sheep (golden ewe, bellwether, stubborn ram, black sheep, lamb, skittish yearling).
- Tuning: `src/game/sim/settings.ts` (SETTINGS + SHEEP_DEFAULTS); Sheep levers Nerve, Cohesion,
  Restlessness, Character.

### 5.2 Dog and commands
- Purpose: the player's only tool (pillar 1).
- Rules: flanking along the herd perimeter line, fence-hugging, walk-on with a trail-gap governor,
  lie-down variants, heel nip; Bark (ranged startle burst), Shove (2 s close-in push) and Lean
  (stronger, longer eye without moving) as in section 4; Hump Away with the neighbour event.
- Scoring: the new commands get no special rules: they count as commands (Quiet Hand, Few
  words) and their stress does the rest (decided).
- Tuning (proposed, to set in play): bark radius and spike, shove time and closing speed, lean
  eye reach and strength.
- Tuning: Dog levers Presence, Standoff, Sweep, Touch.

### 5.3 Scoring
- Purpose: calm is the skill, arcade on top (pillars 3 and 4).
- Rules: per-sheep tiers (perfect / calm / rushed), chains, frenzy, jackpots (Perfect file, One
  go, Frenzy, Last sheep), strikes and bust, run multiplier from 11 awards and side objectives,
  A–D grades (Calm, Flow, Control, Safety), ranks, % of the textbook run (`v_qc4v9`).

### 5.4 Courses
- Purpose: endless, fair, shareable runs.
- Rules: seeded pasture (fence, gate, pen sized to the flock, tree stands, rocks, bulls); the
  Competition course (4–6 numbered drive gates in order, then the pen); Pasture levers Scale,
  Gate, Approach, Clutter, Strictness (`v_6ny99`, `v_r78fx`).

### 5.5 Sound
- Rules: spoken commands, a whine from the dog on mess-ups (no swearing), bleats by flock state,
  chewing rustle, panting, whines, field background; world sounds mono and panned to the screen
  (`vdc_01a1f608748f7166bd30bf161cd9770f`). Code: `src/game/audio/`.

## 6. Levels and world

### World & places
- **The pasture and its pen** (`v_tnc3e`, in game): a fenced field, one gate, a sandy paddock pen,
  the handler's post, tree stands and rocks outside the working lanes, hills all round.
- **Competition trial field** (`v_r78fx`, in game): numbered hurdle gates on a dashed path; the
  next gate is amber, cleared ones turn green.
- **Procedural, seeded courses** (`v_6ny99`, in game).

### Characters
- **The Shepherd** (`v_j7dec`, in game): the handler, a shepherd in a white spacesuit with a gold visor and a crook, at his post by the gate,
  with a crook. He speaks every command.
- **The dog** (`v_fqfkw`, in game): a border collie; his body follows his travel while his head
  holds his eye on the flock.
- **The flock and its special sheep** (`v_pf38k`, in game).
- **Bulls** (`v_bqem6`, in game): wandering obstacles the sheep go round.
- **Wolves** (`v_3wvws`, in game, side mode): mortar teams in Assault.
- **The neighbour** (`v_bsuz6`, side mode, not built).
- Models: the 16 asset-library models in `public/assets/` (placed by hand; see `docs/decisions.md`).

### Story
**decided: light flavour, no campaign and no cutscenes.** The shepherd's trial season, told only in
short lines: the shepherd's commands, end-card and rank text, maybe a commentator or
rivals. (proposed: who speaks besides the shepherd, and where the lines appear.) (`v_nze9j`)

## 7. Art direction

**decided: the low-poly toy diorama is the final look; polish it, don't replace it.**

A sunny, toy-like British pasture in flat-shaded low poly: faceted round trees, layered hills fading
into haze, chunky box-built sheep, a black-and-white collie and the shepherd in his spacesuit. It must
read from high above on a phone: a white flock on green grass, warm earth at the pen, red flags on
the gate. Cheerful, calm and a little comic.

- Style words (they lead every image prompt): low-poly, flat-shaded, toy diorama, sunny British
  pasture, soft distance haze, chunky silhouettes
- Avoid: photorealistic, gritty, night or dark scenes, neon, heavy outlines, busy textures, gore
- Palette: Sky `#3f7fd0`, Horizon haze `#cfe0ee`, Hill `#6c9a5c`, Rough grass `#c9dcb4`, Wool
  `#f4f2ea`, Sheep face `#2a2522`, Fence post `#7d6341`, Rail `#a0865a`, Gate flag `#d9412f`,
  Golden ewe `#f5c230`, Handler robe `#b9a27c`
- Do: the flock reads as white shapes on green at phone size; one sun, soft shadows; colour
  carries gameplay (gold ewe, blue bellwether, red alarm, amber and green gates); keep the field
  open, trees outside the fence.
- Don't: textures beyond the grass and straw tiles; gameplay colours on scenery; scenery that
  hides the flock.
- Reference cards: `v_fb49u`, `v_gup3x`, `v_x5fnf`, `v_bskne`.

The full art bible is `docs/vision/art-direction.md`; it wins over `docs/style-guide.md` where they
differ.

## 8. Audio

- **The shepherd speaks** (decided, `v_bya97` / `vdc_01a1f604d22c737e80830bf6efc6efcc`): each command
  has its own spoken line (ElevenLabs voice, AI-generated, credited as such). He does not swear: the
  prototype's mess-up lines are out of this version (docs/decisions.md, 2026-11-20). In game.
- **World sounds are mono and pan with the screen** (decided, `vdc_01a1f608748f7166bd30bf161cd9770f`).
- **Flock, dog and field** (in game): bleats by flock state with distance falloff, chewing rustle,
  panting, whines, the field background (Pixabay library recordings).
- **Music** (decided): Jason makes the music for the audio slots (`Music.*`, stings
  `Sting.Chain`, `Sting.Frenzy`, `Sting.Jackpot`). (proposed: where music plays: menus and end card
  only, or also under runs.)
- All sounds move into the audio slots in `public/audio/` (Jason); until then the game plays the prototype's
  files as a fallback.

## 9. UI and UX

All in game (`src/ui/`):
- **Start menu:** Pasture, Competition, Assault.
- **In-run HUD** (`v_y95zw`): score, chain multiplier, strike boxes, flock value, par clock, side
  objectives; settings, reseed, daily, waves, demo, cameras; the command pad (the active command
  lights up, each command flashes); the flock-stress bar; the pause menu (Esc) with Report bug.
- **End card** (`v_gy3mt`): rank, % of a textbook run, count-up, line items, run multiplier, four
  grades, awards, side objectives; history, collection, replay, play again.
- **Phone:** landscape layout, rotate prompt, notch handling, home-screen install.

## 10. Scope and milestones

_Dates only when the team sets them._

### Prototype (done 2026-11-19)
Goal: the core loop playable. Done: the prototype ported to the three.js project, with the
asset-library models, the full UI and Jason's sound, merged to main (`a4b0d7c`).

### Vertical slice (current)
Goal: the **Competition trial** at final quality: art, audio and UI that match the art direction,
playing well on a phone.

Exit criteria:
- A Competition run (gates in order, then the pen) plays start to finish on a mid-range phone
  within the mobile budgets (`.claude/skills/threejs-conventions`).
- Models and textures follow
  `docs/vision/art-direction.md`.
- Every Competition sound comes from the audio slots in `public/audio/` (no prototype fallback), including
  Jason's music and stings.
- Start menu, HUD, command pad and end card at final quality.
- Bark, Shove and Lean are designed and playable.
- The public build is live at function-bucket.com.

### Content complete
Goal: every mode and feature in the game.

Exit criteria:
- Pasture, Competition, Daily and Waves at final quality.
- Side modes in: Assault, and the neighbour event with Hump Away.
- Every special sheep and the bulls in all modes where they belong.
- No placeholder assets or prototype audio left; `web/sheep` no longer needed at runtime.

### Polish and ship
Goal: bugs fixed, performance on target, a build people can play.

Exit criteria:
- No known crash.
- Every pillar holds up in a playtest.
- Mobile budgets met on real phones.
- The web build published and installable to the home screen.

## 11. Risks and open questions

- **Bark, Shove, Lean tuning:** behaviour is decided (section 4); the numbers are set in play, so
  Bark and Shove stay costly and Lean stays the calm choice (pillar 3).
- **The neighbour event:** how often, what he scatters, whether chasing him fast scores.
- **Music placement:** menus and end card only, or under runs too (Jason).
- **Story lines:** who besides the shepherd speaks (a commentator? rivals?), and where.
- **References:** suggested at kickoff, not reviewed.
- **Assault demo:** the demo handler ignores the mortars and busts; fine for a side mode, but the
  demo should not look broken.
- **Real-phone performance:** measured only on a desktop GPU so far.

## 12. Verification
_How agents prove a feature works: Vitest tests next to the code (`pnpm check`), the golden replay
(`src/game/sim/replay.test.ts`) for any sim change, seeded replays with
`?seed=N`, and the dev server's `window.__sheepSound.played()` for sound._
