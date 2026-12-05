# Plan: voice commands

Written 2026-12-04. V0 to V3 are built: voice commands can be switched on in the website's settings. A plan for letting a player say the shepherd's commands instead of pressing them: `come by`, `away`, `walk on`, `stay there`. Off by default, a setting, and nothing is downloaded until it is switched on.

## Why it can work

- **The microphone is there.** The diagnostics popup's `microphone` row (`src/ui/mic.ts`, pull request #156) was pressed in the Reddit app on an iPhone, iOS 18.7, app version 0.0.106, on 2026-12-04: `MICROPHONE WORKS`, one iOS prompt naming the Reddit app, echo cancellation on, WebAssembly compiles, audio worklet there, the game's sound still running. A website over HTTPS has the microphone on every current browser. Reddit on desktop, the Reddit app on Android and reddit.com in a phone's browser are not tried yet.
- **Every command already goes through one door.** A button and a key both end in `App.issue(cmd)` (`src/ui/app.ts`), which works out what the pad's press means for where the dog is, gives it to the session and has the shepherd say it. A heard phrase calls the same function.
- **A heard command is an ordinary input.** The session records it as it records a press, on the tick it landed on. Run logs, replays, the server's check and the boards do not change, and `SIM_VERSION` does not move.
- **It is a handful of fixed phrases, not speech.** Spotting eight known phrases can run on the device, with no server and no audio leaving it.

## What is settled

- Off by default. A switch in the settings popup; the microphone is asked for when it is switched on, never as the page loads.
- The recogniser and its model are a chunk of their own, fetched the first time the switch goes on. A player who never switches it on downloads nothing.
- On the device only: no audio and no text of what was said is sent anywhere, kept or logged.
- The setting belongs to the device, not the player (`DEVICE_ONLY` in `src/game/saved.ts`, as graphics quality does): the microphone's permission is the browser's.
- The website first. Reddit is a flag on the host, off until V7.

## What is not known

| Question | Answered by |
|---|---|
| Which recogniser, how big its download is, how fast and how right it is on a phone | V0 |
| Whether the game's own sound (the shepherd, bleats, barks) sets it off through a phone's speaker | V0 |
| Whether Reddit's page lets a worker and an audio worklet load, and the model be fetched | V0, on Reddit |
| Whether an iPhone lowers the game's sound or moves it to the earpiece while it listens | V0, by ear |
| Whether Reddit's upload has room for the model (its limit is not documented; the game is 10 MB now) | V7 |
| The microphone on Reddit desktop (the one case in a frame), Android and mobile web | the `microphone` row, by the owner |

## The recogniser

Three candidates, in the order V0 tries them. Sizes and speeds are from memory and are V0's to measure.

