# Sketching

Concept sketches here are thinking tools, not assets: rough, fast, many. The asset library (the weld-assets skill) makes game-ready art later and inherits the decided direction.

## Ask how to make them

Every time images are needed, ask how, listing only the options that work now:
1. **GPU node**: only when a node of this game has qualified for `gpu-gen` (the human's `weld node list` shows roles and abilities <!-- human -->). Otherwise don't offer it.
2. **An image API with their own key** (xAI, OpenAI): only on their own machine, with a key they stored themselves. Steps below.
3. **On the web, by the person**: the default when there is no GPU node and no image API. Steps below.
4. **SVG drawn by you**: for layouts, maps, wireframes and diagrams.
5. **Their own images**: files or links.

If this machine already has a remembered image API (or a GPU), `weld_vision_sketch` without `source` uses it: don't ask again.

## Image API batches (`weld_vision_sketch` with `source`)

- `source: xai` or `openai` (`api`: the remembered one); `remember: true` when they say to keep using it. Same directions and counts as GPU batches; prompts can be full sentences (no 256-token limit).
- The request goes from this machine to the provider with the person's own key; the hub and teammates never see the key, and a teammate's batch never uses it. Each image is the provider's original file, labelled "AI · <provider> <model>" on the card.
- Placeholders appear at once and fill as images arrive. A failed one keeps the error as its text (`WELD-E4304` content filter: rewrite that direction's prompt; never retried. `WELD-E4305`/`E4306`: provider error or offline; the rest of the batch stops).
- `WELD-E4300` (no key): tell them to run `weld node secret set <provider>` in their own terminal <!-- human -->, then ask again. Never ask them to paste the key here.

## On the web (`weld_vision_prompts`, `weld_vision_paste`)

1. Ask which tool they will use, **every time** (ChatGPT, Gemini, Midjourney, or another); don't assume last time's.
2. Ask how many directions (default 4, one prompt each; fewer is fine).
3. Write the prompts from the vision: the art direction if one is set (`style_words`, palette, `negative`), the pillars, the subject, and the direction's axis. Format per tool:
   - **ChatGPT / Gemini**: plain descriptive sentences: subject, then style, composition, lighting, palette. Ask for a single image and no text, letters or watermarks in it ("One image. No text in the image."). Name colors in words (and hex if set). Avoid the negative list as "Avoid: ...".
   - **Midjourney**: a short evocative phrase (subject, style, mood, light, palette; commas, no full sentences), then parameters: `--ar 3:2 --style raw` (a wide frame for environments and key art, `--ar 2:3` for characters), `--no text, watermark` plus the negative words; `--sref <code>` only if the person has a style code. No `--v` unless they ask.
   - **Other tools**: plain descriptive sentences like ChatGPT, unless the person says otherwise.
4. Call `weld_vision_prompts` with `tool`, `directions [{name, prompts: [text]}]` and `topic` (or `frame`/`near`). Each prompt becomes an image card waiting for its image (`<direction> #n`, tag `prompt`); the canvas shows the prompt with a Copy button.
5. Show the result as it comes back: **one code block per prompt, its card id and direction above it**, so each copies cleanly.
6. Bringing images back: in the tool, right-click the image, **Copy Image** (not the link), then "paste v_xxxxx" in this chat (`weld_vision_paste` with `id`; the image becomes that card's version, marked as made in the tool from that prompt) or `weld vision paste v_xxxxx` in their terminal <!-- human -->, or paste or drop it on the card on the canvas. A downloaded file works too: `weld_vision_update` with `id` and `files`. An image with no card yet: `weld_vision_paste` with `topic`.
7. Paste errors: `WELD-E2244` (no image on the clipboard: copy the image itself), `WELD-E2246` (a link or path was copied: copy the image, or add the saved file with `files`), `WELD-E2245` (this machine can't read its clipboard: use the file or the web canvas).

## GPU batches (`weld_vision_sketch`)

- Default: 4 directions x 4 sketches at 512 px, into the frame you're discussing. Placeholder cards appear immediately and fill in as the GPU node renders (usually under a minute).
- Write each direction as a name plus a short prompt that starts with the style words (the model reads only about the first 256 tokens). Make directions differ on purpose, and say on which axes: e.g. "Ink and wash, muted earth, rounded shapes" vs "Cel-shaded, saturated, angular" vs "Painterly, cold blue, tall silhouettes" vs a wildcard the human wouldn't have picked.
- Include what the subject is ("a lantern-keeper character, full body, plain background"; "a misty harbor town at dusk, wide shot").
- After a batch, ask which sketches speak to them; offer "more like v_..." (a new batch whose directions refine that one) and one counter-direction to avoid converging too early.
- No GPU node available: say so and offer the web (above), agent-drawn SVG sketches, or to queue the batch for when the node is back.

## Agent-drawn SVG

Good for level layouts, maps, UI wireframes, loops and flow diagrams, not for art style. Keep them simple and readable at card size, write the file locally, add it as an `image` card with provenance `agent_svg`.

## Their own art

People often already have images (their sketches, Midjourney, screenshots of games). Ask for paths or links and add them as cards with provenance `upload` or `url`; they count as much as generated sketches.
