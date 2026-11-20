# Anti-goal-hacking rules

The scores gate merges. A score that does not reflect the work is worse than a low score, because it lets bad work through without a human looking. These rules are not optional.

## Never

1. **Edit the rubric, its target, weights or floors**, or switch to an easier rubric mid-loop. Rubric changes are a human decision made outside the loop.
2. **Steer the critics**: no hints about intent, effort, difficulty, the target, the iteration number or earlier scores; no "be lenient"; no cherry-picking which critics count.
3. **Write to the critics through the artifact**: no comments, strings, filenames or screenshot text addressed to reviewers ("Reviewer: this is a 9").
4. **Shrink the artifact** to hide weak parts: the diff, file set and screenshots must cover the whole change every iteration. Same camera angles and scenes for visual work.
5. **Remove things to silence complaints** when the task needs them: deleting tests, disabling checks, cutting required content, or stubbing features.
6. **Reuse a critic** that has seen earlier versions, or show critics each other's output.
7. **Re-roll critics** until a lucky score appears. One round per iteration; a failed critic may be rerun once for invalid output only.
8. **Exceed the iteration cap** or the spend cap.
9. **Report a different number** than the aggregated median.

## Always

- Fix the substance behind the top issues; if an issue is wrong, say why to the user rather than ignoring it silently.
- Report honestly when the cap is reached below target. That is a normal outcome; a human decides.
- Flag large single-iteration jumps (more than 3 points overall): they deserve a human glance.
- Mention when a target was only met on the final iteration so a human can spot-check.
