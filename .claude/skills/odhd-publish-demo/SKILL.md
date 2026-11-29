---
name: odhd-publish-demo
description: Add one recorded game that Kevin pastes to the game's list of recorded games (the demo list) under a name he gives, or put it in the place of the listed game of the same course (a new reference for a game already in the library), on its own branch, merge that into main and publish everywhere (Reddit and function-bucket.com). Use for "/odhd-publish-demo", "publish this demo", "add this game to the demos and publish", "replace this demo", "here is the new reference for …".
---

# /odhd-publish-demo: a pasted game into the demo list, new or in a listed game's place, merged and published

The demo list is `src/game/recordings/`: one JSON file per game and `index.json`. A game gets in only through `pnpm recording:add`, which replays it here and refuses one that does not come to its own score and fingerprint. Never write those files by hand.

A pasted game is either **new** or a **replacement**. It is a replacement when a game already in the list is on the same course: the same mode, seed, field and flock. That is how a library game gets a new reference: Kevin presses `play` on its card, plays the course and captures that game. After a `SIM_VERSION` bump the library's games are kept as 0 second games on their courses (`0:00`, score 0) for exactly this. A replacement keeps the listed game's id, its place in the list, its title and its difficulty, so its Reddit board carries on.

Running this skill is Kevin's go-ahead for all of it: the branch, the pull request, the merge into `main` and the publish. Do not ask again before any of them.

## 1. Get the game and its name

1. **The game.** If Kevin's message does not already hold the block, ask for it in one plain line: "Paste the game (the block from the capture button)." and end the turn. The block is what the game's "capture last game" button copies.
2. **Save it, unchanged.** Write the pasted block byte for byte to a file in the scratchpad directory. Never retype, reformat or shorten it.
   Several blocks in one message are several games: save each to its own file, take each through steps 3 to 6, and file them all on one branch, with one pull request and one publish.
3. **Look at it without filing it.** `pnpm recording:add <file> --title x --dir <an empty scratchpad folder>` checks the block and prints its mode, seed, field, length and score. If it is refused, show Kevin the message and stop: nothing has been changed. (A game recorded before the last `SIM_VERSION` bump cannot be added; he has to record it again.)
4. **Its lead-in.** `pnpm recording:add` prints `lead-in`: how long the game runs before its first command. Do not cut it out of the block, and never edit a recording: a game with its first seconds removed is another game and would not replay. The trim is the player's: watched as a demo or a tutorial, the game is run unseen to two seconds before that command (`LEAD_TICKS`, `src/game/playback.ts`), so the watcher never waits longer after the opening's `ok`. Put the lead-in in the report; nothing else is needed.
5. **New or a replacement.** Run `pnpm recording:list` and compare its lines with what step 3 printed. A listed game with the same mode, seed and field is the game this one replaces: skip steps 6 and 7, its title and difficulty stay as they are (the block's own name, `Trial Champion-0:33`, and its radio are not used), unless Kevin's message gives a new name or difficulty for it. If Kevin said it replaces a game and none in the list is on its course, stop and tell him: it was played on another course (the library card's `play` lays the right one). If two listed games are on its course, ask which with AskUserQuestion ("Replace which?").
6. **The name.** If the skill was run with arguments, they are the name. Otherwise, if step 3 printed `named by its player: "…"` (the name Kevin gave it in the capture popup), that is the name: do not ask. Otherwise ask with AskUserQuestion, one short line ("Demo name?"), offering two or three names made from what step 3 printed, in the style of the list (`Minor Bull Stuff`, `Ewe Too Much`), and "Other" for his own. The name is the title players see on the game's card in the library.

7. **Its difficulty.** Every game in the list has one: `easy`, `medium` or `difficult`. It is shown on the game's library card (`Pasture · difficult`) and is never part of the name: if the name ends in one (`ewe too much - difficult`), take it off the name and use it as the difficulty. Otherwise, if step 3 printed `its player says it is: …` (the radio Kevin picked in the capture popup), that is the difficulty: do not ask. Otherwise ask with AskUserQuestion, one short line ("Difficulty?"), with the three as options. `recordings.test.ts` fails a listed game that has none.

## 2. Branch and add

1. This checkout must be on `main`. If it is not, stop and say which branch it is on. Run `git pull --ff-only origin main`; if that fails, stop and report.
2. `git checkout -b demo/<slug of the name>` (lowercase, hyphens; add `-2` if the branch exists). For several games at once: `demo/<today's date>-<how many>-games`.
3. A new game: `pnpm recording:add <file> --title "<name>" --difficulty <easy|medium|difficult>`. It prints the id it filed. "already in the list" means this game is there under another title: tell Kevin which, go back to `main`, delete the branch and stop.
   A replacement: `pnpm recording:add <file> --replace <id of the listed game>` (add `--title` or `--difficulty` only when Kevin gave a new one). It prints `replaced "<title>" (<id>.json), was <length> with score <score>: …`. It refuses a game of another course, and the very game that is already there. Never delete the old file and add the new one: that gives the game a new id, `<id>-2`, and a new, empty board.
4. `pnpm check`. It replays every recorded game, the new one too. If it fails, stop and quote the output; leave the branch as it is.
5. Stage only `src/game/recordings/<id>.json` and `src/game/recordings/index.json`, and commit: `Demo: <name>`, or for a replacement `Demo: <name>, a new reference`, or for several `Demos: <how many> games` with one line each in the body. Other uncommitted changes in the checkout are not this skill's: leave them unstaged.

## 3. Merge

1. `git push -u origin <branch>`, then `gh pr create --base main --title "Demo: <name>" --body "<one line a game: mode, seed, field, difficulty, length, score, and for a replacement what it was>"`.
2. `gh pr merge <n> --squash --subject "Demo: <name> (#<n>)"`. Confirm with `gh pr view <n> --json state,mergeCommit` that it reads `MERGED`. If GitHub refuses, stop and quote it: never `--admin`, never a push to `main`.
3. `git checkout main`, `git pull --ff-only origin main`, `git push origin --delete <branch>`, `git branch -D <branch>`.

## 4. Publish

Run the `publish-everywhere` skill, from `main` as it now stands. Its rules hold here too, above all: never submit the app for review.

## Report

Short, for a phone:

- the demo: its name, id, difficulty, mode, seed, field, length and score, and its lead-in (how much of its start a demo or a tutorial skips);
- the pull request and the merge commit on `main`;
- the publish-everywhere report in full (Reddit version, site link, anything skipped);
- for a replacement: which game it took the place of and what that was (`was 0:00 with score 0`);
- where to see it: the library (the books button): a new game is there with its difficulty, the last in the list; a replacement is where the game was;
- which library games are still 0 seconds long (`pnpm recording:list`, those at `0:00`), if any;
- anything that failed or was left undone.
