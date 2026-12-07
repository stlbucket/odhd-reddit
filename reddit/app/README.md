# A Flock to Talk About

A daily sheepdog game for Reddit. You are the shepherd at the gate, and you never touch a sheep: you call commands to your dog, Doug, and he moves the flock. Every day there is one new pasture, the same for everyone, and you get one scored run at it.

- Play it: [r/AFlockToTalkAbout](https://www.reddit.com/r/AFlockToTalkAbout/), in the day's pinned post
- App listing: [developers.reddit.com/apps/one-dude-and-his-dog](https://developers.reddit.com/apps/one-dude-and-his-dog)
- Made by Function Bucket

## The game in one minute

- A flock of 50 to 80 sheep is scattered over a fenced field with trees, rocks and the odd bull.
- **The goal: get the whole flock out through the gate.**
- The sheep move away from the dog. So you send him round behind them to gather them into one bunch, then have him walk in and push them to the gate.
- **Calm work scores more.** Sheep that walk out calmly are worth far more than sheep that run. A dog who rushes in frightens them.
- Frighten them badly and it is a **strike**: several sheep panicking at once, a sheep running into the fence, or a sheep going down. **Three strikes is a bust, and a bust scores 0.**

## How to play

Open the day's post and press **Play**. The first time, the game offers a short tutorial: it is worth the minute, and it does not use up your run.

The pad at the bottom of the screen has the dog's commands. They are the real ones a shepherd uses, and the shepherd says each one aloud as you press it.

| Button | What the dog does | Key |
|---|---|---|
| **come by** | runs round the flock clockwise | ← |
| **away** | runs round the flock anticlockwise | → |
| **walk on** | walks straight in on the flock from behind, driving it forward | ↑ |
| **easy**, then **steady** | slows whatever he is doing to half pace; press again for a quarter | shift ↑ |
| **lie down** | stops and drops where he is | ↓ |
| **stay there** | stops on his feet and stops pushing, so the sheep settle | |
| **that'll do** | leaves the sheep and comes back to you. Once he is home, the game is over | enter |

A run usually goes like this:

1. **come by** or **away**: send him round the back of the flock.
2. **stay there** or **lie down** once he is behind them, opposite the gate.
3. **walk on**: he pushes them toward the gate.
4. **easy** as they get close, so they walk out and do not bolt.
5. Small flanks, **come by** and **away**, to steer and to pick up stragglers.

Things that get in the way:

- **Bulls** wander the field. Sheep go round a bull, which can turn a tidy flock aside at the worst moment.
- **A stubborn ram** may turn and stand the dog off. The camera closes in and a **heel nip** button appears with a moving bar: press it on the green to move him on. A badly timed nip costs points.

There are five tutorials under the mortarboard button, each a minute or two: flanking, driving, going easy, the ram, and the bulls.

### By voice

In settings (the gear) there is a **listen** switch, off by default. Switch it on, allow the microphone, and you can say the commands instead of pressing them: "come by", "away", "walk on", "easy", "steady", "lie down", "stay there", "that'll do", "nip". The recogniser runs on your device; nothing you say leaves it.

## One run a day

- Each day at 13:00 UTC a new post appears with the day's pasture. Everyone gets the same field and the same flock.
- You have **one scored run** at it. It begins with your first command, so you can look the field over first. Closing the game part-way does not give the run back: it counts as it stood.
- After that the same field is free play, as often as you like.
- If you are not logged in you can still play, as practice. Log in to play for the board.

## Scores, titles and boards

- Your score earns a title, by how it compares with a textbook run of that field: Lost Tourist, Farmhand, Drover, Shepherd, Head Shepherd, Trial Champion and, at the very top, A Flock to Talk About.
- **Today's board** (the trophy button, and on the post itself) lists the day's best runs, your own place and your title.
- **Watch any run.** Every row on a board has `watch`, which plays that run back command for command. It is the quickest way to learn how the leaders did it.
- **Your streak** counts the days in a row that you put a run with points on the board.
- **The library** (the books button) opens once the day's run is played: seven classic fields from easy to difficult, each with an all-time board of its own. `practice` any of them as often as you like, or use `play` under a game's board for one scored run a day on it.

Scores are checked. The game is deterministic: the server has the same flock simulation as your device, and it replays the runs at the top of a board from their recorded commands. A run on the board marked as replayed is one the server played through itself and got the same score.

## What it uses on Reddit

- **Devvit Web**: the splash in the post, the game in expanded mode, and the full board page.
- **The scheduler**: makes and pins the day's post at 13:00 UTC, and replays the leading runs.
- **Redis**: the day's course, runs, boards, streaks, and each player's settings, so they survive a new version.
- **Post data**: each post carries its own day's course, so an old post still opens its own field.
- **A moderator's menu item**, "Post today's now", and the install trigger, which makes the first post.

It asks for nothing outside Reddit: no outside requests, no payments, no notifications.

## About this entry

- The game was made to be a Reddit daily game, with intention to deploy it elsewhere in the future. Reddit is where the whole of it is: the day's post, the scored run and its replay on the server, the boards, the streaks and the library's boards. A copy with no server behind it is at [function-bucket.com](https://function-bucket.com/), as part of a gallery of things its maker has had a hand in.
- The 3D models were built by code that an AI model wrote, and the shepherd's voice is AI-generated speech. The game says so in its credits (the books button, then `credits`), with the source and licence of every sound and library.
- The dog's commands, the words and what each asks of him, are from [sheepdog-training.com](https://sheepdog-training.com/).
- The flock model draws on Reynolds's boids (1987) and on published work on shepherding; the credits name the papers.

## For developers

This folder is the Devvit app. The game it shows is built from the repository's root and copied in, so the app is run from there, not from here.

- `pnpm reddit:preview`, from the repository's root: builds the game and serves Reddit's page locally, with no Reddit needed.
- `pnpm reddit:check`: the app's type check, lint, build and tests.
- `pnpm reddit:upload`: uploads a new version.

`../README.md` and `../docs/plan.md` have the rest.
