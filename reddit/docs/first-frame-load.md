# What Reddit's page fetches before the first frame

Measured 2026-11-27 on the branch `day-before-assets` (main at e4f5c6e plus the day asked ahead of the game). Measure only: nothing was changed for it.

## How

- The page: `pnpm reddit:preview` (the production build with Reddit's host config, served by `vite preview` on this Mac), opened at `/`, which is Reddit's page: straight into the day's Pasture, 70 sheep on Day 1.
- The browser: Chromium 1228 (Playwright's, headless, GPU on, sound muted), a 390 × 844 phone viewport at 2x, cache off, so every load is a first load.
- The network: throttled through the DevTools protocol. "Fast 4G" is Chrome DevTools' profile of that name: 9 Mbit/s down and 1.5 Mbit/s up (both × 0.9), 165 ms latency. "Slow 4G" is 1.6 Mbit/s down, 750 kbit/s up (× 0.9), 562 ms. The slow 3G row is 400 kbit/s both ways and 2 s latency.
- The first frame: the moment `html.booting` is removed (`src/main.ts`: the second frame drawn), polled every 10 ms. Times are from the page's first request.
- Bytes are transferred bytes (headers and body as sent). `vite preview` gzips the HTML, the scripts, the main stylesheet and the JSON, and sends models, textures and sound as they are; Reddit's own servers may compress differently, so the script figure is this server's.
- Not measured: a real phone, Reddit's web view, Reddit's servers. A phone's CPU is slower than this Mac's: with the CPU slowed 4x and Fast 4G the first frame moved little, with slow networks the network is nearly all of it.

## Fast 4G, three loads

The first frame came at 2.13 s, 2.13 s and 2.07 s. Fetched and finished before it, the same every time:

| Type | Requests | Transferred | What |
|---|---|---|---|
| Page | 1 | 4.5 kB | `index.html` (gzip) |
| Style | 2 | 14.5 kB | the game's stylesheet (gzip), the error box's |
| Script | 4 | 377.2 kB | `three` 196.0 kB, the game 177.2 kB (746 kB and 543 kB before gzip), `host.js` 2.8 kB, the error box 1.2 kB |
| Server | 2 | 0.5 kB | `/api/day`, `/api/diagnostics/allowed` |
| Models | 18 | 419.7 kB | every `.glb` the game has, the ones Pasture never shows too (bull, wolf, mortar, laser gun, shell, star, Mary, Bo, Red, Mod: 231 kB of it) |
| Textures | 2 | 186.0 kB | `GrassGround.png`, `StrawGround.png` (PNG, not KTX2) |
| Sound | 1 | 1.8 kB | `audio/game-audio.json`, the sound list (gzip) |
| Decoders | 0 | 0 | none: no Draco, Basis or KTX2 file is asked for |
| **All** | **30** | **1,004 kB** | |

In order: the page at 0, its scripts and stylesheets from 0.18 s, `/api/day` sent at 0.36 s and answered at 0.53 s, both scripts in by 0.74 s, the game started at 0.77 s, the 20 models and textures and the sound list asked for together at 0.79 s and all in by 1.88 s, the first frame at 2.1 s.

## Sound

- No sound file is waited for. The game waits for the sound list only; the sound files are asked for at 1.91 s, 0.2 s before the first frame, and none has arrived when it is drawn. They finish at 4.56 s, so for the first 2.4 s of the game some sounds are not there yet.
- What is asked for then, all at once: 21 files from `audio/` (1,833 kB) and 13 from `audio-proto/` (153 kB), 1,986 kB in all, twice everything fetched before the first frame.
- The format: Chromium takes the Opus `.webm` of every sound in `audio/` (21 of 21, no `.m4a`). Safari and the iPhone's Reddit app were not measured; they would be expected to take the `.m4a`.
- `audio-proto/` is fetched: 13 `.mp3` files, the shepherd's spoken commands (`audio-proto/shepherd/Command.*.mp3`, 8 to 15 kB each), which `public/audio/` has no files for.
- The biggest: `audio/Sheep/Move/00.webm` is 1,014 kB, more than half the sound and as much as everything before the first frame. Then `Dog/Pant/00.webm` 230 kB and `Pasture/Bed/00.webm` 212 kB.
- One more script follows the first frame: the `replay` chunk, 11.2 kB.

## Slower connections

| Profile | CPU | `/api/day` sent | answered | game starts | first frame |
|---|---|---|---|---|---|
| No throttle | 1x | 0.12 s | 0.12 s | 0.2 s | 0.8 s |
| Fast 4G | 1x | 0.36 s | 0.53 s | 0.77 s | 2.1 s |
| Slow 4G | 4x slower | 1.22 s | 1.80 s | 3.4 s | 8.8 s |
| Slow 3G (400 kbit/s, 2 s latency) | 6x slower | 4.29 s | 6.36 s | 12.1 s | 29.9 s |

The same 1,004 kB is fetched before the first frame on each, and each played the day's course (`[scene] mode pasture seed 1167440287, the day's course: 70 sheep`).

## The day's request, before and after it was moved

Before (main at e4f5c6e) the game asked for the day as it started, in the same moment as its 20 models and textures. Now Reddit's host script asks as it is evaluated, while the game's script is still downloading.

| Profile | Sent, before | Sent, now | Answered, now | Game starts and asks |
|---|---|---|---|---|
| Fast 4G | 0.78 s | 0.36 s | 0.53 s | 0.77 s |
| Slow 4G, CPU 4x | 3.42 s | 1.22 s | 1.80 s | 3.4 s |
| Slow 3G, CPU 6x | 12.09 s | 4.29 s | 6.36 s | 12.1 s |

So the answer is in hand before the game starts on all three, 0.2 s to 5.7 s ahead, and it no longer shares the line with the assets.

The 6.5 s answer seen while M10 was built was not reproduced here: with main's code and these throttles the day still arrived (0.2 s to 2.0 s after it was asked for), on a hardware and a software renderer and with the CPU slowed 40x. To see the difference a server that is slow to answer was put in its place (the request held for 5 s by the test before it was passed on), on Slow 4G with the CPU 4x slower:

| | `/api/day` sent | answered | game asked | result |
|---|---|---|---|---|
| Before | 3.50 s | given up at 7.5 s | 3.50 s | a course of its own (seed 39950…), nothing held back |
| Now | 1.32 s | 6.94 s | 3.53 s | the day's course, seed 1167440287, 70 sheep |
| Now, held 9 s | 1.34 s | given up at 7.56 s | 3.56 s | a course of its own, and the console says so: `[daily] no answer from /api/day in 4000 ms: not the day's course, a course of its own` |

The limit is unchanged: 4 s from the moment the game asks. What the request gained is the time the game's script takes to arrive.
