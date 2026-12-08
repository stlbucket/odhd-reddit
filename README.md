# A Flock to Talk About

![The shepherd and his dog Doug at the gate, with the flock out on the pasture](Art/icon/banner-source.png)

A daily sheepdog game. You are the shepherd at the gate, and you never touch a sheep: you call real sheepdog-trial commands to your dog, Doug, and he moves a flock in which every sheep thinks for itself. Gather them, drive them out through the gate, and keep them calm, because calm sheep score big and three panics is a bust.

- **On Reddit**: [r/AFlockToTalkAbout](https://www.reddit.com/r/AFlockToTalkAbout/). One new pasture a day, the same for everyone, and one scored run at it.
- **In a browser**: [function-bucket.com](https://function-bucket.com/web/sheep/index.html). The same game with no server behind it.

How to play, for players, is in [reddit/app/README.md](reddit/app/README.md).

## What is in it

- **A flock that behaves like sheep.** A boids model with habits on top: grazing groups, stragglers, alarm that spreads, panic, bulls to go round and a stubborn ram who stands the dog off.
- **A dog you command, not steer.** Come by, away, walk on, easy, steady, lie down, stay there, that'll do. On a one-thumb pad, on the keyboard, or by voice, with the recogniser running on the device.
- **A daily course.** One post a day on Reddit carries that day's field and flock. Each player has one scored run; after that it is free play.
- **Scores a server can check.** The simulation is deterministic: it advances in fixed ticks, takes randomness from one seeded generator and its maths from one library, so a run recorded on a phone replays bit for bit on Reddit's server. The server replays the runs at the top of each board itself.
- **Watch any run.** Every row of a leader board plays back, command for command, from its stored inputs.
- **Lessons built from the same recordings.** Five tutorials and a library of classic runs, each of which can stop at every command and say what it is and why it is given now.
- **One build, any host.** The website and Reddit ship the same `dist/`. The game reads a `Host` whose defaults are the website's; Reddit lays its own values over them.

## Run it

Node 22.12 or later and pnpm 10 or later.

```sh
pnpm install         # exact versions from pnpm-lock.yaml
pnpm dev             # dev server; open the printed URL
pnpm test            # Vitest, in Node
pnpm check           # the gate: manifest, types, lint, tests, production build
pnpm build           # production build in dist/ (relative URLs: host it anywhere)
```

`?seed=<n>` pins a course, `?mode=pasture|competition|assault|standoff` skips the start menu, and `?dev-mode=1` shows the developer's buttons and every game.

## The Reddit version

The Devvit Web app is in [reddit/app/](reddit/app/), with its own npm package and lockfile.

```sh
pnpm reddit:preview  # build, then serve Reddit's page locally, with no Reddit needed
pnpm reddit:check    # the app's type check, lint, build and tests
pnpm reddit:upload   # full check, then upload a new version
```

[reddit/README.md](reddit/README.md) has the rest, and [reddit/docs/plan.md](reddit/docs/plan.md) is the plan it was built to.

## Where things are

| Path | What |
|---|---|
| `src/game/sim/` | The simulation: flock, dog, scoring, courses. No rendering, runs in Node |
| `src/game/` | Sessions, modes, the daily course, run logs and their replay, recorded games |
| `src/game/view/` | The three.js scene that mirrors the simulation |
| `src/ui/` | The page round the canvas: pad, boards, library, tutorials, settings, credits |
| `src/voice/` | Voice commands: the microphone into an on-device recogniser |
| `reddit/app/` | The Devvit app: splash post, board page, server, and Reddit's host config |
| `public/assets/`, `public/audio/` | Models and sounds the game loads |
| `Art/`, `Audio/` | Source versions and records of the assets |
| `docs/` | The design document, decisions, asset sources and third-party notices |

[AGENTS.md](AGENTS.md) is the full guide to the layout and the rules the code keeps.

## Built with

TypeScript, three.js, Vite and Vitest; Devvit Web, Redis and the scheduler on Reddit. Versions are exact in `package.json` and `pnpm-lock.yaml` is committed. To upgrade, change the version, run `pnpm install` and `pnpm check`, and commit both files with a line in `docs/decisions.md`.

## Credits

- The 3D models are built by code that an AI model wrote; none is hand-made. The shepherd's voice is AI-generated speech. The game says so on its credits page.
- The sound effects are recordings from Pixabay, under the Pixabay Content License.
- The dog's commands are from [sheepdog-training.com](https://sheepdog-training.com/).
- The flock model's ideas are from Craig Reynolds's boids (1987) and Strömbom and others' shepherding paper (2014). [docs/boids.md](docs/boids.md) says what is taken from each.
- [docs/asset-sources.md](docs/asset-sources.md) and [docs/third-party.md](docs/third-party.md) have every source and licence.

## Licence

Copyright (c) 2026 Function Bucket. All rights reserved. The source is here to be read; no licence is granted. See [LICENSE](LICENSE), which also says what keeps its own terms.
