# Overlaps: the one question

## How Weld finds them

1. **Rule overlap**: two live Work items share a scope (for example both touch `system:inventory`).
2. **Judge overlap**: scopes differ but an LLM judge decided the summaries describe the same feature. These carry a `reason`.

Each human decides on a given pair once. Until they do, Weld stops your edits in the overlapping area (a permission prompt the human answers, or a deny naming the command they run). After they decide, nothing blocks.

**Low confidence (FYI only)**: when the only shared scope is the whole game module (`cpp-module:<Game>`), Weld mentions it in your context as "FYI (low confidence)" and never gates edits. Don't ask the human about those; keep going. They become real overlaps as soon as a narrower scope is shared (a feature folder's `system:<feature>`, a UI screen, a file, an asset).

## Asking

Ask before the first edit, in one message, with the facts and three choices. Template:

> Heads up: **<other person>**'s Work "**<their title>**" overlaps with this task on `<scopes>`.
> They are: <one-sentence summary of their Work, state, last activity>.
> How do you want to handle it?
> 1. **Coordinate**: I message <person> to agree who does what (I'll draft it).
> 2. **Proceed**: we both continue; Weld flags real conflicts at merge time.
> 3. **Pivot**: I change approach to avoid <area> (proposal: <one line>).

Then ask the human to record their decision: `weld work overlap ack <other-work> --decision <coordinate|proceed|pivot>` in their own terminal, on the web or in the Weld iOS app (Needs you, or the Work's page; an agent's acknowledgement doesn't clear the overlap). <!-- human --> Then act on it:

- Coordinate: draft and send a message with `weld_message_send` that states your plan and asks one concrete question. Continue with non-overlapping parts while waiting.
- Proceed: continue. Merge early and often to keep conflicts small.
- Pivot: update your Work item's approach and scopes, then continue.

## Edge cases

- **The other Work is stale** (no heartbeat for hours): say so in the question; proceeding is usually right.
- **The other Work is the user's own** (another session of theirs): mention it and suggest finishing or merging one first.
- **Several overlaps at once**: one question listing all of them, one decision each.
- **The human says "stop asking"**: acknowledge every listed overlap with `proceed` and a note.
- **The PreToolUse hook asks instead of you**: that is the safety net. Do not re-ask after the human answers there.
