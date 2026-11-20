# Scoring protocol

## Critic prompt template

Send this, filled in, to each critic subagent (Weld's critic agent). Nothing else.

````
Score the artifact below against the rubric. Follow your instructions exactly and reply with the JSON object only.

## Rubric
<paste rubric: each dimension with description, anchors, weight>

## Artifact
<one or more of:>
- Diff:
```diff
<git diff base...HEAD, or the relevant part>
```
- Files to read: <absolute paths>
- Screenshots to view: <absolute paths>
````

Leave out: what the work is supposed to achieve beyond what the rubric states, your reasoning, the iteration number, previous scores, previous feedback, and the target score.

If the artifact is large (a diff over ~2000 lines), write it to a file and pass the path instead of pasting it.

## Expected reply

```json
{
  "scores": [
    {"dimension": "silhouette", "score": 6.5, "justification": "...", "issues": ["..."]}
  ],
  "summary": "...",
  "top_fixes": ["...", "...", "..."]
}
```

Validate: one entry per rubric dimension (exact names), numeric scores within 0 to 10.

## Aggregation example

Three critics score `silhouette` 6.0, 7.5, 6.5 → median **6.5**, spread 1.5.
`style-match` 8.0, 8.5, 5.0 → median **8.0**, spread 3.0 → flag ambiguity to the user.
Weights 1.5 and 2.0 → overall = (6.5×1.5 + 8.0×2.0) / 3.5 = **7.36**.

## Recording

Gate scores are recorded by `weld agents critique` only (run by the human): <!-- human -->
it starts a hub critic run (`POST /work/:id/critic-runs`), which binds the
scores to the branch head commit and assigns the iteration, then records each
dimension and `overall`:

```json
{"run": "crn_…", "dimension": "silhouette", "score": 6.5, "critic_model": "sonnet", "notes": "3 critics, spread 1.5"}
```

Agents never record scores (`weld_score` is CLI-only; the hub refuses agent
tokens and the Work's own coding session).

## Cost

Each critic run costs roughly the artifact size in input tokens plus a short reply. Prefer a cheaper critic model when the rubric allows (text and code: `sonnet` or `haiku`; visual judgement: keep `sonnet` or better). The per-loop spend cap is the project's setting; stop and report if you would exceed it.
