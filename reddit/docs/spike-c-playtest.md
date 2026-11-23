# Spike C — the empty playtest post

Done 2026-11-23. The probe ran in the Reddit app on an iPhone: expanded mode does not turn to landscape and is not full screen, and the game's build loads there unchanged. The measurements are in [platform-notes.md](platform-notes.md) under "Verified on a phone"; the app that grew out of the probe is in [../app/](../app/), and its probe page is still reachable from the splash post ("diagnostics"). What follows is the plan as it was written on 2026-11-21.

## What the post contains

- **Splash page (inline, entry point `default`):** one "open" button that calls `requestExpandedMode(event, 'probe')`.
- **Probe page (expanded, entry point `probe`):** a plain page that prints live numbers and redraws them on every resize or orientation change:
  - viewport width and height, `screen.orientation.type`, device pixel ratio
  - the four `env(safe-area-inset-*)` values
  - whether `requestFullscreen` and `screen.orientation.lock('landscape')` exist, with a button for each that reports success or the error
  - `matchMedia('(pointer: coarse)')` and `(display-mode: …)`
  - the user agent string
- **Third entry point (`game`):** the current `dist/` build of the game copied in unchanged, to see whether the real game loads under Reddit's CSP and how the pad sits. It is a static bundle, so this is a copy, not a port.

## What it answers

| Question | How to read it |
|---|---|
| Does expanded mode rotate to landscape? | Turn the phone: the width and height numbers swap, or they don't |
| Is it truly full screen? | Viewport size against the phone's screen size, plus the safe-area insets |
| Does the browser Fullscreen API work inside the webview? | The fullscreen button reports success or an error |
| Can the page force landscape? | The orientation-lock button reports success or an error |
| Does the game bundle run as-is (inline script, asset size)? | The `game` entry point shows the pasture or a blank page |

The game today is landscape-only on phones and shows a rotate overlay in portrait, and the plan assumes portrait must work. The first row decides whether that assumption stands.

## Test matrix

- iPhone Reddit app, Android Reddit app if one is to hand, mobile web (Safari or Chrome at reddit.com), desktop web.
- In each: open the post, tap open, turn the phone, press both buttons, screenshot the numbers.

## Steps

1. Kevin creates the app in the wizard and logs in (his credentials, so this part is his). See below.
2. Claude reads what the wizard generated, then writes the splash page, the probe page and the `devvit.json` entry points, and copies `dist/` in as the `game` entry. The wizard's exact command and the template's file layout have not been verified: read them before writing anything.
3. Kevin runs the playtest (`npm run dev` in the app folder, which runs `devvit playtest` and prints a `https://www.reddit.com/r/<app>_dev/?playtest=<app>` link) and opens the link on his phone.
4. Kevin sends the screenshots. Claude records the answers under "Not verified" in [platform-notes.md](platform-notes.md) and changes the portrait-first assumption in [plan.md](plan.md) if landscape works.

## Where it lives

A separate folder beside this repo, `/Users/buckfactor/claude/projects/sheep-devvit-spike`, so the wizard's template and its `package.json` do not mix with the game's pinned versions. It is throwaway: the real port gets its own scaffold in phase 1.

## What Kevin does first

- Open the wizard in a browser, sign in with the Reddit account that will own the app, pick the **Three.js** template and name the app (3–20 characters, lowercase, letters, digits, hyphens). Expected result: the wizard shows a command to run and creates a private `r/<app>_dev` subreddit.

```
open https://developers.reddit.com/new
```

- Go to the projects folder and run the command the wizard showed there, so the app lands beside this repo. Expected result: a new folder with `devvit.json`, `src/client` and `src/server` in it.

```
cd /Users/buckfactor/claude/projects
```

- Tell Claude the folder name.
