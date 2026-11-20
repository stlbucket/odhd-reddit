# Writing the public pages

Everything here is a draft until a person presses Publish in the Marketing tab.

## Product page (`weld_marketing_draft { product }`)

- **name**: the public name (leave empty to use the game's name).
- **tagline**: one line, under 120 characters, says what the player does ("Guide the last lighthouse keeper through a drowned city.").
- **pitch_md**: two or three short paragraphs. First: the fantasy and the core loop. Second: what makes it different. Third (optional): where it is (jam game, early demo).
- **features**: 3-6 short lines, each a thing a player can do or feel, not a tech detail.
- **platforms**: display names (`Web`, `Windows`, `macOS`, `iPhone`).
- **screenshots**: 3-6 of the best in-game images (`weld_marketing_assets`), each with alt text; **trailer**: one MP4/WebM.
- **links**: `https://` only (itch.io page, Discord, a store page). Never the hub.
- The Play button appears when a public build is published.

## Press kit (`weld_marketing_draft { press }`)

- **fact_sheet**: `Developer`, `Release date`, `Platforms`, `Price`, `Engine`, `Team size`, as `{label, value}` lines; only facts the team gave you.
- **description_md**: one paragraph a journalist can paste, then a short "History" paragraph if the team has one.
- **team**: display names and roles only, never emails.
- **logos**, **key_art**, **screenshots**, **trailer**: files from `weld_marketing_assets`.
- **contact**: only an address or page the team chose to publish.

## Social drafts (`weld_marketing_draft { social: [...] }`)

| channel | shape |
|---|---|
| `x_bluesky` | `text` ≤ 280 characters (Bluesky allows 300), one idea, one image or clip, at most two hashtags (#gamedev, #indiedev, the jam's tag if the team uses one). |
| `reddit` | `title` (what a redditor would upvote, no clickbait) + `text` (what it is, what changed, a question for feedback); suggest `subreddit` (`IndieDev`, `gamedev` Screenshot Saturday, the engine's sub) and note that self-promotion rules vary. |
| `short_video` | TikTok / Shorts / Reels: `script` is a 15-30 s shot list (hook in the first 2 s, the change, the payoff), `text` the caption; media is the clip to cut from. |

Write in the team's voice, plainly; no invented quotes, numbers or reviews. Link the devlog day (`day`) when the post promotes it.
