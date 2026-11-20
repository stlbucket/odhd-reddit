---
name: weld-build
description: Build, package and smoke-test the game through Weld jobs and read their results. Use when the user asks to "build", "package", "make a Windows build", "smoke test", "run the game tests", "check my change works in game", "ship", or after a gameplay change you should verify yourself instead of asking a human to play.
when_to_use: Submits typed jobs (build.package, game.smoke, test.t1) to the right node, waits sensibly, and interprets structured results, logs and screenshots.
---
<!-- weld:generated: Weld's `weld-build` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Build and verify with Weld jobs

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-build"`, `name`: the file name without `.md`).

Weld runs builds and tests as **typed jobs** on whichever node fits (this machine first; a Windows PC for Windows packages if the team has one, any node for tests). One computer is a normal setup: with no Windows machine, Win64 stages wait; never tell the person they need another machine to finish the game. You submit, wait, then read structured results. You verify your own gameplay changes with `game.smoke` instead of asking the human to play.

## While iterating: T0 first

In an Unreal game (web and iOS games have their own fast loop, under "Per engine" below), before you submit a job, run `weld game check` (add `--json` for structured results) in the game checkout <!-- shell -->. It takes seconds and needs no node, so it also runs in a sandboxed shell. It checks only what you changed: it compiles just the changed C++ files (no link, safe with the editor open), parses changed Python and TOML/JSON, and runs the tests that `.weld/project.toml` `[[check.tests]]` maps to the changed paths, in the open editor. Fix what it reports, then run the gate below. T0 passing is not done: `test.t1` / `game.smoke` stay the merge gate.

On an Unreal 5.9 project you can also play-test the change yourself in the open editor before the gate: start Play In Editor, press keys and input actions, run cheats and console commands, read the state and the log, time frames, check navigation and look at the game viewport, all through the editor's MCP toolsets. The project's `weld-playtest` skill (also served by the editor as `/Skills/Project/weld-playtest`) has the exact calls; the editor sends every agent Weld's rules for this project when it connects. Unreal 5.8 has none of these toolsets (and sends no rules): there, check your change with `weld game check`, the automation tests and `weld game smoke --screenshots` <!-- shell -->.

## Before you merge: T1 (`weld_game_t1`)

Commit (`weld_commit`), then call `weld_game_t1` (`git_ref`, and `cwd` from a worktree). It runs this project's T1 on this machine, exactly as the merge gate does: the T1 command this node has for the checkout (the human sets it with `weld project link --t1-command` <!-- human -->, else the project's `scripts/t1.sh`) in a throwaway worktree of the commit. It never touches your working tree, index or open editor (builds use `-NoHotReload`), needs no env vars or settings changes, and works only in a checkout linked to this node (`WELD-E4182` names the fix). It returns a job id at once: poll `weld_job_status` every 30-60 s; the result has tests passed/failed, the failing test names, the duration and the log (`weld_job_logs`). It tests the commit, not uncommitted changes. Don't build an ad hoc env-var harness or call `scripts/t1.sh` by hand instead. `WELD-E4184` means T1 failed: read the failing tests and the log, fix them, commit and run it again. In a shell that can reach the node, `weld game t1` (add `--json`) does the same and waits for the result <!-- shell -->.

## When the person wants to play: `weld_game_play`

