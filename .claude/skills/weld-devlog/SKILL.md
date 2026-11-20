---
name: weld-devlog
description: Draft the game's public devlog, product page, press kit and social posts in the hub's Marketing tab (published at weldhq.dev/games/<slug>). Use when the user says "update today's devlog", "write the devlog", "what did we do today" for players, "draft a tweet / Reddit post / TikTok about it", "make a press kit", "write the store/product page", or asks what is on the game's public pages.
when_to_use: Gather the day's material from Weld-shared records only (merges, Work, builds, screenshots and clips, asset results, Vision changes, messages and handoffs, your own session), write one story frame per day as a DRAFT with weld_devlog_draft, then tell the person to review it in the Marketing tab and press Publish. Agents never publish.
---
<!-- weld:generated: Weld's `weld-devlog` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Weld devlog and marketing

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-devlog"`, `name`: the file name without `.md`).

The game's public pages live on weldhq.dev: a **product page**, a **devlog** (a canvas with one frame per day), a **press kit** and one **public web build** at `<slug>.weld.games`. The team drafts all of it in the hub's **Marketing** tab; you draft through the `weld_devlog_*` and `weld_marketing_*` tools. **Only a person publishes**: there is no publish tool, and `weld marketing publish` refuses to run inside an agent. Never imply something is public until the person says they pressed Publish. <!-- human -->

## "Update today's devlog"

1. **The date.** Use the person's **local** date (`date +%F` in their shell), not UTC. One frame per date: if `weld_devlog_get { date }` shows the day already has a frame, edit it (cards by `id`) instead of starting over.
2. **Gather from Weld's shared records only**:
   - what merged today and the Work items behind it (`weld_work_list`, `weld_work_get`; `git log --since=midnight` on main),
   - builds, smoke screenshots and gameplay clips (`weld_job_status`, `weld_marketing_assets`),
   - asset pipeline results (`weld_asset_get`, `weld_assets_show`),
   - Vision changes (`weld_vision_changes { peek: true }`; do not move the person's last-seen mark),
   - messages, handoffs and friction the team shared through Weld (`weld_inbox`),
   - and this session's own context.
   **Never read teammates' raw agent transcripts or private files**, even if you can reach them; if something is not in a shared record, ask the person instead.
3. **Write a story, not a changelog.** One headline (`title`, a few words a player would click), a one- or two-sentence `summary` (what changed and why it matters to a player), then 2-6 cards: the change itself with its best image or clip, the why (a playtest note, a decision), and maybe what's next. Plain words, no internal ids, no teammates' emails, no hub links. Credit people by display name only when they'd want it.
4. **Media.** Prefer what the game already has: `weld_marketing_assets` lists Vision files, screenshots, clips and asset renders by `sha256` + `name`; pass them as `media: [{sha256, name, alt}]`. Write real `alt` text. A Vision card can be copied whole with `vision_card: "v_7f3k2"`. A local file goes as `{path}` (the node uploads it). Videos: MP4 (H.264) or WebM, up to 500 MB.
5. **Draft it:** `weld_devlog_draft { date, title, summary, cards }`. It always stays a draft (a published day becomes "changed since").
6. **Hand back:** show the headline and cards in a few lines, and tell the person: "Review it in the Marketing tab (Devlog), then press **Publish** on the day." Offer social drafts for it (below).

## Product page, press kit, social drafts

- `weld_marketing_get` shows every draft and what is published; change only the fields you were asked about with `weld_marketing_draft { product | press | social }` (other fields are kept).
- Writing guidance for each (tagline length, pitch shape, fact sheet, the three social formats): [reference/marketing.md](reference/marketing.md).
- Social posts are copy for the team to post themselves: Weld never posts. Promote a devlog day with `day: "YYYY-MM-DD"`.
- The public web build is picked by a person in the Marketing tab (a ready three.js web zip or Unreal Web package); suggest the latest green one, don't pick it.

## Never

- Publish, or tell someone their pages are live when they haven't pressed Publish.
- Use teammates' raw transcripts, private messages or anything outside Weld's shared records.
- Put emails, tokens, hub URLs, Work ids or file paths in public text.
- Use another game's or real company's name, art or branding as if it were this game's.
