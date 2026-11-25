---
name: publish-everywhere
description: Build the Sheep game once and put that build in both places it is published - the Devvit app in the one-dude-and-his-dog folder (uploaded to Reddit and installed on the dev subreddit) and the sheep-prototype repo (committed and pushed, live on function-bucket.com). Use for "/publish-everywhere", "publish everywhere", "publish to both", "put this on Reddit and the site".
---

# /publish-everywhere: one build, Reddit and the Pages site

Publishes the game as it stands in this repo. It makes no change to the game: make and check the change first, then run this.

## The three folders

| What | Where |
|---|---|
| Game source (this repo) | `/Users/buckfactor/claude/projects/odhd-reddit` |
| Devvit app | `/Users/buckfactor/claude/projects/one-dude-and-his-dog` (npm; app name `one-dude-and-his-dog`; no git remote) |
| Where the game lands in it | `one-dude-and-his-dog/public/sheep/` (generated, gitignored, never edited by hand) |
| Subreddit the app is installed on | `r/one_dude_and_his__dev` (two underscores) |
| Published site | `/Users/buckfactor/claude/projects/sheep-prototype` (`git@github.com:stlbucket/sheep.git`, branch `main`) |
| Where the game lands in it | `sheep-prototype/web/sheep/` (a mirror of this repo's `dist/`) |
| Live game | `https://function-bucket.com/web/sheep/index.html` |

The Devvit app here is the standalone folder, not `reddit/app` in this repo (that one is the `publish-reddit` skill's).

## Steps

1. **Check and build, once.** In this repo run `pnpm check`. It ends with the production build, so `dist/` is the build both targets get. If it fails, stop and report: nothing is published from a build that fails its checks.
2. **Reddit: check the login.** In `one-dude-and-his-dog`, `npx devvit whoami` must print Kevin's Reddit user. If it does not, skip the Reddit half (logging in opens a browser and is his to do: `npx devvit login`), carry on with the site and say so in the report.
3. **Reddit: copy.** In `one-dude-and-his-dog`, run `sh tools/copy-sheep.sh`. It replaces `public/sheep/` with this repo's `dist/` and adds the probe files. If `node_modules` is missing there, run `npm ci` first.
4. **Reddit: upload.** In `one-dude-and-his-dog`, run `npm run deploy` (type check, lint, `devvit upload`). Note the version it prints.
5. **Reddit: make sure the subreddit has it.** Run `npx devvit list installs`. If `one_dude_and_his__dev` is not on the version just uploaded, run `npx devvit install one_dude_and_his__dev` in `one-dude-and-his-dog` and list the installs again.
6. **Site: bring the repo up to date.** In `sheep-prototype`, run `git pull --ff-only`. If it is not on `main`, or the pull fails, skip the site half and report.
7. **Site: copy.** In `sheep-prototype`, run `npm run sheep:copy` (rsync of `../odhd-reddit/dist/` over `web/sheep/` with `--delete`).
8. **Site: commit and push.** In `sheep-prototype`, `git add web/sheep`, commit and `git push origin main`. Stage nothing else there. The message is a short lowercase phrase saying what changed for a player, in the style of that repo's log; take it from this repo's commits since the last publish. If there is nothing to commit, the site already has this build: say so and skip step 9.
9. **Site: wait for Pages and confirm.** Poll `gh api repos/stlbucket/sheep/pages/builds/latest` until `status` is `built` and `commit` is the pushed SHA (on `errored`, report `error.message`). Then `curl -sI https://function-bucket.com/web/sheep/index.html` must answer 200, and the bundle that `index.html` names must be the one in `web/sheep/bundle/`.

The two halves are independent: if one fails, finish the other and report both.

## Never

- **Never submit for review.** `npm run launch` / `devvit publish` sends the app to Reddit for public review. That is Kevin's decision, each time, in his own words.
- Never commit or push this repo, or `one-dude-and-his-dog`, as part of this skill. If this repo has uncommitted changes, publish anyway and say in the report that what is live is ahead of its history.
- Never touch anything in `sheep-prototype` outside `web/sheep/`.

## Report

Short, for a phone:

- Reddit: the version uploaded, the version `r/one_dude_and_his__dev` is now on, and that a refresh of the post shows it;
- site: `https://function-bucket.com/web/sheep/index.html?v=<pushed short sha>` (the query string gets past Pages' ten-minute cache of `index.html`);
- what to look at in the game to see the change;
- anything that failed or was skipped.
