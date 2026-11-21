# Dog commands: what we have, what tradition has, what is missing

Written 2026-11-20. Compares the game's command set (after the pad changes of the same day: one long Easy button, a Lie Down button, Lean renamed Stand with its own button, no bark / shove buttons) with the traditional set described at [sheepdog-training.com: Traditional sheepdog commands](https://sheepdog-training.com/traditional-sheepdog-commands-for-farmer-and-shepherd/). This is analysis, not a decision: nothing here is settled until it goes in `docs/decisions.md`.

**Update, later on 2026-11-20:** the missing commands in section 3 (get back, get out, steady, look back, stay there) were built in a first form and put on a new shepherd pad; the old nine-button pad came back as the arcade pad. See the decision "Two dog pads (arcade, shepherd) and the traditional commands". Sections 1 and 2 below describe the game as it was before that.

## 1. The commands we have

"Hidden" means the player has no pad button for it: it is reachable only by key, by a modifier, by context, or not at all.

### On the pad

| Command | What the dog does | Pad | Key |
|---|---|---|---|
| Come by | flanks clockwise round the flock, along the herd perimeter line | button | ← |
| Away | flanks anticlockwise | button | → |
| Walk on | drives: walks in on the flock from behind, down to a standoff distance | button | ↑ |
| Easy | off a flank: the slow drive (slower walk on). On a come by or away: keeps the flank and makes it gentle | long button | ⇧↑ |
| Stand (was Lean) | holds his spot on his feet with a longer, stronger eye; the sheep in front ease away slowly. Held, like lie down | button (left third of the Lie Down row) | ⇧↓ |
| Lie down | stops and drops. Off a come by he drops turned left, off an away turned right; a repeat keeps the side | button (right two thirds) | ↓ |
| That'll do | recall: leaves the sheep and returns to the handler | button | ⏎ |
| Heel nip | dives at the heels of a sheep that is standing him off, then goes back to his command. Not counted as a command. A ram standing him off starts the stand-off game instead (2026-11-21): the press is timed on a bar | button, shown only while a nip is possible; the bar's own button in a stand-off | N |
| Battle stations | Assault only: runs to a fence gun that bears on a wolf | button (Assault) | B, ⌘⇧B, Ctrl⇧B |

### Hidden

| Command | What the dog does | How it is reached |
|---|---|---|
| Come easy / Away easy (sent directly) | the gentle flank, from any command, said as "COME EASY" / "AWAY EASY" | ⇧← / ⇧→. The Easy button reaches the same state but only from a flank |
| Left down / Right down (sent directly) | lie down with the eye turned to that side, said as "LEFT DOWN" / "RIGHT DOWN" | ⌥← / ⌥→. The Lie Down button picks the side from the flank |
| Bark | a startle burst (about 1 s): every sheep in a wide ring jumps, eye or not; high stress | W. No button since 2026-11-20 |
| Shove | for about 2 s walks straight in on the sheep in front, ignoring his gap, then resumes his command; high stress | S. No button since 2026-11-20 |
| Impulse: shove / bark / lean (the pulse is still called lean; it is not the Stand command) | walk on given while the dog is on Easy is not a change of command: he fires a short pressure pulse and stays on Easy | ↑ on Easy = shove pulse; ⇧click or ⌥⇧↑ = bark pulse; ⌥click or ⌥↑ = lean pulse |
| Hump away | designed (GDD §4: chase the neighbour off, neighbour event only). The shepherd has a voice line slot for it, but there is no sim verb and no event yet | not reachable |

Phones have no keys, so on a phone bark, shove, the direct variants and the bark / lean impulses cannot be given at all. Only the shove impulse (tap Walk on while on Easy) survives there.

Not dog commands, listed so they are not mistaken for one: F ends the run, R restarts, P pauses, A runs the demo handler, C / 1–4 change camera.

## 2. Against the traditional set

