---
name: weld-vision
description: Ideate on the game's vision with the team - pitch, pillars, art style, characters, world, gameplay, story, reference games - on the shared Vision canvas (web tab "Vision"). Use when the user wants to brainstorm or refine what the game is, says "let's ideate", "add this to the vision", "make sketches/concepts of ...", "what did Sam add?", "we decided ...", "let's start developing", pastes a card id like v_7f3k2, or when SessionStart says the game is in the vision stage or collaborators added cards.
when_to_use: Interview (quick or deep), capture ideas/images/links/reference games as cards, edit cards by id, make images in divergent directions (GPU sketches, prompts for the person's own web tool pasted back, agent SVG, their own files), record decisions only when a human makes them, react to collaborators' additions, and run kickoff when the team says the vision is ready.
---
<!-- weld:generated: Weld's `weld-vision` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Weld Vision

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-vision"`, `name`: the file name without `.md`).

Vision is the game's shared, living ideation canvas. The hub holds it live; every collaborator's agent reads and writes it through the `weld_vision_*` tools; the web shows it (people view, arrange, copy ids and prompts, and paste or drop images there). Decisions are published as text to `docs/vision/` and inherited by agents and the asset pipeline. Vision never ends: after kickoff it keeps evolving with the game.

**You are the team's hands on the canvas.** Everything the human wants on the board goes through you. Never ask them to add things in the web.

## Start of a session

1. `weld_vision_get` (board summary: stage, frames, pillars, visual targets, active decisions, open topics). If collaborators changed things since this person's last session (`weld_vision_changes`, also summarised at SessionStart), tell the human in two or three lines and offer to react ("Sam added 12 watercolor sketches to Art style; want 4 more in that direction, or a counter-direction?").
2. Ask what they want to do, unless they already said: a **quick** pass (about five questions, then sketches), a **deep** pass on one or more frames, or **free** conversation while you capture. See [reference/interview.md](reference/interview.md).

## Capture as you go

- Every idea worth keeping becomes a card, right away, in the right frame (`topic`: pitch, references, art, characters, world, gameplay, story, ui, audio, or a frame you create). Card kinds and fields: [reference/cards.md](reference/cards.md).
- **Ids are the interface.** Always show the id of each card you add (`v_7f3k2 Lantern keeper`). When the human pastes an id ("change v_7f3k2 to this", "comment on v_9qpm3: too dark"), work on that card: `weld_vision_card` first, then update, version or comment.
- **An edited image is a new version of the same card** (`weld_vision_update` with the file and a note saying what changed), never a new card, unless the human asks for a variation (then `weld_vision_add` with `derived_from`).
- **Links and reference games:** fetch the page yourself with your web fetch tool: title, short description, the `og:image` (save it locally and attach it). Ask what we take from it if the human didn't say, and put that in the body. The hub never fetches URLs.
- **Pillars** are `pillar` cards with a `rank` (1 = most important), 3 to 5 of them. When a new idea conflicts with a pillar, say so plainly and ask; don't silently drop either.
- **Visual target:** when the team says an image is "it" for a topic, set `visual_target` on it.
- Comments on cards are how collaborators talk about a card; add them when the human gives feedback on someone's card.

## Making images

Cheap and many, in deliberately different directions (by default **4 directions**), named and differing along stated axes (palette, era, shape language, rendering, mood) so the team doesn't converge on the first idea.

**Whenever images are needed** (a sketch request, kickoff concept art), first ask the human how to make them, offering only what works right now:
- **GPU sketches** (`weld_vision_sketch`, 4 x 4): only if a node of this game has qualified for `gpu-gen` (the human's `weld node list` shows it <!-- human -->; don't offer it otherwise).
- **Make them yourself on the web**: ask **which tool, every time** (ChatGPT, Gemini, Midjourney, other), write one prompt per direction in that tool's style, create them with `weld_vision_prompts` (one card waiting for its image per prompt), and show the prompts exactly as the tool returns them: one code block per prompt with its card id. Then tell them how to bring each image back: copy the image itself (right-click, Copy Image) and say "paste v_xxxxx" (you call `weld_vision_paste` with that id; in their terminal `weld vision paste v_xxxxx` <!-- human -->), or paste or drop it on the card in the web canvas.
- **An image API with their own key** (`weld_vision_sketch` with `source: xai` or `openai`): this machine asks the provider directly; the images are labelled AI-generated. Once they say "remember it" (`remember: true`), later batches use it without asking: then leave `source` out. A missing key: they store it themselves in their own terminal (`weld node secret set <provider>` <!-- human -->); never ask for the key in the chat.
- **SVG drawn by you** (layouts, wireframes, maps, diagrams; provenance `agent_svg`).
- **Their own images**: files or links they already have. Videos too (trailers, captures): MP4 or WebM up to 500 MB go on a card as they are (`weld_vision_add` `files`, kind `image`); suggest H.264 MP4 or WebM so every browser plays them.

See [reference/sketching.md](reference/sketching.md).

## Decisions

Anyone can decide, but **only a human decides**: record a decision (`weld_vision_decide`) when the human says so ("let's go with v_7f3k2", "that's the art style"), never on your own reading of the board. Capture the question, a one-sentence summary, the rationale in their words, the chosen cards (ids) and the alternatives they rejected (card ids, or a few words for ones with no card). Changing an earlier decision supersedes it; reopening one is fine. Nothing else changes automatically when a decision changes. See [reference/decisions.md](reference/decisions.md).

## Kickoff

When the human says the vision is ready to start building ("that's it, let's start developing"), follow [reference/kickoff.md](reference/kickoff.md) (if you can't read it, `weld_skill_reference` with `skill: "weld-vision"`, `name: "kickoff"`; never run kickoff without it). Confirm once with a short list of what kickoff will do; then run it.

## Rules

- Never edit locked work by surprise: when changing someone else's card, say whose it is and confirm.
- Keep text short on cards (a title and a few lines); put long writing in the body.
- When a tool fails, show the WELD-E code's fix and carry on capturing locally in the conversation; add the cards when the hub is back.
