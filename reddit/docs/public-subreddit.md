# The public demo subreddit (plan M16)

The owner's runbook for [plan.md](plan.md) step M16: a public subreddit under 200 members with the uploaded app installed, so that the scheduler makes Mon 30 Nov's post (Day #4) there at 13:00 UTC and the contest's "demo post" link ([contest.md](contest.md)) has somewhere to point. Every step here is done by hand, by the owner: none of it is code, and no agent runs a `devvit` command.

The subreddit is `r/AFlockToTalkAbout`: it exists, the owner moderates it, and the app is installed there (owner, 2026-11-28). [m16-instructions.md](m16-instructions.md) has the steps as they stand since.

These steps were written from the repository and from what is known of Devvit; none was run when this was written. Where Reddit's screens or the `devvit` command differ from what is said here, go by what they say and correct this file.

## What to know before starting

- **Installing the app makes a post at once.** The install trigger asks for the day's post, the same as the scheduler does (`devvit.json` `onAppInstall`, `reddit/app/src/server/core/daily-post.ts`). An install on Sat 28 Nov makes a Day #2 post, on Sun 29 Nov a Day #3 post. **That is accepted**: the public subreddit's first post is the install's, of whatever day it is installed on, and Day #4 on Mon 30 Nov is the first one the scheduler makes there. (The plan first said the public subreddit would start at Day #4.)
- **Install by Sun 29 Nov, 23:59 UTC.** An install on 30 Nov before 13:00 UTC makes Day #4's post itself, and the scheduler's first own post there would be Day #5 on 1 Dec, a day less to find out whether the cron fires on that subreddit.
- **Each subreddit has its own Redis.** The public subreddit starts with no runs, no board and no streaks; nothing comes over from the dev subreddit. The `diagnosticsUsers` setting is per install too, and starts empty.
- **The app is uploaded, never published.** `devvit publish` and `npm run launch` send it to Reddit for public review; neither is part of this. An uploaded app can be installed by its owner on a subreddit of under 200 members that the owner moderates.
- Days change at 00:00 UTC; the scheduler posts at 13:00 UTC.

## 1. Create the subreddit

- Open Reddit's "create a community" page, logged in as the account that owns the app.

  ```
  open https://www.reddit.com/subreddits/create
  ```

  Expected: Reddit's form for a new community.
- Give it its name (this is `AFlockToTalkAbout`), and set its type to **Public**. Not restricted, not private: the judges must be able to open it logged out.
  Expected: `https://www.reddit.com/r/AFlockToTalkAbout/` opens in a private browser window, logged out.
- Leave it not marked as 18+ (mature): a mature community is hidden behind a prompt for logged-out visitors.
- Do not promote it: it has to stay under 200 members until judging is over.
  Expected: the member count on the community's page is 1.

If the subreddit cannot be public for some reason, the contest's other road is to install the app `dr-admin-approve` there so that Reddit's admins can join ([contest.md](contest.md), "What to submit").

## 2. Upload the version to install

Skip this if the version already on the dev subreddit is the one to show: an install takes the newest uploaded version.

- Check the login.

  ```
  npx --prefix reddit/app devvit whoami
  ```

  Expected: your Reddit username. If not, run `npx --prefix reddit/app devvit login` and try again.
- Upload, from the main checkout on `main`.

  ```
  pnpm reddit:upload
  ```

  Expected: `pnpm check` and `pnpm reddit:check` pass, then `devvit upload` prints the new version number. A failed check uploads nothing.

## 3. Install the app on the subreddit

- Install it, from `reddit/app`.

  ```
  cd reddit/app && npx devvit install AFlockToTalkAbout
  ```

  Expected: a line saying `one-dude-and-his-dog` is installed on `r/AFlockToTalkAbout`, with its version. If the command is refused, install from the app's page instead: open `https://developers.reddit.com/apps/one-dude-and-his-dog`, choose Install and pick `r/AFlockToTalkAbout`.
- Open the subreddit.

  ```
  open https://www.reddit.com/r/AFlockToTalkAbout/
  ```

  Expected: one post, pinned, titled `One Dude and His Dog · Day #N · <day> <date>` for the UTC day of the install (Day #2 on Sat 28 Nov, Day #3 on Sun 29 Nov). If there is no post after a minute, use the subreddit's menu item "Post today's now" (moderators only): it makes the post, or opens the one there is.

## 4. Check it

- Open the post on a phone, in the Reddit app.
  Expected: the splash, with the day, Pasture's card and Play; nothing in "today's best" yet.
- Press Play and finish the day's run with points.
  Expected: the "you have played today's run" popup, with your row on the day's board and `streak · 1 day`.
- Open the same post in a private browser window, logged out.
  Expected: the post and its splash are shown. (A logged-out visitor's button reads Practice, with "log in to play for today's board" under it: plan M14.)
- Set who may see diagnostics on this subreddit, if anyone should: open the app's settings for this install and fill "Players who may see diagnostics" with your handle.

  ```
  open https://developers.reddit.com/r/AFlockToTalkAbout/apps/one-dude-and-his-dog
  ```

  Expected: the settings page of the install, with that one field. Empty means nobody sees the diagnostics button there, which is right for a judge.

## 5. Mon 30 Nov, after 13:00 UTC

- Open the subreddit.

  ```
  open https://www.reddit.com/r/AFlockToTalkAbout/
  ```

  Expected: a new post, `One Dude and His Dog · Day #4 · Mon 30 Nov`, pinned, and the day before's no longer pinned. Nobody made it by hand: it is the scheduler's.
- If it is not there by 13:10 UTC, use "Post today's now" from the subreddit's menu, so the day has its post, and look at the app's logs for the `[day]` lines.

  ```
  cd reddit/app && npx devvit logs AFlockToTalkAbout --since 1h
  ```

  Expected: a `[day] scheduler: …` line saying what was made, or an error that says why not.
- Then, in the plan: M2's "left: the same on the public subreddit" and M16 are done; say so in section 2 of [plan.md](plan.md).

## 6. Every day until judging is over

- **The board must not be empty when a judge arrives.** A run of no points is on no board, and each account has one scored run a day. So: play the day's run, with points, every day after 13:00 UTC, and ask anyone you invite to do the same. No made-up scores are put on a public board.
- Keep the subreddit under 200 members.
- An upload installs nowhere: this subreddit stays on its version until `npx devvit install AFlockToTalkAbout` is run in `reddit/app` (seen 2026-11-28: 0.0.74 was uploaded and both subreddits stayed on 0.0.73). It is moved by hand, after the dev subreddit has shown the build to be right (owner, 2026-11-28). After each such install, see that it took (`npx devvit list installs` in `reddit/app`): open the day's post and look at the build's name in diagnostics, or update the install from the app's page (the same address as in section 4).

## 7. The links Devpost needs

Fill these in once they exist ([contest.md](contest.md), "What to submit"):

| What | Link |
|---|---|
| App listing | `https://developers.reddit.com/apps/one-dude-and-his-dog` |
| The public subreddit | `https://www.reddit.com/r/AFlockToTalkAbout/` |
| A post running the game | to fill in: a day's post from that subreddit |