| Traditional (alternates) | Meaning on the page | In the game | Verdict |
|---|---|---|---|
| Come-bye | flank clockwise | Come by, clockwise | have it, same sense |
| Away (Away-to-me) | flank anticlockwise | Away | have it |
| Lie-down (Stand, Stop) | stop; lying or standing does not matter. A softer voice means slow rather than stop | Lie down, Stand | have both stops (our Stand also presses harder than a real one). No graded stop |
| That'll do | recall to the handler; also used to pull a dog that has drifted wide on a drive back in behind the stock | That'll do | have the recall. The "pull back in behind" use is missing |
| Walk-up (Walk-on, Get-up) | move closer and put pressure on | Walk on | have it |
| Steady (Take-time) | slow down, and put more distance between dog and stock | Easy | partly: Easy slows him, it does not widen the gap |
| Get back (Go back) | go further back from the stock; for a dog that has come in too close, e.g. in a pen | none | **missing** |
| Get out (Out) | go out wider from the stock while flanking | none (Come easy / Away easy are gentler, not wider) | **missing** |
| Look back (Look) | look round for stock left behind, then go and fetch them; the double gather | none | **missing** |
| Stay there | hold your place; the backup when the stop is ignored | none (Lie down covers it: our dog never ignores a stop) | missing, low value |

Going the other way, the game has things tradition does not name: bark, shove, heel nip, the side-turned lie down, battle stations and hump away. Those are our own (owner decisions of 2026-08-24, 2026-11-18 and 2026-11-19) and are fine as game verbs. The page itself says the words are the handler's choice; what matters is that each means one thing.

## 3. What we are missing, and how we would add it

Ordered by how much each would add to play.

### 3.1 Get back: more distance behind the flock

- **What it is**: the dog backs straight off the sheep without changing his job.
- **Why it matters here**: pressure in the sim is distance. Today the only ways to take pressure off are Lie down (stops the drive dead), That'll do (abandons it) or a flank (moves him sideways). There is no "same job, less pressure", which is exactly what the pen mouth and a tight gate ask for.
- **How to add it**: a one-shot modifier like shove, not a held state. On walk on / easy it raises `driveDist` by a step (it already resets to `R_drive` only on a reposition, so the wider gap would hold through a lie down / walk on rhythm). On lie down or stand he gets up, retreats a step along his bearing from the flock centre and drops again. Capped at a maximum standoff.
- **What it dictates**: `driveDist` gets a ceiling as well as its floor (`R_driveMin`); the trail-gap governor must not creep him straight back in (hold the wider gap for a few seconds or until the next walk on); a voice line `Shepherd.Command.GetBack`; a pad slot. It is the mirror of shove, so the two should share one envelope and one tuning group. Scoring: counts as a command, nothing else (same rule as bark / shove / stand).

### 3.2 Get out: a wider flank

- **What it is**: on a come by or away the dog swings out and takes the flock on a bigger ring.
- **Why it matters here**: the flank rides the herd perimeter line at `perimeterMargin`. A tight flank near skittish sheep splits them; the only softer option is Come easy, which is slower, not wider. A wide flank is the classic answer and gives the player a second axis (speed and radius) instead of one.
- **How to add it**: a flank option beside `easy`, e.g. `setCommand('come_by', { wide: true })`, a dog-state field `flankWide` and a multiplier on the perimeter margin while it is set. Cleared by any other command, as `flankEasy` is.
- **What it dictates**: the wide ring must still respect the fence (fence hugging already exists; a wide ring will meet the fence far more often, so the hug has to win cleanly); the first-corner waypoint logic (C10) must use the wide margin; the fetch takes longer, so par times and the "Steady Away" count need a look; `displayCommand` and the pad highlight need the third flank variant. On the pad this fits the pattern just adopted: a long **Out** button that, like Easy, modifies the live flank and lights with it. Voice line `GetOut`.

### 3.3 Steady: slow down and give ground

- **What it is**: on the page, Steady means slower **and** further off. Our Easy is slower only.
- **How to add it**: no new verb. Let Easy also ease the standoff out a little (a fraction of the Get back step) when it is given on a drive. If 3.1 exists this is a one-line coupling.
- **What it dictates**: Easy becomes more forgiving at the pen, so the "rushed pen" penalties and the calm / perfect pen tiers may need retuning. Worth trying only after 3.1 is in, behind a setting, and checked against the golden replay.

### 3.4 Look back: the double gather

