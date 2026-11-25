---
name: publish-reddit
description: Build the Sheep game and put it on Reddit through the Devvit app in reddit/app - a playtest in the private dev subreddit, or an uploaded new version. Use for "/publish-reddit", "put this on Reddit", "update the Reddit playtest", "upload a new Reddit version".
argument-hint: "[playtest | upload]"
---

# /publish-reddit: build, copy, playtest or upload

The Reddit version is the same build as the web one (`publish-prototype` puts that on function-bucket.com). The copy step adds Reddit's host config (`reddit/app/src/host/`, built to `host.js`) to the copied page; the game reads it at start-up (`src/ui/host.ts`) and lays itself out upright. The game itself is not built specially for Reddit: only copied. `pnpm reddit:preview` serves the copy locally, to see Reddit's page without Reddit.

| What | Where |
|---|---|
| Devvit app | `reddit/app` (npm, its own lockfile; app name `one-dude-and-his-dog`) |
| The game inside it | `reddit/app/public/game/`, a copy of `dist/` (generated, never edited or committed) |
| Private test subreddit | the link `devvit playtest` prints (`r/<app>_dev`) |

## Steps

1. **Check the login.** `npx --prefix reddit/app devvit whoami` must print Kevin's Reddit user. If it does not, stop: logging in opens a browser and is his to do (`npx devvit login`).
2. **Dependencies.** If `reddit/app/node_modules` is missing, run `npm ci` in `reddit/app`.
3. **Playtest (the default).** If a `devvit playtest` is already running, run `pnpm reddit:copy`: the running playtest picks the new build up, and a refresh of the post shows it. If none is running, tell Kevin to run `pnpm reddit:playtest` in a terminal of his own: it keeps running and prints the link.
4. **Upload (only when asked for a new version).** Run `pnpm reddit:upload`: the whole `pnpm check`, the copy, then `devvit upload`. Never upload a build that fails its checks.
5. **Never submit for review.** `npm run launch` / `devvit publish` sends the app to Reddit for public review. That is Kevin's decision, each time, in his own words.

## Report

Short, for a phone: what changed, whether it was a playtest refresh or an upload (with the version `devvit upload` printed), what to look at in the post, and anything that failed.
