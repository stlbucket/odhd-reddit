# Later: a replay chained across several jobs

Written 2026-11-25. Not planned, not started. This is the "sliced replay" of [plan.md](plan.md) (Q17), listed there as the last resort. A note so it can be picked up if one replay ever has to run longer than one server request allows.

## Why

The server replays a run to verify its score, and Devvit ends every request at 30 s, scheduled jobs included. Measured on Reddit's server on 2026-11-25: Pasture at 80 sheep costs about 1.24 to 1.34 ms a tick, so 26 s of replay (the server's own stop) covers about 20,000 ticks, five and a half minutes of play ([spike-b-playtest.md](spike-b-playtest.md), table 2).

That is enough for today's game. Chaining is for what would not fit:

- a bigger flock, or a longer clock;
- a slower day on Reddit's server;
- a game mode whose runs are long by design.

Try [a faster neighbour search](later-faster-neighbour-search.md) first: it is less work and helps the phone as well.

## What Devvit gives us

From Reddit's docs export (`developers.reddit.com/docs/llms-full.txt`, read 2026-11-25):

| Fact | Source |
|---|---|
| `scheduler.runJob({ name, data, runAt })` from `@devvit/web/server` starts a one-off job from server code. The task is declared in `devvit.json` with an endpoint under `/internal/` and no `cron` | Scheduler page |
| `runAt: new Date()` runs it at once | The docs' own migration example |
| A scheduled job has the same 30 s limit as any request | The Redis migration example: "To avoid the 30-second execution timeout…", and its handler stops itself at 20 s |
| The pattern the docs recommend for long work is "daisy chaining": the job does a chunk, then calls `runJob` on itself with a cursor in `data`, until done | The same example |
| Up to 60 `runJob` calls and 60 deliveries a minute for one installation | Scheduler, Limitations |
| A job made in code survives a new app version; its handler must still be there | Scheduler, "Managing recurring jobs across deployments" |
| In the local test harness scheduled jobs do not fire | Testing page |
| Whether a job that fails or times out is run again | **Not stated.** Assume it is not |

## The shape

1. `/api/run` stores the run's log and marks the run `unverified`, as in the plan. It starts the first job with `{ runKey }` and answers the player at once.
2. The job loads the run's log and, if there is one, the saved state of the replay so far.
3. It replays ticks until it is done or about 20 s have passed, looking at the clock every so many ticks as `judgeRun` does today.
4. Not done: it saves the replay's state and the tick it reached, calls `runJob` on itself with the same `runKey`, and returns.
5. Done: it reads the score, compares it with the claim, marks the run `verified` or `failed`, updates the board, and deletes the saved state.

A run that is never finished stays `unverified`: shown without a tick, never first place. A lost job can only leave a score unverified, never wrongly verified.

## The hard part: saving a replay half-way

Today `replayRun` (`src/game/runlog.ts`) builds a session and steps it from tick 0 to the end in one call. Nothing can stop a sim and start it again later. Chaining needs exactly that, and the restored sim must carry on bit for bit, or a chained replay would differ from the phone's own game for a reason that has nothing to do with cheating.

What would have to be saved:

- every field of `FlockSim` that the next tick reads: the sheep, the dog, bulls, obstacles, objectives, timers, strikes, the score's running parts, and the many small pieces of state the behaviours keep between ticks (`src/game/sim/flock.ts` is about 4,000 lines);
- the random number generator's state (`src/core/rng.ts`);
- the session's own: the fixed-step loop's tick, the demo handler if it was driving, where the replay is in the log's inputs.

Two ways to get there:

| Way | How | Risk |
|---|---|---|
| A. Save and load written by hand | `FlockSim.save()` gives plain JSON; `FlockSim.load()` builds a sim from it | A field forgotten is a silent difference. Every later change to the sim must remember it |
| B. Replay from the nearest checkpoint the phone sent | No save at all: the phone would send its whole state at intervals, and each job would start from one | The server would be trusting the phone's state, which is what replay exists not to do. Not acceptable as verification |

So it is A, with a test that makes forgetting a field impossible to miss:

- **The test.** For each recorded run in `src/game/runlog.fixture.json`: replay it whole, and replay it again saving and loading at every Nth tick (and at awkward ticks: during a strike, a panic, a shed, while a sheep is in the gate). Both must reach the same fingerprint. Run it with several values of N.
- **Numbers must survive JSON.** A double written by `JSON.stringify` and read back is the same double, but `NaN`, `Infinity`, `-0`, `undefined`, typed arrays, `Map`, `Set` and class instances are not kept. Each must be found and handled.
- **Object identity.** Where the sim holds one object in two places (a sheep and its group's leader, say), the saved form needs ids, and loading must join them up again.

## Where the saved state lives

- Redis, one key for each run being verified, deleted when done. Redis takes 5 MB a request; a sim of 80 sheep should be tens of kilobytes, to be measured.
- The key carries the `SIM_VERSION` and the tick. A job that finds a state of another version starts again from tick 0.
- The job checks that the saved tick is the one it expects before going on, so two jobs for one run cannot both advance it. `runJob` twice for one run must be harmless.

## Limits to design for

- 60 jobs a minute for the installation: verify the top scores, not every run, or queue them.
- No stated retry: a recurring job once a minute that restarts any run stuck in "verifying" for more than a few minutes.
- A new app version in the middle: the saved state's `SIM_VERSION` decides whether it can go on.

## Done when

- The save-and-load test above passes for both fixture runs at several intervals.
- A Pasture run too long for one request is verified on Reddit's server across two or more jobs, and its score and fingerprint are the phone's.
- Killing a job half-way leaves the run `unverified` and the sweep finishes it.

## Not known

- How big a saved sim is.
- How long `runJob` with `runAt: new Date()` really takes to deliver.
- Whether Devvit retries a failed job.
- How much of `FlockSim`'s state is awkward to save. Nobody has listed it.