- **What it is**: the dog leaves the group he has and goes back for sheep left behind.
- **Why it matters here**: this is the only missing command that is a new *situation* rather than a new pressure setting. Today every flank and drive is computed round one flock centre and one hull. A split-off group or a wanderer is fetched by hand, with flanks the sim aims at the main body.
- **How to add it**: a verb `look_back` that retargets the dog: pick the largest cluster of sheep not in the group he is working (the grazing-group / cluster data is already there), make its centre and hull his flank and drive reference until it rejoins or the player gives the command again to switch back. On the pad it is a context button like heel nip: shown only while a second group exists.
- **What it dictates**: the dog needs a "working group" distinct from "the flock" throughout `stepDog` (flank ring, drive line, stall watch, hull distance), which is the largest change on this list; the overlays must show which group he is on; the held-back group needs a rule for what it does unattended (drift, graze, follow). It also opens content: a Competition course with a deliberate second packet of sheep is the trial "double gather", and a natural objective ("Nobody left behind"). This is a feature, not a tweak: spec it on its own.

### 3.5 Stand and Stay there: stop without lying down

- **What it is**: Stand is a stop on his feet; Stay there is "hold that spot".
- **How it maps**: done on 2026-11-20: Lean was renamed Stand and given a pad button. It is a standing hold, but with a longer, stronger eye than a real stand: the sheep in front ease away. A traditional Stand is neutral (stopped, on his feet, normal eye).
- **Recommendation**: nothing more to add. Watch in play whether Stand's extra pressure (`standConeExt`, `standPress`) surprises players who expect a plain stop; if so, lower those two numbers rather than add a verb. Stay there only exists in real life because dogs disobey; ours does not.

### 3.6 The graded stop and the "cheat card" recall

- **Graded stop** (soft voice = slow, firm = stop): a pad cannot carry tone. Easy and Lie down already split this into two buttons, which is the page's other accepted style (a separate Steady). Nothing to add.
- **That'll do as a pull-in on the drive**: a real handler uses a half recall to bring a wide-drifting dog back behind the stock. Our dog does not drift wide on a drive, so there is nothing to correct. It would only matter if we ever add dog imperfection (see 4).

## 4. Adjustments this points at, beyond the new verbs

- **Bark and shove are now keyboard only.** On a phone they are gone (GDD §4 now says so). Either they stay desktop extras, or they come back in another form (for example a long press on Walk on for shove). Get back and Get out raise the same question, so the pad needs one rule for "modifier" commands. The Easy / Lie Down pattern (a long button that modifies the live command and lights with it) extends cleanly to **Out** and **Back**: five rows on the pad instead of three.
- **A distance axis.** Get back, Get out and Steady are all the same idea: the handler controls how far off the dog works. The sim has the levers (`R_drive`, `R_driveMin`, `perimeterMargin`) but they are fixed per difficulty. Making them player-driven is the single biggest change to how the game plays, and it makes calm, low-stress runs a matter of skill rather than patience.
- **Direction words.** Our come by is clockwise, matching the page. The page warns that left / right swaps when the dog is on the far side of the stock; our Left down / Right down are named from the pad's columns. Now that the Lie Down button picks the side itself, those two words only reach the player through the ⌥ keys and the voice lines, so it is cheap to leave them.
- **Command count scoring.** Quiet Hand and Few words count commands. More verbs mean more commands per run for the same result. If Out and Back are added as modifiers of a live command, consider counting them as half, or not at all when they do not change the dog's job, as repeats are free today.
- **Voice lines.** New lines needed for whatever is adopted: `GetBack`, `GetOut`, `LookBack` (and `Steady` only if Easy is ever renamed). Stand needs one too: the old "Lean" recording is no longer used, so Stand is silent until a line is recorded. Hump away already has its slot and no game behind it.
- **A dog that can be wrong.** Half of the traditional set (Stay there, the firm stop, the cheat-card recall, "send him back further than he was") exists to correct a dog. Ours obeys perfectly. A dog with keenness (creeps in on a long drive, cuts a flank when excited) would make Get back and Get out necessary rather than optional. That is a design direction to decide before, not after, adding them.

## 5. Suggested order

1. Decide the pad rule for modifier commands and what happens to bark / shove on phones.
2. Get back (small, mirrors shove, immediately useful at the pen).
3. Get out (small in the sim, needs fence and par checks).
4. Try Steady's "give ground" on Easy behind a setting.
5. Look back as its own spec, with a double-gather course.
