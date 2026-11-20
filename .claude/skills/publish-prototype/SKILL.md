---
name: publish-prototype
description: Make a requested change to the Sheep game, build it, copy the build into the sheep-prototype repo and push it so it goes live on GitHub Pages (function-bucket.com). Use for "/publish-prototype <what to change>", "publish the prototype", "push this to the pages site", "put that on function-bucket", or when Kevin is remote and wants to see a change on his phone. With no change described, it publishes the game as it stands.
argument-hint: "[what to change]"
---

# /publish-prototype: change, build, publish to GitHub Pages

Kevin runs this when he is away from the machine. He cannot look at a local dev server, so the only way he sees the result is the live site. Carry the whole thing through to a live URL without checking in, unless the request is truly ambiguous or a step below says to stop.

## The two repos

| What | Where |
|---|---|
| Game source (this repo) | `/Users/buckfactor/claude/projects/odhd-reddit` |
| Published site | `/Users/buckfactor/claude/projects/sheep-prototype` (`git@github.com:stlbucket/sheep.git`, branch `main`) |
| Where the build lands | `sheep-prototype/web/sheep/` (a mirror of this repo's `dist/`) |
| Live game | `https://function-bucket.com/web/sheep/index.html` |

GitHub Pages serves the `main` branch of `stlbucket/sheep` from the repo root (legacy build, no Actions workflow), so a push to `main` is the deploy.

## Steps

1. **Make the change** (skip when no change was asked for). Work in this repo as usual: follow `AGENTS.md`, put gameplay logic in the sim, add or update tests next to the code.
2. **Check it.** Run `pnpm typecheck`, `pnpm lint` and `pnpm test` in this repo. Fix what the change broke. If something still fails, stop and report: never publish a build that fails its checks.
3. **Build.** Run `pnpm build` in this repo. It writes `dist/`. A plain build is the one that ships (the `__weld` bridge is stripped); never copy `dist-smoke/`.
4. **Bring the site repo up to date.** In `sheep-prototype`, run `git pull --ff-only`. If it is not on `main`, or the pull fails, stop and report.
5. **Copy.** In `sheep-prototype`, run `npm run sheep:copy`. It rsyncs `../odhd-reddit/dist/` over `web/sheep/` with `--delete`, so `web/sheep/` is never edited by hand: anything put there directly is lost on the next copy.
6. **Commit and push.** In `sheep-prototype`, stage only the build: `git add web/sheep`, then commit and `git push origin main`. Leave any other uncommitted file in that repo alone. The message is a short lowercase phrase saying what changed for a player, in the style of that repo's log (`no swearing`, `pasture bed`). If `git status` shows nothing to commit, the build is identical to what is live: say so and skip to the report.
7. **Wait for Pages.** Poll `gh api repos/stlbucket/sheep/pages/builds/latest` until `status` is `built` and `commit` is the SHA you pushed (usually under two minutes). On `errored`, report the `error.message`.
8. **Confirm it is live.** `curl -sI https://function-bucket.com/web/sheep/index.html` must answer 200, and the bundle the fetched `index.html` names must be the one in `web/sheep/bundle/`.

## Report

Kevin reads this on a phone. Keep it short:

- what changed, in a sentence or two;
- the link, with the pushed short SHA as a cache-buster: `https://function-bucket.com/web/sheep/index.html?v=<sha>` (Pages caches `index.html` for about ten minutes; the query string gets past that);
- what he should look at or do in the game to see the change;
- anything that did not go to plan (a failing check, a skipped step, a build that did not finish).

## What this skill does not do

- It does not commit or push this repo. The source change stays in the working tree here unless Kevin asks for a commit; say in the report that it is uncommitted, because the live site is then ahead of this repo's history.
- It does not run the full T1 gate or the Weld merge queue. This is a preview for one person, not a release. When he asks for the change to be landed properly, that is the normal Work item and `weld game t1` path.
- It does not touch anything in `sheep-prototype` outside `web/sheep/` (the homepage, the music page, `CNAME`).
