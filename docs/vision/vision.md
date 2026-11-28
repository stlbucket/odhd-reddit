# Sheep: vision

Codename: `Sheep`.

## Pitch

- **A Flock to Talk About** (`v_qx6np`)
  A sheepdog-trial game: you're the handler at the gate, and you never touch a sheep. You call the dog with real trial commands (come by, away, walk on, lie down, that'll do). He flanks, holds his eye on the flock and pushes it, and a flock of 80 sheep that each think for themselves reacts. Gather them, drive them through the gate and pen them. Calm, quiet handling scores big. Rushing, scattering and over-commanding cost you. On top sits an arcade layer: chains, frenzies, jackpots, awards and shepherd ranks, plus daily courses. Built phone-first, played on a one-thumb command pad.

  Source: the working PoC at https://function-bucket.com/web/sheep/ (2D, 3D, Competition, Assault).

## Pillars

1. **You command the dog, never the sheep** (`v_tajgt`)
   All play goes through the dog, using real trial verbs: come by (clockwise), away (anticlockwise), walk on, easy, lie down, left/right down, that'll do. The dog has his own skills (flanking the herd's perimeter, holding his eye on the flock, keeping a trail gap on the drive), so the skill is in reading the flock and timing the call.
2. **A flock that behaves like sheep** (`v_zjh5x`)
   80 boids-driven sheep with real habits: they graze in small groups, wanderers drift, alarm spreads from sheep to sheep, they panic and bolt, and a gathered flock slowly comes undone if you leave it. Individuals differ (bold vs skittish), and special sheep have their own personalities.
3. **Calm is the skill** (`v_m6kne`)
   The best run is the quietest one. Sheep penned calm score more than rushed ones, and a long unbroken file is a chain. Few commands earns Quiet Hand, and never lying the dog down earns On Your Feet. Flock stress is always on screen. Panics, injuries and strikes cost you.
4. **Arcade score-chasing on top** (`v_n85qd`)
   Every run ends on a graded card: points, chain and frenzy bonuses, a run multiplier built from awards and side objectives, A–D grades for Calm, Flow, Control and Safety, and a shepherd rank from Lost Tourist up to A Flock to Talk About. Score is shown as a % of a textbook run, with daily seeds, waves and a collection to chase.
5. **Pick-up-and-play on a phone** (`v_63h29`)
   Built phone-first: a landscape command pad you can work with your thumbs, and it installs to the home screen for full screen. Seeded courses replay instantly, and a demo handler shows new players how a run is done.

## Visual targets

_No visual target yet._

## Decisions

### Audio (`audio`)

- Every sound with a source in the world (dog, sheep, shepherd, gate and other characters) is mono and pans left/right with where its source is on screen as it moves. Ambient background, music and stings are not positioned. (`vdc_01a1f608748f7166bd30bf161cd9770f`, 2026-11-19 22:58 UTC by Jason's agent)
  Chosen: `v_vhqc2` Rule: world sounds are mono and pan with the screen
  Why: Jason: for all audio in this game, if it's coming from a source like the dog, sheep, etc. save it as mono and as it moves on the screen pan it left/right; this doesn't apply to the overall ambient background. Make that a rule.
- The shepherd speaks: each command-pad button plays its own spoken line, and when the dog really messes up (bolting far from the flock) he swears at it. The swearing can be turned off in settings. (`vdc_01a1f604d22c737e80830bf6efc6efcc`, 2026-11-19 22:54 UTC by Jason's agent)
  Chosen: `v_bya97` The shepherd's voice
  Why: Jason: have it triggered by the buttons corresponding to each sound; put the mess-up lines in so if the dog is really screwing up, like running way away, you'd play them, with the option of disabling if we need to.

## Open topics

- Pitch & pillars (`pitch`)
- References (`references`)
- Art style (`art`)
- Characters (`characters`)
- World & places (`world`)
- Gameplay (`gameplay`)
- Story (`story`)
- UI (`ui`)
