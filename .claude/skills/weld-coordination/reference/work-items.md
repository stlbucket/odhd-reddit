# Work items in detail

A Work item is Weld's single coordination object (beads-compatible). Tasks, intents, handoffs and agent sessions are all Work items in different states:

| State | Meaning | Who sets it |
|---|---|---|
| `proposed` | Not started. Handoffs land here. | handoff, human |
| `active` | Someone's session is working on it (heartbeat via hooks). | declare, first edit, reopen |
| `stale` | No heartbeat for a while (session ended, laptop asleep). Still visible; shown as "idle". | Weld |
| `ready` | Implementation finished and committed, awaiting merge. | you (`weld_work_update`), `weld_merge` |
| `merged` | Merged into main. Final. | **only** the hub's merge queue |
| `done` | Closed by a human **without** merging. Reopenable. | human (Close on the web Work page, or `weld work close`) <!-- human --> |
| `abandoned` | Dropped, not merged. Reopenable. | you or the human, or Weld for idle auto-created items |

Lifecycle: `active ⇄ stale → ready → merged`. `ready`, `done` and `abandoned` can be reopened (`weld_work_reopen`, or simply editing again for `ready`); `merged` cannot.

## Fields you write

| Field | Good | Bad |
|---|---|---|
| title | "Inventory drag-and-drop" | "Fix stuff", "Edit InventoryWidget.cpp" |
| summary | "Players can drag items between inventory slots and onto the hotbar; dropping outside cancels." | "Working on inventory." |
| why | "Playtest: players expected drag, not click-click." | (empty is fine if unknown) |
| approach | "New UInventoryDragOperation; extend WBP_Inventory slots with drag handlers; hotbar accepts drops; no save-format change." | A file list with no intent. |
| scopes | `ui-screen:Inventory`, `system:inventory` | Every file path you might open. |

Scope kinds: `system`, `ui-screen`, `cpp-module`, `asset`, `map-cell`, `doc`, `file`. The repo's `.weld/scopes.toml` maps globs to scopes, so file-derived scopes are automatic.

## Examples

Declaring at the start of a task:

```json
{
  "title": "Inventory drag-and-drop",
  "summary": "Players drag items between inventory slots and onto the hotbar; dropping outside the window cancels.",
  "why": "Playtest feedback: click-to-move felt clunky.",
  "approach": "Add UInventoryDragOperation in Source/Game/Inventory; add drag handlers to WBP_InventorySlot; hotbar accepts drops; no save changes.",
  "scopes": ["ui-screen:Inventory"]
}
```

Updating when the plan changes:

```json
{ "approach": "Same as before, plus a drop-to-world action that spawns a pickup actor (touches system:pickups)." }
```

## Finishing

```text
weld_commit {"message": "Inventory drag-and-drop: drag between slots and onto the hotbar"}
weld_work_update {"state": "ready", "summary": "<what now exists>"}
weld_merge {"push": true}                       # when the human agrees to merge
```

`weld_commit` commits only your Work's files, on the Work's branch (created from the changes when you are on `main`), even when your sandbox can't write `.git`; it lists changed files it left out. `weld_merge {"commit": true, "message": "..."}` commits, pushes and queues in one call. Never set `done` or `merged`.

## When not to declare

- Pure questions, reading code, or planning without edits. Weld creates no Work for them.
- Throwaway experiments the user explicitly says won't be kept (still fine to declare; it is cheap).

## Offline

If the hub is down, the node queues your Work item and reconciles it later. Keep working.
