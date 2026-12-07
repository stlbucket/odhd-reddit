# The Reddit version

The game runs on Reddit as a Devvit Web app, from this repo: the same build that goes to function-bucket.com, which lays itself out upright when Reddit's host config tells it to (`app/src/host/`, read by the game's `src/ui/host.ts`). The website's build has no config and runs as the website. The app is in [app/](app/); how to run and publish it is below. The rest of this folder is the plan.

## The app

| What | Where |
|---|---|
| Devvit app `one-dude-and-his-dog` (splash post, hand-off page, probe page) | [app/](app/), its own npm package |
| The game it shows | this repo's `dist/`, copied to `app/public/game/` by `pnpm reddit:copy` (generated, not committed), with the host config (`host.js`) added to the copy |
| See Reddit's page in a browser, without Reddit | `pnpm reddit:preview` (builds, copies, serves the copy; add `--port N` to pick the port) |
| Playtest in the private dev subreddit | `pnpm reddit:playtest` (builds, copies, runs `devvit playtest`; keeps running and prints the link) |
| Upload a new version | `pnpm reddit:upload` (the full `pnpm check`, copy, `devvit upload`) |

First time on a machine: `npm ci` in `app/`, and `npx devvit login` with the Reddit account that owns the app. While a playtest is running, `pnpm reddit:copy` in another terminal puts a new build in front of it. Submitting the app for Reddit's review (`npm run launch` in `app/`) is Kevin's call, never an agent's.

## Planning

Plans for shipping the sheepdog game as a Devvit Web app on Reddit and entering Reddit's Game of the Day Hackathon (deadline **Tuesday 8 December 2026, 6:00 pm Pacific**). Written 2026-11-18, before the app existed.

| Doc | What it holds |
|---|---|
| [docs/plan.md](docs/plan.md) | The plan, trued up 2026-11-23: where things stand, what is left (must, should, cut), architecture, daily course, leaderboards and verification, onboarding, schedule, risks, submission checklist, decisions and open questions |
| [docs/contest.md](docs/contest.md) | The hackathon: dates, prizes, judging criteria (quoted), submission requirements, what the judges say they want and do not want |
| [docs/platform-notes.md](docs/platform-notes.md) | What Devvit Web allows and forbids, with the limits that shape the plan, and how to wire the Devvit MCP server into Claude Code |
| [docs/spike-c-playtest.md](docs/spike-c-playtest.md) | Spike C, done 2026-11-23: the playtest post that settled that expanded mode does not turn to landscape or go full screen (results in platform-notes.md) |

Start with section 2 of [docs/plan.md](docs/plan.md) (where things stand) and the open questions in its section 12.
