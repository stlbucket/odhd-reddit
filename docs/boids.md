# Boids: where the flock model's ideas come from

Written 2026-11-27. The sheep in this game move by a flocking model of the kind Craig Reynolds called "boids". This file names the original publication, says what the game takes from it and from one later paper, and says why that is not a licensing or plagiarism problem. Where the assets come from is in `docs/asset-sources.md`.

## The original publication

Craig W. Reynolds. "Flocks, Herds, and Schools: A Distributed Behavioral Model." *Computer Graphics* 21(4) (Proceedings of SIGGRAPH '87, Anaheim, California), July 1987, pages 25 to 34. ACM. DOI `10.1145/37402.37406`.

- Reynolds' own page on it: https://www.red3d.com/cwr/boids/
- "Boid" is his word for a simulated bird-like object ("bird-oid").
- How this was checked: Reynolds' page was read on 2026-11-27 and confirms the title, SIGGRAPH '87 and the year. The volume, issue, pages and DOI are given from memory: ACM's page refused an automated read. Check them against the ACM page before quoting them in anything formal.

## What the paper says

Each animal steers by itself, from what is near it. Nothing steers the flock as a whole: the flock's motion comes out of the sum. Reynolds' page names the three rules:

| Rule | In his words |
|---|---|
| Separation | "steer to avoid crowding local flockmates" |
| Alignment | "steer towards the average heading of local flockmates" |
| Cohesion | "steer to move toward the average position of local flockmates" |

## What the game takes from it

The three rules, as three forces on each sheep, in `src/game/sim/flock.ts` (ported from `web/sheep/lib/sheep-sim.js`, where the settings are grouped under "Boids"):

| Rule | Function | How the game's differs from the plain rule |
|---|---|---|
| Separation | `separation()` | Push away from each neighbour inside `r_sep`, stronger the nearer, capped by `minSep` so two sheep on one spot do not fly apart |
| Cohesion | `cohesion()` | Toward the mean position of the `cohN` nearest sheep, a count and not a radius, eased by `cohScale` so a group settles loose and does not crush; a grazing sheep only feels its own group |
| Alignment | `alignment()` | Toward the mean heading of neighbours inside `r_align`, kept weak (`w_align` 0.3: "sheep are not starlings") and off for sheep nobody is pressing |

Everything else a sheep does is the project's own and not in the paper: fear of the dog and his eye, boldness, panic, grazing groups, the ram's stand, the draw of a gate, special sheep, obstacles, scoring. `docs/sheep-behavior.md` is the record of those rules.

## The second source: the shepherding paper

Daniel Strömbom, Richard P. Mann, Alan M. Wilson, Stephen Hailes, A. Jennifer Morton, David J. T. Sumpter and Andrew J. King. "Solving the shepherding problem: heuristics for herding autonomous, interacting agents." *Journal of the Royal Society Interface* 11(100): 20140719, 2014. DOI `10.1098/rsif.2014.0719`. Open access.

- What the game takes: one test. `isCohesive()` in `flock.ts` calls the flock gathered when every sheep is within `r_sep × N^(2/3)` of the flock's centre, the paper's `f(N)`. Gathered, the dog drives; not gathered, the stragglers are collected first. The paper's "collect, then drive" is also how the early design notes (`.claude/sheep/brainstorming/`) describe the dog's job, and its numbers were their starting values.
- How this was checked: the journal's page refused an automated read on 2026-11-27, so the authors, volume and article number are from memory, and "open access" (believed to be CC BY) is not confirmed. Check before quoting formally.

## Licensing and plagiarism

- **No code was copied.** The flock code is the project's own, written for it. It contains no code from Reynolds, from the Strömbom paper's authors or from any boids library, and the repo depends on no flocking package (`package.json`).
- **Ideas are free to use.** Copyright protects a paper's text and figures and a program's code, not the method they describe. A flocking rule or a formula from a published paper may be implemented by anyone. No patent on boids is known to apply, and one filed in 1987 would have run out long ago.
- **Plagiarism is about credit, not permission.** It would be plagiarism to pass these ideas off as the project's invention. The fix is to say where they came from: this file does, and the game's credits carry one line for each paper (`PAPERS` in `src/ui/credits.ts`, since 2026-11-30).
- **Nothing else is owed.** Neither paper asks for a fee, a notice in the product or permission. If the Strömbom paper's text or figures were ever reproduced (they are not), its open-access licence would ask for attribution.

## For the credits

- Flocking after Craig W. Reynolds, "Flocks, Herds, and Schools: A Distributed Behavioral Model", SIGGRAPH 1987.
- The gathered-flock test after Strömbom et al., "Solving the shepherding problem", J. R. Soc. Interface, 2014.
