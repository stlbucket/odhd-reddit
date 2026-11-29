---
name: odhd-publish-demo
description: Add one recorded game that Kevin pastes to the game's list of recorded games (the demo list) under a name he gives, on its own branch, merge that into main and publish everywhere (Reddit and function-bucket.com). Use for "/odhd-publish-demo", "publish this demo", "add this game to the demos and publish".
---

# /odhd-publish-demo: a pasted game into the demo list, merged and published

The demo list is `src/game/recordings/`: one JSON file per game and `index.json`. A game gets in only through `pnpm recording:add`, which replays it here and refuses one that does not come to its own score and fingerprint. Never write those files by hand.

Running this skill is Kevin's go-ahead for all of it: the branch, the pull request, the merge into `main` and the publish. Do not ask again before any of them.

## 1. Get the game and its name

1. **The game.** If Kevin's message does not already hold the block, ask for it in one plain line: "Paste the game (the block from the capture button)." and end the turn. The block is what the game's "capture last game" button copies.
2. **Save it, unchanged.** Write the pasted block byte for byte to a file in the scratchpad directory. Never retype, reformat or shorten it.
3. **Look at it without filing it.** `pnpm recording:add <file> --title x --dir <an empty scratchpad folder>` checks the block and prints its mode, seed, field, length and score. If it is refused, show Kevin the message and stop: nothing has been changed. (A game recorded before the last `SIM_VERSION` bump cannot be added; he has to record it again.)
4. **Its lead-in.** `pnpm recording:add` prints `lead-in`: how long the game runs before its first command. Do not cut it out of the block, and never edit a recording: a game with its first seconds removed is another game and would not replay. The trim is the player's: watched as a demo or a tutorial, the game is run unseen to two seconds before that command (`LEAD_TICKS`, `src/game/playback.ts`), so the watcher never waits longer after the opening's `ok`. Put the lead-in in the report; nothing else is needed.
5. **The name.** If the skill was run with arguments, they are the name. Otherwise, if step 3 printed `named by its player: "…"` (the name Kevin gave it in the capture popup), that is the name: do not ask. Otherwise ask with AskUserQuestion, one short line ("Demo name?"), offering two or three names made from what step 3 printed, in the style of the list (`Minor Bull Stuff`, `Ewe Too Much`), and "Other" for his own. The name is the title players see on the game's card in the library.

6. **Its difficulty.** Every game in the list has one: `easy`, `medium` or `difficult`. It is shown on the game's library card (`Pasture · difficult`) and is never part of the name: if the name ends in one (`ewe too much - difficult`), take it off the name and use it as the difficulty. Otherwise, if step 3 printed `its player says it is: …` (the radio Kevin picked in the capture popup), that is the difficulty: do not ask. Otherwise ask with AskUserQuestion, one short line ("Difficulty?"), with the three as options. `recordings.test.ts` fails a listed game that has none.

## 2. Branch and add

1. This checkout must be on `main`. If it is not, stop and say which branch it is on. Run `git pull --ff-only origin main`; if that fails, stop and report.
2. `git checkout -b demo/<slug of the name>` (lowercase, hyphens; add `-2` if the branch exists).
3. `pnpm recording:add <file> --title "<name>" --difficulty <easy|medium|difficult>`. It prints the id it filed. "already in the list" means this game is there under another title: tell Kevin which, go back to `main`, delete the branch and stop.
4. `pnpm check`. It replays every recorded game, the new one too. If it fails, stop and quote the output; leave the branch as it is.
5. Stage only `src/game/recordings/<id>.json` and `src/game/recordings/index.json`, and commit: `Demo: <name>`. Other uncommitted changes in the checkout are not this skill's: leave them unstaged.

## 3. Merge

1. `git push -u origin <branch>`, then `gh pr create --base main --title "Demo: <name>" --body "<one line: mode, seed, field, difficulty, length, score>"`.
2. `gh pr merge <n> --squash --subject "Demo: <name> (#<n>)"`. Confirm with `gh pr view <n> --json state,mergeCommit` that it reads `MERGED`. If GitHub refuses, stop and quote it: never `--admin`, never a push to `main`.
3. `git checkout main`, `git pull --ff-only origin main`, `git push origin --delete <branch>`, `git branch -D <branch>`.

## 4. Publish

Run the `publish-everywhere` skill, from `main` as it now stands. Its rules hold here too, above all: never submit the app for review.

## Report

Short, for a phone:

- the demo: its name, id, difficulty, mode, seed, field, length and score, and its lead-in (how much of its start a demo or a tutorial skips);
- the pull request and the merge commit on `main`;
- the publish-everywhere report in full (Reddit version, site link, anything skipped);
- where to see it: the library (the books button): the game is there with its difficulty, the last in the list;
- anything that failed or was left undone.
