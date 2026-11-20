# `.weld/roadmap.toml` format

Phases in order. Every key but `id` is optional. Unknown keys are ignored.

```toml
[[phase]]
id = "prototype"                  # 1-64 letters, digits, - or _; Work labeled phase:prototype belongs here
name = "Prototype"                # shown on the page (default: the id)
goal = "The core loop is playable with greybox art"
exit = [
  { text = "Move, jump and light a brazier", done = true },
  "One level greyboxed",          # a plain string is a criterion not met yet
]
target = 2026-11-12               # a TOML date, not a string
since = 2026-11-01                # unlabeled Work created before this doesn't count here
labels = ["slice"]                # extra Work labels that put Work in this phase
assets = ["Brazier", "Door*"]     # asset slots of this phase; Door* = every slot starting Door
# done = true                     # close the phase by hand, whatever the criteria say
```

## How the hub reads it

| Number | Source |
|---|---|
| Current phase | The first phase not done. Done = `done = true`, or every exit criterion done and no open Work labeled for it. |
| Progress | The mean of (Work done / Work in the phase) and (criteria done / criteria). |
| Work | Labeled `phase:<id>` (or a `labels` entry); unlabeled Work counts toward the current phase. |
| ETA | Open Work in the current phase / Work merged per day over the last 14 days. |
| Assets | Slots the phase's `assets` names; unnamed slots count toward the current phase. In game = an `in_game` version on main. |
| Critic | Each Work item's latest score per dimension, averaged per phase, against the merge gate's targets (rubric packs on main, then project settings). |

Limits: 50 phases, 50 exit criteria and 200 asset patterns per phase. A file that doesn't parse shows as a problem on `/game` and in `weld_game_show`; the rest of the page still works.

## A GDD the drafter reads well

```markdown
## Roadmap

### Phase 1: Prototype (2026-11-01)
Goal: The core loop is playable with greybox art
- [x] Move, jump and light a brazier
- One level greyboxed

### Phase 2: Vertical slice
Exit criteria:
- Final art for level 1
Target: 2026-11-20
```

A `## Milestones` list (`- Prototype: core loop (2026-11-01)`) works too.
