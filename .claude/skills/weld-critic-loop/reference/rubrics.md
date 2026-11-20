# Rubrics

A rubric is a project knowledge pack (`kind: knowledge`) that defines what a score means **for this game**. Humans write and version them; agents never edit them during a critic loop.

## Format

A rubric pack has a `SKILL.md` (prose for humans and agents) and a machine-readable `rubric.toml` that Weld's programmatic critic engine reads:

```toml
name = "art"
target = 8.0          # overall target (weighted mean of dimension medians)
critics = 3           # optional default N
max_iterations = 3    # optional

[[dimension]]
name = "silhouette"
description = "Readable shape at gameplay distance; distinct from other props."
weight = 1.5
floor = 6.0           # optional: no dimension may finish below this
anchors = { 3 = "Blob; unreadable at 10 m.", 6 = "Readable but generic.", 9 = "Instantly recognizable, unique." }

[[dimension]]
name = "style-match"
description = "Matches the style guide: palette, proportions, line weight."
weight = 2.0
anchors = { 3 = "Clashes with the style guide.", 6 = "Mostly on-style with visible drift.", 9 = "Indistinguishable from the reference set." }
```

`rubric.json` with the same fields is also accepted.

**Prose rubrics.** A `rubric-*` pack with only a `SKILL.md` also works when the SKILL.md has a
weights table and a target line. Weld reads the dimensions and weights from the first table with
`Dimension` and `Weight` columns, and the target from the first line that mentions it (or
`target:` in the frontmatter). Critics get the whole SKILL.md, so anchors can stay as prose:

```markdown
Target: **art 8.5 overall**

| Dimension | Weight | What it covers |
|---|---|---|
| palette | 0.25 | colors match the three families |
| light-and-fog | 0.25 | lantern dominance, fog setup |
```

**What gets recorded.** A critique records each dimension's median, `overall`, and the overall
again under the rubric's **kind**. The kind is `scores_as` (TOML field or frontmatter key) if
set, else the name without `rubric-`, cut to its last part when that is `code`, `ux`, `art` or
`gameplay`. So `rubric-emberfall-art` records `art`. `--rubric art` picks the project's art
rubric over the built-in one.

**The rubric's target is the merge gate's target.** The hub reads each rubric pack on `main` and
gates on its `Target:` under its kind (`art 8.5` above); the human's `weld agents targets` <!-- human --> only sets targets
for dimensions no rubric scores; `weld_agents_targets` shows where each target comes from. Merges that change a
rubric pack wait for a human. Never edit a rubric's target or anchors to get your work through.

## Built-in rubrics (when the project has none)

Weld ships four defaults: `code` (correctness, tests, clarity, fit; target 7.5), `ux` (clarity,
feedback, readability, consistency; 7.5), `art` (silhouette, style-match, technical; 8.0) and
`gameplay` (fun, feel, clarity, robustness; 7.5). The human's `weld agents critique` <!-- human --> uses the project's only
rubric pack, else `code`; `--rubric <name>` picks a project pack (`art` = `.claude/skills/rubric-art`),
a built-in, or a path. Tell the user when a built-in was used and suggest writing a real rubric
(copy the built-in's dimensions into `.claude/skills/rubric-<name>/rubric.toml` and tune the anchors).

Fields: `name`, `target` (0-10, overall = weighted mean of dimension medians), optional `critics`
and `max_iterations`; each `[[dimension]]` has `name`, `description`, `weight` (default 1),
optional `floor` and `anchors` (score → observable evidence).

## Writing good anchors

- Anchors describe observable evidence, not feelings ("text overlaps at 1280x720", not "looks off").
- Make 6 the honest "fine but not shippable for a polished jam game" level.
- Keep 3 to 6 dimensions. More dimensions dilute attention and inflate scores.
