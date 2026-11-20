# Cards and tools

| Kind | Use for | Key fields |
|---|---|---|
| `note` | an idea, mechanic, character, place (text, optional image) | title, body |
| `image` | sketch, paintover, reference picture, screenshot | a version with the file |
| `link` | any web page: video, art, article | `link {url, site, description}`, preview image as the version |
| `game_ref` | a real game we take something from | `link` to its store/wiki page, body = what we take and what we avoid |
| `pitch` | "X meets Y" | title ("Stardew Valley meets Dark Souls"), `refs` = the game_ref cards, body = the twist |
| `pillar` | a ranked design pillar | `rank` 1..5, short title, body = what it means in practice |

Common fields: `topic` (frame slug) or `frame` id, `near` (put it next to a card), `tags`, `refs`, `derived_from`, `visual_target`.

Tools (all through the local Weld node; all also take `project` and `cwd`):
- `weld_vision_get` - the board summary (stage, frames with counts, pillars, visual targets, pitch, decisions, open topics, recent cards). `topic` (slug, `vfr_` id or `inbox`), `status`, `archived`, `full` for JSON.
- `weld_vision_card` - one card (`id`) with versions (file links, provenance), comments and decisions.
- `weld_vision_add` - `kind`, `title`, `body`, `topic`|`frame`, `near`, `rank`, `visual_target`, `link {url, site, description}`, `refs`, `derived_from`, `tags`, `files` (local paths: png/jpg/webp/gif/svg up to 25 MB each, or mp4/webm videos up to 500 MB, kept as uploaded (H.264 MP4 or WebM play in browsers; a video card is kind `image`, its image file is the poster); up to 16; the node uploads them), `provenance` (`upload` default with files, `agent` without; `url` with `source_url`; `agent_svg`), `note`. Returns the new id first.
- `weld_vision_update` - `id` plus any of `title`, `body`, `status` (`open`|`archived`), `rank` (0 clears), `visual_target`, `link`, `refs`, `tags`, `topic`|`frame`|`near`. Passing `files` or `note` adds a **new version** of the same card (with `provenance`, `source_url`, optional `body`).
- `weld_vision_comment` - `id`, `body`, optional `files` (paintovers).
- `weld_vision_move` - `cards` plus one of `topic`, `frame` or `near` (no free x/y; people arrange on the web).
- `weld_vision_frame` - `action` add|rename|reorder|archive|unarchive, `frame` (topic or `vfr_` id), `title`, `topic`, `order`.
- `weld_vision_decide` - `action` record (default)|supersede|reopen; `topic`, `question`, `summary`, `rationale`, `chosen` (card ids only), `rejected` (card ids and/or short text for alternatives with no card), `rejected_notes` (text only), `supersedes`; `decision` (the `vdc_` id) to reopen.
- `weld_vision_changes` - what teammates changed since this person last looked (moves their "last seen" mark; `peek` to look without moving it; `since` for a seq).
- `weld_vision_sketch` - `directions [{name, prompt}]` (1-8), `count` (1-8, default 4), `topic`|`frame`|`near`, `width`, `height`, `seed`, `source` (`local-gpu`|`xai`|`openai`|`api`; leave out for the default: this machine's GPU, else the remembered choice, else a GPU node of the game), `remember`. Returns the job (GPU) or the source (image API) and the placeholder card ids. (`fake` is for tests only.)
- `weld_vision_prompts` - prompts for the person's own web tool (see sketching.md): `tool` (as they named it), `directions [{name, prompts: [text]}]` (1-8 directions, 1-8 prompts each, 32 at most), `topic`|`frame`|`near`, `tags` (extra, e.g. `kickoff:characters`). One image card per prompt waiting for its image (`prompt {text, tool, direction}`, tag `prompt`). Returns each prompt in its own code block with its card id: show it like that.
- `weld_vision_paste` - the image the person copied, read off this machine's clipboard: `id` fills that card (a new version; made in its prompt's tool, from that prompt), or without `id` a new image card in `topic`|`frame`|`near` with `title`; `tool` when no prompt says it, `note`. Errors: `WELD-E2244` no image, `WELD-E2246` a link/path was copied, `WELD-E2245` no clipboard tool.
- `weld_vision_kickoff` - kickoff, only when the human says so (see kickoff.md): `art_direction {summary, style_words, negative, palette [{name, hex}], do, dont, reference_cards, decisions}` (omit on a re-run to keep the stored one), `batches [{category: key_art|characters|environments|props_ui, directions?, count?}]` (`directions: []` skips one), `concept_art` (`gpu`|`xai`|`openai`|`api`|`web`|`skip`, as the human chose; not set = the remembered image API if this machine has no GPU, else nothing made and the result says to ask), `remember`, `engine` (`ue` or not set = Unreal at the default version: 5.9 preview when installed, else 5.8; `ue5.8`/`ue5.9` pick one; `web`, `ios` SpriteKit 2D, `ios-realitykit` 3D), `style` (stylized|realistic|lowpoly), `dry_run`. Reports each step: art direction, scaffold (Work, branch, merge, kept files), GDD next steps, sketch batches (job + placeholder ids, skipped categories), stage.

People can do the same from their own terminal <!-- human -->: `weld vision add [file] [--text] [--topic] [--title] [--kind]`, `show <id>`, `list`, `open [<id>]` (opens the canvas), `changes`, `paste [<id>] [--topic] [--title] [--tool] [--note]` (the copied image), `kickoff [--art-direction art.toml|json] [--batches b.json] [--concept-art gpu|xai|openai|web|skip] [--remember] [--engine] [--style] [--dry-run]`.