1. **An open-vocabulary keyword spotter (sherpa-onnx, WebAssembly).** The phrases are given as text; no training. Expected a few MB to 15 MB with its runtime. First choice.
2. **A small model trained on our own words (TensorFlow.js speech-commands, transfer learning).** The smallest and fastest, but it needs recordings of many voices saying each command, which do not exist. Only if 1 fails on size or speed.
3. **The browser's own (`SpeechRecognition`).** No download. Chrome sends the audio to Google, an iPhone's is unreliable (and in an app's web view often does nothing though it is listed), Firefox has none. Measured in V0 for comparison only; not shipped, since it breaks "on the device only".

V0's bar: the download under 10 MB, a command given within 500 ms of the phrase ending, nine phrases in ten heard right, and no more than one false command in five minutes of the game playing aloud beside the phone. Under the bar on an iPhone and an Android phone, or the plan stops there.

## What can be said

The phrases follow the pad the player has: nothing can be said that cannot be pressed, and a phrase means what its button means (the arcade pad's `easy` follows the side the dog is on and goes on to steady, as a press does: `arcadePress`).

| Said | Pad command | Also heard as |
|---|---|---|
| come by | `come_by` | come bye |
| away | `away` | away to me |
| walk on | `walk_on` | walk up |
| stay there | `stay_there` | stay |
| easy | `easy` | |
| lie down | `lie_down` | down |
| that'll do | `that_ll_do` | that will do |
| nip | `heel_nip` | |

The shepherd pad's extra commands (`steady`, `stand`, `get out`, `get back`, `look back`) join the table when that pad is the player's. Short words that sound alike (`stay`, `away`) are V0's to prove apart; a phrase that cannot be told from another loses its short form.

A phrase is ignored wherever a press is: when the game is over, in a ram's stand-off (only `nip`), while a recorded game, a demo or a tutorial plays, and while a popup is open or the game is paused.

## The steps

Each is a pull request of its own, on its own branch.

### V0: the recogniser, measured

A `recogniser` row in the diagnostics popup, beside `microphone`: `test recogniser` fetches the candidate, listens for 30 seconds and writes each phrase it hears with the milliseconds from the phrase's end to the answer, then the download's size and how long it took to be ready. The report carries it. In diagnostics so that the same build is tried on the website and on Reddit with no second way in; players never see it.

- Where: `src/voice/` (the recogniser behind one small interface, `start(phrases, heard)`, `stop()`), loaded with `import()` from `src/ui/voice-probe.ts`; the model under `public/voice/`.
- Tried by the owner: a Mac, an iPhone and an Android phone, on the website and in the Reddit app; each phrase ten times in a quiet room, then with a demo game playing at full volume. The numbers go in `reddit/docs/platform-notes.md`.
- Done when: the bar above is met or missed for candidate 1, and for candidate 2 if 1 missed, and the owner says go or stop.

#### V0 as built (2026-12-04)

The row is in the diagnostics popup: `recogniser`, `test recogniser`. Candidate 1 is in `public/voice/` (sherpa-onnx v2.0.3's keyword spotter with the GigaSpeech 3.3M model, 8-bit; `scripts/voice-build.sh` builds it, `public/voice/README.md` says what each file is). What synthesised voices and the owner on a Mac say so far; no phone has tried it:

| Measure | The bar | Found |
|---|---|---|
| Download | under 10 MB | 18.1 MB unpacked (12.8 MB runtime, 5.3 MB model); 7.5 MB gzipped, so it depends on the host compressing `.wasm` and `.data` |
| Ready | | 0.6 to 1.5 s on a Mac, files local |
| Answer after the phrase | under 500 ms | the owner's 17 answers: 359 to 507 ms, 15 of them under 440 ms, one over the bar |
| Cost | | 2.4% of one core on a Mac, on the page's own thread; slowest stretch 217 ms, the three tries of an utterance it did not hear |
| Phrases heard right | nine in ten | synthesised, four voices: 50 of 52. The owner, Firefox on a Mac: 17 of 18 (one `away` missed), and 10 of 18 before the change below |
| Wrong commands | | none: a 7 s sentence with no command in it is dropped as too long to be one |

What was found on the way:

- **One endless stream is what it cannot do.** Fed the microphone as it comes, the spotter heard 32 phrases of 52 from the synthesised voices and 10 of 18 from the owner (`come by` and `away` never), with none wrong. So the sound is cut into utterances first (`src/voice/segment.ts`: quiet before and after, at most 2.5 s) and each is given to a fresh start of the spotter, up to three times with a different length of silence before it (`LEADS_S` in `src/voice/recogniser.ts`). That hears 50 of 52. The owner's own count went from 10 of 18 to 17 of 18, none wrong. In that run 20 utterances were tried for 18 phrases asked for, and the loudest sound was 1.000, the microphone's ceiling: a phrase said loudly is clipped.
- An answer now comes 0.3 s after the phrase ends (the quiet that ends an utterance) plus the spotter's work, which is tens of milliseconds on a Mac and is done in one go, on the page's own thread: a phone's number is V0's to find, and a thread of its own is V1's.
- `stay` alone is dropped: it is the start of `stay there`.
- The test is guided: `test recogniser` asks for each command in turn, twice, and counts heard right, missed and wrong for each (`guidedLines`). `listen` takes whatever is said for a minute, for the game's own sound.
- Boosts for short words, and starting the stream afresh after a pause, were tried before the cutting and are gone: the cutting does better than both.

### V1 to V3 as built (2026-12-04)

The owner's three guided runs of V0, after the cutting into utterances: Firefox on a Mac from the dev server 17 of 18, the same from the live site 17 of 18 (7.6 MB over the network), and the Reddit app on an iPhone (iOS 18.7, app 0.0.107) 18 of 18 with a game of Pasture playing; none wrong in any. Answers 359 to 507 ms, 365 to 465 ms and 390 to 607 ms after the phrase. Reddit sent the 18.1 MB unpacked. On that, V1 to V3 were built in one pull request:

- **V1.** The spotter runs in a worker, `public/voice/kws-worker.js` (plain JavaScript: the runtime wants `importScripts`); the cutting and the resampling stay on the page's thread, being cheap, and each utterance is handed over. `src/voice/listener.ts` is the microphone into it, tested with the browser faked (`Ears`). The sound is still taken by a `ScriptProcessorNode`, not an audio worklet: the probe's `sound that arrived` line says when that is not enough. The diagnostics row measures the same code, and its last line now says the worker's work and how long the page's own thread was held.
- **V2.** `src/ui/voice.ts`: `voiceCommand` (a phrase is its pad's button or nothing; the arcade pad's `steady` is its Easy button; in a stand-off only the nip, and the nip nowhere else), `Once` (the same command within 700 ms is one), and `App.heard`, which gives it through `App.issue(cmd, undefined, 'voice')`: the shepherd does not say it back. Ignored on the start menu, while paused, under a popup and while a recorded game plays. The shepherd pad's `stand`, `get out`, `get back` and `look back` have no phrase yet (`NO_PHRASE`): their word pieces are to come from the model's tokenizer.
- **V3.** `Prefs.listen` (not `voice`, which is the shepherd's volume), off, the device's own (`DEVICE_ONLY`); a `Voice commands` section in the settings popup with one switch and a line under it for what it is doing or why it is off again. `Host.voice`: yes on the website, no on Reddit. Switched on at an earlier visit, it starts again with the first tap or key, never as the page loads.
- **Reddit has the switch too (owner 2026-12-04, V7 brought forward).** `Host.voice` is yes in Reddit's config, on the Reddit iPhone app's 18 of 18 and 17 of 18. Known when it was decided: Reddit sends the files unpacked (18 MB to a player who switches it on), and Reddit on desktop (a frame), the Android app and mobile web are untried: where it cannot start the switch goes off again and says why.
- **Not as planned.** Reddit's copy keeps `voice/`: the diagnostics row there is still how the Android app, desktop and mobile web are to be tried. It goes when those are in, or stays if V7 is a go.
- The quiet that ends an utterance is 0.25 s, from 0.3: the same 50 of 52 on the synthesised voices, 50 ms sooner an answer. Whether it cuts a slowly said `that'll do` in two is the owner's voice's to say.

### V1: the listener

`src/voice/listener.ts`: microphone to recogniser in a worker, phrases out. It owns the stream: asks for it (echo cancellation and noise suppression on), stops every track when it stops, and says why when it cannot start (refused, no microphone, no answer: the words `micErrorLine` already has). Knows nothing of the game.

- Tested in Node with the recogniser faked: start, stop, a refusal, a stream that ends by itself.
- Done when: a page that only imports it writes heard phrases to the console.

### V2: phrases to commands

`src/ui/voice.ts`, DOM-free at its core: the table above per pad (`phrasesOf(padId, hasRams)`), the heard phrase to its command, and a guard against one phrase given twice (the same phrase within 700 ms is one command). `VoiceUI` gives the command through `App.issue(cmd, undefined, 'voice')`.

- `App.issue` gets a third argument, how it was given. By voice the shepherd does not say it back (`sound.command` is skipped: the player just said it), and the pad's button lights as if pressed.
- Tested: every pad command has a phrase or is listed as having none, and the reason; no two phrases of a pad are the same; a phrase in a stand-off gives nothing but the nip.
- Done when: with the setting forced on, a game of Pasture can be played to its end by voice in `pnpm dev`.

### V3: the setting and the host

- `Prefs.voice` (`src/ui/settings.ts`), off by default, in `DEVICE_ONLY`. A row in the settings popup, `voice commands`, with one line under it: what it downloads and that nothing said leaves the device.
- `Host.voice`, a plain yes or no as `install` is: yes on the website, no in Reddit's config (`reddit/app/src/host/`). Where it is no the row is not there. `src/ui/host.test.ts` holds it.
- Switching on: fetch the chunk and the model with a count on the row, ask for the microphone, start listening. A refusal switches it off again and says how to allow it. Switching off stops every track.
- `reddit/app/tools/copy-game.sh` leaves `public/game/voice/` out of Reddit's copy while Reddit's flag is no, as it leaves `2d/` out.
- Done when: `pnpm check` and `pnpm reddit:check` pass, the website's build with the switch never touched fetches nothing under `voice/`, and Reddit's preview has no such row.

### V4: what the player sees

- A small microphone mark in the icon row while it listens, greyed while it does not (paused, a popup, a recorded game).
- The heard phrase flashed where the pad flashes a command; a phrase that was heard and refused says so as a press does.
- The controls popup lists what to say beside each button's key (`src/ui/controls.ts`, a `say` on each `Control`, read by the table in V2 so there is one copy).
- The theme's rules (`src/ui/game.css`, `THE THEME`): green for listening, grey for not.
- Done when: a player who has never read this can switch it on and learn the phrases from the page alone.

### V5: lifecycle and phones

- Stop listening when the page is hidden, the game is paused or a popup opens; start again after, with no new prompt.
- A permission taken away while it runs, and a microphone unplugged, switch the mark off and say so once.
- An iPhone: the game's sound stays as loud and on the same speaker while it listens, or the plan records what it does instead and what the row warns of.
- The battery: the recogniser runs only while a game of the player's own is being played.
- Done when: the owner has played a whole day's run by voice on an iPhone and an Android phone with the screen locking and unlocking once in the middle.

### V6: the record

- `docs/decisions.md`: the recogniser chosen and why, with V0's numbers.
- `LIBRARIES` in `src/ui/credits.ts`: the recogniser's and the model's licences, so the build writes them to `THIRD-PARTY-NOTICES.txt`.
- `AGENTS.md`: `src/voice/`, `src/ui/voice.ts`, `Host.voice`.
- The settings row's line on privacy is true of what was built: checked against the network panel with the switch on.

### V7: Reddit

Only after the owner has tried the `microphone` row on Reddit desktop, Android and mobile web, and V0 on Reddit.

- Reddit's host says yes, the copy step keeps `voice/`, and the upload is measured against what Reddit accepts.
- A player who once refused the Reddit app the microphone cannot be asked again by the page: the row says to allow it for Reddit in the phone's settings.
- Where a platform has no microphone (desktop's frame, if that is what the row finds), the host's answer is per platform: `Host.voice` becomes a function that asks the page, and the row is hidden there.
- The contest's rules on the microphone and on privacy are read again before the upload (`reddit/docs/contest.md`, Devvit's rules).
- Done when: the day's run is played by voice in the Reddit app on a phone and its score stands on the board.

## Decisions the owner has to make

- **Go or stop after V0**, on its numbers.
- **Is a run played by voice marked on a board?** Voice is slower than a thumb, so it earns no advantage; this plan marks nothing and records nothing about how a command was given.
- **Does the shepherd stay silent for a command given by voice?** This plan says yes (V2). The other way is to have him say it as a confirmation and trust echo cancellation.
- **`nip` by voice in a stand-off:** a stand-off is a timing game; half a second late may make it useless. V0's latency decides whether it is offered.

## What could sink it

- **The game talks.** A phone's speaker beside its own microphone, saying the very phrases listened for. V2 silences the shepherd for voice; V0 must show the rest of the sound does not set it off.
- **Latency.** Fine for a flank, poor for `stay there` at the right moment. Voice may be a calm way to play Pasture and not a way to the top of a board, and the settings row should not promise more.
- **The download.** A model near the bar is as big as the game. It is fetched once and kept by the browser's own cache; the website has no service worker, and adding one is a decision outside this plan.
- **An iPhone's audio session.** Listening can change how playing sounds. Only the phone answers it (V0, V5).
