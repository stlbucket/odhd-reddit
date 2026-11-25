# Later: a faster neighbour search in the sim

Written 2026-11-25. Not planned, not started. A note so the idea can be picked up after the contest, or sooner if Pasture's replay time becomes the thing in the way.

## Why

The server replays a run to verify its score ([plan.md](plan.md), section 7, layer 2), and Devvit ends a request at 30 s. Pasture on Reddit has 80 sheep. Measured on Reddit's server on 2026-11-25 ([spike-b-playtest.md](spike-b-playtest.md), table 2):

| Run | Ticks | Server time | ms a tick |
|---|---|---|---|
| Pasture, 96 s, 54 of 80 penned | 5,754 | 7.7 s | 1.338 |
| Pasture, 275 s, all 80 penned | 16,490 | 20.05 s, stopped short at tick 16,200 | 1.238 |

Par for that course is 285 s, about 21 s of replay. The stop was raised to 26 s to cover it, which leaves four seconds under Devvit's limit. A sim that costs half as much a tick would give that margin back, shorten the wait for a verified score, and let the flock or the clock grow.

The same cost is paid on the phone, every frame, so a faster search also helps the frame rate at 80 sheep (Spike D, not yet measured).

## What is slow, as far as is known

Nothing has been profiled. This is from reading the code.

`neighborsOf(i)` in `src/game/sim/flock.ts` is called once for each sheep on each tick. For one sheep it:

- makes a new object `{ j, d }` for every other sheep, with a distance (`vec2.dist`, a square root) each;
- sorts that whole list nearest first;
- returns all of it, though separation looks only inside `r_sep` (18 px) and alignment inside `r_align` (36 px).

For 80 sheep that is about 6,300 objects made and 80 sorts of 79 items on every tick. The comment above the function already says it is the brute-force form and names a spatial hash as its replacement.

Other loops over the whole flock for each sheep exist too (`herdletOf`, the idle-group adoption near line 2317). They may matter as much; profile before choosing.

## First step: measure

- Profile a Pasture replay of 80 sheep in Node (`node --cpu-prof` on the replay of `src/game/runlog.fixture.json`'s Pasture run) and read off what share of a tick is `neighborsOf`, the sort inside it, and garbage collection.
- If `neighborsOf` is not most of it, this note's plan is wrong: follow the profile.

## Options, cheapest first

| Option | What changes | Runs play out the same? |
|---|---|---|
| 1. No sort, no objects | Keep the brute-force scan, but fill reused typed arrays and sort only what a caller needs in order | Yes, if every caller gets the same neighbours in the same order (see below) |
| 2. Cut off by distance | Return only sheep inside the widest radius any caller uses | Yes, if no caller reads past that radius. Each caller must be checked |
| 3. Squared distances | Compare `dx*dx + dy*dy` against `r*r` and take the square root only for the ones kept | Yes for the comparison (both exact); the kept distances are the same numbers |
| 4. A grid | Sheep are put in cells of about the widest radius once a tick; a query looks at nine cells | Yes only if the result is put in the same order as today's. Otherwise no |

Options 1 to 3 together are likely most of the gain and are a small change. Option 4 is the one that changes how the cost grows with the flock, and matters more past 80 sheep.

## The rule that makes this delicate

A recorded run must replay to the same end, bit for bit (`SIM_VERSION`, `src/game/runlog.ts`). Floating-point sums depend on the order the terms are added in. So a neighbour list with the same members in another order gives a force that differs in its last bit, and the sim is chaotic: the iPhone and the server parted for good 25 s into a run over exactly such a difference (Spike B).

That leaves two honest ways to do it:

- **Keep the order.** The new search returns the same neighbours in the same order as the sort does today, ties included (the sort is stable, so equal distances stay in index order). Then `runlog.test.ts` and `sim/replay.test.ts` pass unchanged, `SIM_VERSION` stays, and those tests are the proof.
- **Change the order and say so.** Bump `SIM_VERSION`, record the fixtures again, and accept that every stored run log of the old version no longer replays. After the daily board is live that means old runs cannot be re-verified or watched (S2), so do this between contests, not during one.

## Before starting

- Find every caller of `neighborsOf` and write down what each reads: how far out, how many, and whether it depends on nearest-first order. One query is shared by all the forces of a sheep (near line 3198).
- Check whether any caller needs the whole flock (cohesion towards a centre, say). If one does, it needs its own cheaper path, not the neighbour list.

## Done when

- A Pasture replay of 80 sheep costs at most half of today's 0.72 to 0.90 ms a tick in Node on the Mac, measured the same way as `docs/decisions.md` 2026-11-25.
- `pnpm check` and `pnpm reddit:check` pass, with the fixtures either untouched or recorded again under a new `SIM_VERSION`.
- One Pasture run on a phone in the Reddit playtest still replays on Reddit's server to a match.

## Not known

- How much of a tick the neighbour search really is.
- Whether every caller can live with a cut-off list.
- What the phone's frame time is at 80 sheep today.
