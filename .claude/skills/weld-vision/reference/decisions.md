# Decisions

A decision is the team's choice on a question. Agents, kickoff and the asset pipeline follow active decisions, so record them carefully and only when a human decides.

Record (`weld_vision_decide`):
- `topic`: the frame it settles (`art`, `pitch`, `characters`, ...).
- `question`: what was being decided ("What does the world look like?").
- `summary`: the choice in one or two sentences, concrete enough for an artist ("Watercolor with ink outlines, muted earth palette, warm lantern light as the accent").
- `rationale`: why, in the human's words.
- `chosen`: card ids only (`v_7f3k2`), the cards that embody it. If the chosen direction has no card yet, add one first (`weld_vision_add`); text in `chosen` is refused.
- `rejected`: the alternatives considered and not taken. Pass a card's id when it has one (`v_9qpm3`, or `v_9qpm3: too dark` to keep the reason); describe an alternative that has no card in a few words ("the old decay brown #4A2E1A: too light"). Ids link the card (it stays on the canvas); text is kept as a note on the decision. `rejected_notes` takes the text ones explicitly.
- `supersedes`: the earlier decision this replaces, when it changes one.

Chosen cards show as decided; superseded choices are kept and dimmed so the history stays visible. Reopen a decision when the team wants to rethink it without a replacement yet.

Decisions publish automatically as text to `docs/vision/` in the game repo (through Weld's merge queue). Nothing else happens automatically when a decision changes: if existing assets or code no longer fit, tell the human and let them decide what to rework.
