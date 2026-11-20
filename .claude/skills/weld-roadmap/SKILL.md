---
name: weld-roadmap
description: Write or update the game's roadmap (.weld/roadmap.toml, the phases the game home shows) from the GDD. Use when the user asks to "make a roadmap", "set up phases", "plan the milestones", "seed the roadmap from the GDD", or when weld_game_show says there is no roadmap yet.
when_to_use: Drafts the file with weld_game_roadmap, refines phases, exit criteria, dates and asset lists against the GDD, and lands it through a Work item and the merge queue, never on main.
---
<!-- weld:generated: Weld's `weld-roadmap` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Seed the roadmap from the GDD

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-roadmap"`, `name`: the file name without `.md`).

The game home (`/game`, `weld_game_show`) reads its phases from `.weld/roadmap.toml` on `main`. You write that file from the game design document. It is a normal change: it gets its own Work item, it lives on that Work's branch, and the merge queue lands it. Never commit it on `main` and never push it to `main` yourself.

The MCP tools do the work: `weld_game_roadmap` (`write`, `force`, `check`, `gdd`, and `cwd` from a worktree) and `weld_game_show`.

## Steps

1. **Declare Work first** (the weld-coordination skill): `weld_work_declare` with a title like "Seed the roadmap from the GDD", scope `path:.weld/roadmap.toml`. Work on that Work's branch (`git switch -c weld/roadmap` if you are on `main`; if your sandbox can't write `.git`, ask the human to switch).
2. **Draft it**: `weld_game_roadmap` with no flags. It finds the GDD (`docs/GDD.md`, `GDD.md`, or a `*gdd*.md`; pass `gdd` for another) and returns a draft. It takes the phases from the GDD's Roadmap / Milestones section, else from headings that name phases (Prototype, Vertical slice, Alpha, ...), else it returns a default four-phase plan and warns. `WELD-E2191` means it found no GDD: ask the human where it is.
3. **Write it**: `weld_game_roadmap` with `write`. It refuses on `main` (`WELD-E2190`: switch to the Work's branch) and won't replace an existing roadmap (`WELD-E2192`: edit the file instead, or `force` when the human asked for a fresh one).
4. **Refine it against the GDD.** The draft is mechanical. Read the GDD and fix what it got wrong, in the format in [reference/format.md](reference/format.md):
   - 3 to 6 phases, in order. Ids are short kebab-case words: Work joins a phase with the label `phase:<id>`, so don't rename an id that Work already uses.
   - A one-sentence `goal` per phase, in the GDD's words.
   - `exit` criteria a human can check: "One level greyboxed", not "make progress". Mark only what is already true as `done = true`.
   - `target` dates only when the GDD or the human gives them. Don't invent deadlines.
   - `assets` per phase when the GDD lists the props a phase needs (slot names, `Door*` for a family). Slots no phase lists count toward the current phase.
5. **Check it**: `weld_game_roadmap` with `check` parses it exactly as the hub will. Fix any `WELD-E2193` it reports.
6. **Land it**: commit with `weld_commit`, `weld_work_update` the Work to `ready`, and queue it with `weld_merge` when the human agrees (or tell the human it is ready). Tell the human which phases you chose and anything from the GDD you couldn't place.

## Updating it later

Edit the file on a Work branch like any other change: tick exit criteria (`{ text = "...", done = true }`), close a phase by hand with `done = true`, add `since` so older unlabeled Work stops counting toward a new phase. Label Work you declare with `phase:<id>` when it belongs to a phase other than the current one.

## What the page then shows

Per phase: progress (Work done and exit criteria met), Work done and open, the ETA at the recent merge rate, assets in the game vs to build or review, and critic scores against the merge gate's targets. Nothing here changes the gates; the roadmap only describes the plan.
