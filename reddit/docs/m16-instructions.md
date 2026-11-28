# M16: the public demo subreddit, step by step

The owner's steps for [plan.md](plan.md) step M16, as they stood on Sat 28 Nov 2026. This is the short form of [public-subreddit.md](public-subreddit.md), trimmed to what applies on that day: read the runbook for the reasons. Neither has been run: where Reddit's screens or the `devvit` command differ from what is said here, go by what they say and correct both files.

The subreddit is `r/AFlockToTalkAbout`: it exists and the owner moderates it (owner, 2026-11-28).

- **Deadline: Sun 29 Nov, 23:59 UTC**, so that Mon 30 Nov's post (Day #4) is the scheduler's own.
- **No upload is needed first.** Version 0.0.72 is uploaded (28 Nov), and an install takes the newest upload.
- **The app stays uploaded, never published.** Nothing here sends it to Reddit for review. Reddit's launch guide (`developers.reddit.com/docs/guides/launch/launch-guide`) is the publishing path, `devvit publish`, which the contest forbids ([contest.md](contest.md)): only its readiness list is followed, in section 6. The guide itself could not be read on 28 Nov (the site refused the fetch): section 6 is from [platform-notes.md](platform-notes.md).

## 1. Check the subreddit

- See which account the `devvit` command is logged in as. Expected: the account that moderates `r/AFlockToTalkAbout`. An install is refused for any other.

  ```
  npx --prefix /Users/buckfactor/claude/projects/odhd-reddit/reddit/app devvit whoami
  ```

- Open the community's settings, logged in as that account. Expected: the type is **Public** (not restricted, not private) and 18+ is off. Change them there if not.

  ```
  open https://www.reddit.com/mod/AFlockToTalkAbout/settings
  ```

- Open it in a private browser window, logged out. Expected: the community's page shows, with no login wall and no mature-content prompt, and under 200 members.

  ```
  open https://www.reddit.com/r/AFlockToTalkAbout/
  ```

- Do not promote it: it has to stay under 200 members until judging is over.

## 2. Install the app

- Go to the app's folder. Expected: no output.

  ```
  cd /Users/buckfactor/claude/projects/odhd-reddit/reddit/app
  ```

- Install. Expected: `Successfully installed version 0.0.72!`. If it is refused, open `https://developers.reddit.com/apps/one-dude-and-his-dog`, choose Install and pick the subreddit.

  ```
  npx devvit install AFlockToTalkAbout
  ```

- Open the subreddit. Expected: one pinned post titled `A Flock to Talk About · Day #2 · Sat 28 Nov` (or `Day #3 · Sun 29 Nov` for an install on Sunday, UTC). If there is none after a minute, use the subreddit's moderator menu item "Post today's now".

  ```
  open https://www.reddit.com/r/AFlockToTalkAbout/
  ```

## 3. Check it

- Open the post on a phone, in the Reddit app. Expected: the splash with the day, Pasture's card and Play, and an empty board.
- Press Play and finish the day's run with points. Expected: the "you have played today's run" popup with your row on the board and `streak · 1 day`.
- Open the post in a private browser window, logged out. Expected: the splash, with a button reading `Practice` and `log in to play for today's board` under it. This is also the first place M14 (logged-out play) can be seen on Reddit.
- Back on the splash, press `full board ›`. Expected: the board page opens with the day's runs. This is the first try of a second expanded entry point on Reddit.
- Optional: let yourself see diagnostics there by putting your handle in "Players who may see diagnostics". Expected: the install's settings page with that one field. Left empty, nobody sees the diagnostics button, which is right for a judge.

  ```
  open https://developers.reddit.com/r/AFlockToTalkAbout/apps/one-dude-and-his-dog
  ```

## 4. Mon 30 Nov, after 13:00 UTC

- Open the subreddit. Expected: a new pinned post, `A Flock to Talk About · Day #4 · Mon 30 Nov`, with the day before's no longer pinned. Nobody made it by hand: it is the scheduler's.

  ```
  open https://www.reddit.com/r/AFlockToTalkAbout/
  ```

- If it is not there by 13:10 UTC, use "Post today's now" so the day has its post, then read the logs from `reddit/app`. Expected: a `[day] scheduler: …` line saying what was made, or an error saying why not.

  ```
  npx devvit logs AFlockToTalkAbout --since 1h
  ```

- Then, in the plan: M16 and M2's "left: the same on the public subreddit" are done; say so in section 3 of [plan.md](plan.md).

## 5. Every day until judging is over (16 Dec)

- Play the day's run, with points, after 13:00 UTC, so the board is never empty when a judge arrives. A run of no points is on no board, and each account has one scored run a day.
- Keep the subreddit under 200 members.
- An upload installs nowhere: each subreddit stays on its version until it is installed again (seen 2026-11-28: version 0.0.74 was uploaded and both subreddits stayed on 0.0.73). The `publish-everywhere` skill installs only on the dev subreddit, so this one moves by hand (owner, 2026-11-28): a judge never sees a build that was not first seen on dev. From `reddit/app`, once the dev subreddit looks right. Expected: `Successfully installed version …` with the version just uploaded.

  ```
  npx devvit install AFlockToTalkAbout
  ```

- To see which version each subreddit is on, from `reddit/app`. Expected: `AFlockToTalkAbout` and `one_dude_and_his__dev`, each with its version.

  ```
  npx devvit list installs
  ```

## 6. The launch guide's readiness list

What Reddit asks of a game before launch, as [platform-notes.md](platform-notes.md) has it. None of it needs `devvit publish`. Check each on the public subreddit's post.

- The game is in a dedicated subreddit, not a test one. Expected: `r/AFlockToTalkAbout`, with a description and an icon of its own.
- The post has a custom first screen. Expected: the splash, not Devvit's default loading screen.
- Nothing scrolls inside the inline post. Expected: the splash fits its frame on a phone and on desktop.
- It works on a phone and on desktop. Expected: Play opens the game in both.
- A new visitor understands it at once. Expected: the splash says what the game is and what Play does.

## Things to know

- The public subreddit starts empty. It has its own Redis: no runs, board or streaks come over from the dev subreddit, and its diagnostics allow-list starts empty.
- Days change at 00:00 UTC; the scheduler posts at 13:00 UTC.
- Once the subreddit exists, put its name in [public-subreddit.md](public-subreddit.md) (its header and the links table in section 7) and in the plan.