Only when the person asks to play or see the game running (not to verify your own change: that is `game.smoke`), call `weld_game_play` (`cwd` from a worktree). It starts the current build on this machine, no other node needed, and says what it started and why: an Unreal game's package for this machine when it is newer than the source, else the editor build standalone (`-game`), building the editor target first when it is stale; a three.js game's `dist/` in the browser; an iOS game in an iPhone Simulator. A build first can take minutes: the call then answers that it is still going, and `check: true` later reports how it went. Its errors name what to do: `WELD-E5313` (the editor is open and nothing is built), `WELD-E5314` (the engine isn't installed), `WELD-E5315` (it crashed on start: read the log it names). The person runs the same with `weld game play` <!-- shell -->.

## Job kinds

| Kind | Use for | Typical time |
|---|---|---|
| `test.t1` | All unit/automation tests that gate merges | 2 to 8 min |
| `game.smoke` | Launch the game headless, run functional tests, capture screenshots (web: browser passes; iOS: Simulator and iPhone passes) | 3 to 10 min |
| `build.package` | BuildCookRun package for a platform (`Win64`, `Mac`, `Linux`; web: a zip of `dist/`; iOS: the app or an `.xcarchive`) | 10 to 40 min |
| `game.snapshot` | Queued by the hub after every merge to main, never by you: packages that commit in a job worktree, smokes it with screenshots and uploads them and the build to the game page | 15 to 50 min |

Every merge to main gets screenshots and a build on `/game` on its own (`game.snapshot`, #51); don't submit a smoke just to show the human what main looks like. `weld_game_show` reports the latest merge's capture state, with the reason and fix when it failed; the page's Capture again button captures main again.

## Submit

`weld_job_submit` with `kind` and `params`. Params (every field is optional unless noted; Unreal's first, then what web and iOS games take instead):

- `game.smoke`: `{ "screenshots": true, "map": "/Game/Maps/TestMap", "filter": "MyGame.Functional.Inventory" }`
  - `project`: usually leave it out. The node then uses the `.uproject` at the root of its checkout bound to the job's project (`weld_project_link`). You may also pass the hub project's id or name (same meaning), or a `.uproject` path relative to that checkout (e.g. `"MyGame.uproject"`) when the checkout has several. If the node has no checkout bound to the project, the job fails and names the fix (`weld_project_link`).
  - `filter`: an `Automation RunTests` filter (default `<Project>.`).
  - `screenshots`: render offscreen and capture screenshots (slower; needs a GPU session). Default: headless `-nullrhi`.
  - `map`: a map to load first, as an Unreal path (`/Game/Tests/FTEST_Smoke`).
  - `mode`: `{"kind": "editor"}` (default, `UnrealEditor-Cmd` on the project) or `{"kind": "packaged", "executable": "<path to the packaged game>"}` (inside the checkout's build output, e.g. `Saved/StagedBuilds`).
  - `extra_commands`: console commands run before the tests (a list of strings).
  - `look`: Unreal 5.9 only: an AgentLook plan inside the project (e.g. `.weld/look.json`, or the `look.json` a `weld game judge` run writes <!-- shell -->). After the tests a second headless game run shoots each of its fixed views (the game's own camera, no editor); the PNGs join `screenshots`, and a failed look run fails the smoke (`WELD-E5201`; `WELD-E5200` on 5.8 or without the AgentLook plugin). With `screenshots` and no `look`, a committed `.weld/look.json` is used.
  - `clip`: Unreal 5.9 only: `true` records a short gameplay clip (MP4) after the tests, through the game's SceneCaptureToolset, uploaded with the screenshots; `false` skips it. Default: `[smoke] clips` in `.weld/project.toml` (off unless the team turned it on; `clip_seconds`, `clip_max_mb`). A missing clip never fails the smoke: `clip_error` says why (`WELD-E5211`).
  - `trace`: `true` writes an Unreal Insights trace of the test run; the result's `trace` is its path on the node that ran it. Open it with the `unreal-insights` MCP server (5.9 projects; see the project's `weld-playtest` skill) to ask about hitches, CPU and GPU time.
  - `timeout_secs`: give up after this many seconds (default: the job's timeout).
  - `output_dir`: where results and screenshots go (default: the job's scratch dir; the node uploads them).
  - `engine`: a specific Unreal install (owner's own jobs only; default: the project's engine).
  - Web (three.js) games instead take `frames`, `warmup` and `seed` (the `?smoke=1` run; defaults from `.weld/project.toml` `[smoke]`), `profiles` (`["desktop", "mobile"]`, each checked against its `.weld/budgets.json` runtime budget, mobile emulated) and `headless` (default: a visible browser window when the node has a display, for real GPU numbers). The result's `passes` has frame/CPU time percentiles, draw calls, triangles, memory, GPU, console errors, the `state_hash` (two runs of one seed must match) and budget checks per profile; Unreal-only params are refused.
  - `ios`: native iOS games only, an object (`device_type`, `runtime`, `device`, `require_device`, `seed`, `frames`, `warmup`, `scheme`, `team`, `xcode`); see "Per engine: native iOS games".
- `build.package`: `{ "platform": "Win64", "config": "Development" }` (`platform` is `Win64`, `Mac` or `Linux`, built on that OS, or `Web` for an Unreal 5.9 Wasm/WebGPU build, which goes to a node with the `wasm-package` ability (a Windows launcher install with emsdk; the Mac launcher install can't build it) and uploads `<Game>-Web-<sha>.zip` that the Builds tab opens with Run; use `Shipping` only for release builds; `project` as above). To package a branch instead of the node's checkout as it is (e.g. prove a Windows-only fix before merging), push it and add `ref` (a branch; a tag or commit works too; `remote` if it is not on the checkout's hub remote or `origin`): the node builds it in a throwaway worktree, leaves its checkout alone, puts the build in `.weld/out/package-ref/<ref>` and reports `git_ref` and `commit`. A param a job kind doesn't take is refused (`WELD-E4262`), never ignored.
- `test.t1`: `{ "ref": "<your pushed branch>" }` (default: the checkout's working tree)
- All three (`build.package`, `game.smoke`, `test.t1`) take the same source params: `repo` (or `hub_repo`, `<project>/<repo>`), `ref` (or `git_ref`; `origin/main` means `main`) and `commit` (pins the ref's commit), so a `game.smoke` with `ref` smokes that branch in a throwaway worktree too. `weld jobs kinds <kind>` <!-- shell --> lists every param a kind takes. A `ref` the hub doesn't have is refused at submit from a shell (`WELD-E4390`): push it first.

Pass your Work item id as `work` (weld_job_submit defaults to the session's Work) so results show up on it: a `game.smoke` job's screenshots are uploaded and appear on the Work page. Weld routes the job to a node whose roles and OS fit; jobs you submit run on your own nodes, or wait for approval on someone else's. Builds and tests are local first (`prefer_local`): they run on this machine when it can, and move to another node only for a reason Weld records on the job (`platform` for a Win64 package from a Mac, `capability`, `busy`, `away`, `offline`). `weld_job_status` says where it was placed and why; tell the user when a job was offloaded and the reason. A job waiting with `WELD-E4021` or `WELD-E4022` is held by a machine's busy/away toggle or placement, not broken: say so instead of resubmitting. Machines get work only for abilities they have proven (`weld node qualify` <!-- human -->): a job waiting with `WELD-E4023` needs an ability that failed qualification (or was demoted after GPU resets or crashes) on every node that has it; tell the user which node and the fix it names (`weld node status` on that machine shows the failing check <!-- human -->). A retry after a failed attempt goes to another node when one fits (reason `retry`).

## Per engine: web (three.js) games

A checkout made from the `threejs-vite` template (`[game] engine = "web"` in `.weld/project.toml`) runs the same job kinds with a different engine underneath. Nothing about submitting, waiting or reading results changes; what each kind does does.

- **T0 / T1:** the template's `scripts/t1.sh` (types, lint, unit tests, `pnpm build`, the asset manifest check and the bundle budgets; Node only, no browser) is the T1 `weld_game_t1` runs. While iterating, `pnpm test` and `pnpm build` in the checkout are the fast loop.
- **`build.package`:** `pnpm install --frozen-lockfile`, `pnpm build`, the bundle budgets, then `dist/` zipped as `<Name>-Web.zip` with a `manifest.json` of every file (size, sha256). One platform, `Web`; params are `project`, `output_dir`, `clean`, `timeout_secs`. Unreal params (`maps`, `distribution`, `engine`, another `platform`) are refused with what to use instead. Typically 1 to 3 minutes.
- **`game.smoke`:** `pnpm build:smoke` (the build that keeps the `window.__weld` bridge), a loopback static server, and a real Chromium driven over the DevTools protocol, once per profile: `desktop` (1280x720) and `mobile` (390x844 at DPR 3, touch, 4x CPU throttling, a phone user agent). Each pass runs the template's `?smoke=1` run (`frames`, `warmup`, `seed`; defaults from `[smoke]`) and checks the stats against that profile's runtime budget in `.weld/budgets.json`. A pass fails on a page that never loads, a black first frame, a run that never finishes, console errors or a budget breach; the whole job fails when two runs of one seed end in different `state_hash`es (non-determinism crept in). Typically 1 to 4 minutes.
- **Visible window:** smoke opens a **visible** browser window on the machine that runs it when it has a display, so the numbers come from that machine's real GPU; `headless: true` only when the human asks (software renderers such as SwiftShader or llvmpipe give numbers that mean nothing). Tell the human a window will open briefly if the job runs on their machine. Shared CI machines never run browsers.
- **Budgets:** `.weld/budgets.json` has `bundle` (checked by T1 and every package) and `runtime.desktop` / `runtime.mobile` (checked by smoke). The mobile budget is the one that usually breaks: draw calls, triangles and frame p95. Fix the game (instancing, merged geometry, smaller textures, fewer lights) before you consider raising a budget, and raise one only with the human's yes, in its own commit, with the reason in `docs/decisions.md`.
- **Reading a smoke result:** `passes` has one entry per profile: frame and CPU time percentiles, draw calls, triangles, memory, the GPU renderer string, console errors, the screenshot and each budget check (`name`, `actual`, `limit`, `ok`). Report the failing check by name and number ("mobile frame p95 41 ms > 33.4 ms"), not just "budget failed".
- **`game.snapshot`:** after every merge the hub packages main, uploads the zip and captures screenshots at the seeded states `[snapshot] states` names (through `window.__weld.goTo`), as with Unreal.
- **Your own quick look:** to check one change in a browser before a smoke job, run the dev server and drive it with your harness's browser MCP server (see the project's `weld-game-debug` skill: `window.__weld.ready`, `state()`, `goTo({seed, tick})`, `rendererInfo()`). Weld adds a project-scoped Chrome DevTools MCP server (`chrome-devtools`) to web checkouts for this; if your session has no browser tool, tell the human rather than installing one.

## Per engine: native iOS games

An iOS checkout (an `.xcodeproj`, Xcode 27.2+) gets the same jobs; iOS jobs run only on the job owner's own Mac (`WELD-E5184` for a teammate's). Each job picks its Xcode with `DEVELOPER_DIR` (the game's `.xcode-version` or `[ios] xcode` can pin one), never `xcode-select -s`.

- **`build.package`:** `xcodebuild` for the iPhone Simulator by default: `<Name>-iOS-Simulator.zip` plus the `.app` and a `manifest` with `bundle_id`, `version`, `build_number`. `{"ios": {"archive": true}}` archives a signed Release `.xcarchive` (automatic signing; `team` sets the signing team) for TestFlight; `{"ios": {"device": "auto"}}` builds signed for a phone. Build errors come from the result bundle as `file:line: message` (`WELD-E5186`).
- **`game.smoke`:** builds for the Simulator, creates a fresh simulator (default iPhone 17 on the newest iOS runtime; `ios.device_type`, `ios.runtime`), launches the game with `-weldSmoke 1` and your `seed`/`frames`/`warmup`, and reads its result and screenshot. The Simulator pass (profile `iphone-17`) checks correctness only (`ok`, `state_hash`, frames and ticks), never frame times. Add `{"ios": {"device": "auto"}}` for a pass on a paired iPhone (profile `device-<model>`) with the `.weld/budgets.json` `runtime.device` frame budgets; with `auto` and no phone that pass is `skipped`, with a named device it fails (`WELD-E5188`). A game that never reports a result is `WELD-E5187` with its last console lines.
- **`test.t1`:** the template's `scripts/t1.sh`; the result adds the Xcode test counts and failures (`passed`, `failed`, `tests`, `summary`) from its result bundle.
- **`game.snapshot`:** after every merge, a Simulator build and screenshots at seeded ticks (`[snapshot] ticks`).
- **On the owner's Mac, without a job:** `weld game build`, `weld game smoke [--device auto]`, `weld game package` and `weld game snapshot` run the same engine in the checkout (add `--json`) <!-- shell -->. `weld game check` is Unreal-only (`WELD-E5189`): while iterating on an iOS game run `swift test --package-path Packages/Game` instead.

## Show screenshots to the human

The human reviews images on the web Work page, not on your disk. Smoke jobs submitted with `work` attach their screenshots (and clips) automatically. For any other image (an in-game shot a checklist asks for) or a smoke clip from a local run call `weld_work_attach` with the PNG/JPEG/MP4 `paths`. Then tell the human the Work page has them.

## Wait

Check `weld_job_status` no more often than every 60 s (package builds: every 3 to 5 min). Use the wait for other work. Don't resubmit a job that is queued or running.

A job that stops printing and goes idle (a hung cook) ends by itself with `WELD-E4410`, quoting its last log line; packages time out after 90 min unless they set `timeout_secs`. To stop a job of yours that is stuck or no longer needed, call `weld_job_cancel` (or run the plain command `weld jobs cancel <id>`, no pipes <!-- shell -->). A job showing `waiting for UAT` is queued behind another AutomationTool run on the same engine install: it starts when that one ends. A pipeline job flagged `superseded` belongs to an older commit of main.

## Read results

Results are structured; see [reference/results.md](reference/results.md) for the fields. In short:

- `ok: true` and all tests passed → report briefly with the key numbers (tests run, duration, artifact link).
- Test failures → read each failure's message and log excerpt, fix the cause, rerun only what failed first.
- Build errors → find the first real error in the log (`weld_job_logs`, page by page); later errors usually cascade from it.
- Screenshots → look at them (open the image paths) and check what the change should show. Mention anything visually wrong.

## Before merging

Run T1 (`weld_game_t1`) on your committed branch and get it passing first (see above); the merge queue runs the same T1 again and blocks the merge until it passes. To run it on another of your nodes instead, submit `test.t1`. When the human asks to merge, queue it with `weld_merge`; the outcome arrives in the inbox. For gameplay changes also run `game.smoke` covering the feature. For jam day: submit `build.package`, then `game.smoke` with `mode` `packaged` on that build, then share the artifact link from the job result.

## Failures that aren't your code

Node offline, missing SDK, disk full, licensing prompts: these are infrastructure. Tell the user which node and what failed, suggest the owner runs `weld doctor` on that node <!-- human -->, and report friction if Weld's message was unclear.
