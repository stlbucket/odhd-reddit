# Asset gates in detail

## Asking for a decision

Keep it short and visual:

> **Gate 2 (mesh) for SM_HealthPotion** - previews: <turntable path>, <wireframe path>
> 4,812 tris (budget 5,000), 1×2K texture set, no holes found.
> Concern: the cork reads as part of the bottle at distance.
> Approve, reject with a note, or regenerate?

Then propose their answer with `weld_asset_gate` and tell them it is waiting for their
confirmation: one click in the Needs-you queue, or `weld assets gate <id> <gate> --confirm` <!-- human -->.
Your proposal never completes the gate on its own.

## Rejection notes that work

The note is fed to the next attempt, so make it specific and visual:

- Good: "Bottle neck 30% thinner; cork a separate darker material; keep the glow."
- Bad: "Make it better", "not quite right".

If the human's note is vague, ask one follow-up question before recording it.

## Regenerate vs. reject

- **Regenerate**: same brief, new seed. Use when the direction is right but this sample is bad.
  At the concept gate the reviewer's note is added to the next prompt.
- **Needs changes at the engine gate** re-runs Blender cleanup and the engine import (Unreal, web or
  iOS) on the already-approved mesh (no new concept or mesh). Use it when the import looks wrong (missing
  texture, wrong scale, faceted geometry), typically after a pipeline fix.
- **Reject with note**: the brief or direction needs to change. The note updates the brief.

## A concept attempt that made no image

With an image API source, a failed attempt (no key `WELD-E4300`, over budget `WELD-E7005`,
provider error or offline `WELD-E4305`/`E4306`, content filter `WELD-E4304`) still stops at
gate 1, with the reason instead of images. There is nothing to approve:

- **Needs changes** tries again (one attempt used). After a content-filter refusal the human
  rewrites the brief; never rephrase it yourself to get past the filter. A note starting
  `source: local-gpu` (or `xai`, `openai`) switches the source for the next attempt.
- **Reject** ends the run.
- **Approve** stops the run with the reason; `weld assets make --resume <dir> [--source ...]` <!-- shell -->
  makes a new attempt later.

Only the run's owner can start another image API request (it spends their key). If someone
else asked for changes, the gate comes back with `WELD-E4303` until the owner answers.

## Limits

- Three attempts per gate before asking the human whether to change the brief or stop.
- Every generation records model name, version, license and seed as provenance. Never strip it.
- Fab or hand-made art enters at gate 1 as the concept: `weld assets make --image <file>` <!-- shell -->; it still passes the remaining gates. (Importing a finished mesh directly is not supported yet.)
