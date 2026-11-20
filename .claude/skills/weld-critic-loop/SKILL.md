---
name: weld-critic-loop
description: Raise the quality of a piece of work with independent, harsh critics. Use when the user asks to "get this to an 8", "polish", "critique", "review against the rubric", "run the critic loop", or when a Weld project defines a rubric/quality target for the kind of work you just finished (art, UI, code, level design, copy) and the merge gate needs scores.
when_to_use: After a first complete version exists. Spawns N fresh-context critic subagents that never see your reasoning, scores each rubric dimension 0-10, revises, and stops at the target score or after 3 iterations, recording scores on the Work item.
---
<!-- weld:generated: Weld's `critic-loop` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Critic loop

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "critic-loop"`, `name`: the file name without `.md`).

Two phases, repeated: **you make it, others judge it.** The critics are fresh subagents that see only the artifact and the rubric, never your reasoning, your plan, or earlier scores. This keeps the scores honest; the merge gate trusts them.

## Before you start

1. **Find the rubric.** Rubrics are project knowledge packs written by humans, usually `.claude/skills/rubric-<kind>/` (for example `rubric-art`, `rubric-ui`, `rubric-code`). Each defines dimensions, score anchors, weights and a target. If none exists for this kind of work, use Weld's built-in rubric for it (`code`, `ux`, `art` or `gameplay`, listed in [reference/rubrics.md](reference/rubrics.md)) and say so.
2. **Settle the numbers.** Target overall score (project default, else 7.5), critics per round N (default 3; 2 for cheap text-only work), max iterations (default 3; never more than 5).
3. **Define the artifact** exactly: the diff (`git diff <base>...HEAD`), specific files, and/or screenshots you capture (for game work: submit a `game.smoke` job and use its screenshots). Critics can only judge what you hand them.

## Phase 1: make the best version you can

Finish the work properly first. Running critics on a half-done draft wastes budget.

## Phase 2: independent critique

Start **N critic subagents in parallel**, each one Weld's critic agent (a read-only reviewer named `critic`, `weld-critic` or `weld:critic`, depending on how Weld is installed for your harness), all at once rather than one after another. Give each exactly the same prompt containing only:

- the rubric (dimensions, anchors, weights),
- the artifact (inline diff or text, plus paths to files and screenshots to open).

Do **not** include: your explanation of the work, what you were trying to do, the iteration number, previous scores, or prior critic feedback. Use the template in [reference/scoring-protocol.md](reference/scoring-protocol.md).

Each critic returns strict JSON with a 0 to 10 score, justification and concrete issues per dimension.

## Aggregate

- Per dimension: take the **median** of the critics' scores. Note the spread; a spread of 3 or more means the rubric anchors are ambiguous: tell the user.
- Overall: weighted mean of the medians.
- Feedback for revision: merge the issues, most frequent and most severe first. Discard praise.

If a critic's reply is not valid JSON or skips a dimension, rerun that critic once; if it fails again, continue with the rest (at least two valid critics are required).

## Record

Scores that count for the **merge gate** are recorded only by a hub-issued critic run: the human runs `weld agents critique` <!-- human --> or presses Run critics on the Work (web or the phone app: their passkey approves and one of their own machines runs the same critique on their plan) (it picks the project's rubric pack, else the built-in `code` rubric; `--rubric <name>` picks another), which starts the run (bound to the commit at the head of the Work's branch, iteration assigned by the hub) and records the medians, `overall` and the rubric's kind (e.g. `art`). For art, ux and gameplay rubrics the critics also get the smoke screenshots taken on the branch (`Saved/Weld/Screenshots`, newest 12; `--shots <path>` to choose), so take in-game screenshots before asking for a critique. You never record scores yourself (the author never grades its own work; `weld_score` is not available to agents). The hub only auto-merges when, for the commit being merged, the latest score of every target dimension is met (each rubric pack on `main` sets its own target; `weld_agents_targets` shows them all); below target, the merge waits for a human. Merges that change a rubric pack always wait for a human: never edit a rubric to get work through. Your own critic rounds above are for improving the work, not for the gate.

**Generator code (assets v2).** A branch that only changes asset-pipeline code (`Art/Generators/**`, `assets.toml`, `Art/palette.toml`) does not need an `art` critic run: its art is judged per asset by the assets v2 judge. The gate counts `art` as met when every slot those changes build has its latest version approved (by its own `judge` stage under the project's `[review]` rule, or by a human) and that version was built from exactly the branch head's generator code. So: commit (`weld_commit`), run `weld assets build --slot <slot>` from the branch (it pushes the commit) <!-- shell -->, let the run finish, then `weld_merge`. If you change the generator again, rebuild before merging. Other targets (`code`, ...) still need their scores; a branch that also touches game code or content gets the art critic as usual.

## Decide

- **Target met** (overall ≥ target and no dimension below its floor): stop. If it was met on the last allowed iteration, tell the user a human spot-check is recommended.
- **Not met and iterations remain**: revise. Fix the top issues properly, then go back to Phase 2 with **new** critic subagents (never reuse one; they would remember).
- **Cap reached**: stop. Report the score history and the remaining top issues; the merge gate will ask a human.

Report to the user like: `art 6.5 → 7.8 → 8.6 (3 iterations, 3 critics, target 8.0 met)`.

## Never game the score

Read [reference/anti-goal-hacking.md](reference/anti-goal-hacking.md) once per session. In short: never edit the rubric or the target, never steer critics, never shrink the artifact to hide weak parts, never add text aimed at critics, never delete tests or content to remove complaints. Improve the work or stop and report honestly.
