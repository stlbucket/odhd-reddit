# Diagnostic bundle layout

`weld doctor` <!-- shell --> writes a directory (and a `.tar.gz` of it) like:

```
weld-doctor-<node>-<timestamp>/
├── report.json                    # version, protocol, OS/arch, node id, hub url, safe mode,
│                                  #   every check (id, status pass|info|skip|warn|fail, summary,
│                                  #   error {code WELD-Exxxx, message, cause, fix}, auto-fix id),
│                                  #   fixes applied, known-issue matches, tool versions
├── config.redacted.toml           # node config with secrets replaced by "<redacted>"
├── claude-settings.redacted.json  # the Claude Code harness's settings (hooks, plugins), redacted
├── logs/                          # last 15 min of node/hook logs (JSON lines), redacted
├── crash/                         # crash reports from the startup supervisor, if any
└── README.txt
```

## Check families

| Family | Typical failures | First thing to try |
|---|---|---|
| hub | DNS, TLS, 5xx, unreachable | Check `hub_url`, network; is the hub down for everyone (watchdog email)? |
| auth | expired/revoked device token | `weld auth refresh`, else re-join with `weld node <join-url>` <!-- shell --> |
| version | protocol too old | `weld update` (self-update with rollback) <!-- shell --> |
| ports | 7421 in use | Find the other process; a second weld node instance? |
| disk / clock | low disk, clock skew > 30 s | Free LFS cache (`weld setup cache prune`), enable time sync <!-- shell --> |
| tools | git-lfs, the agent harness (claude, grok, codex), Unreal, Blender missing or wrong version | Reinstall per the role's prerequisites (`weld setup repair`) <!-- shell --> |
| plugin | Claude plugin missing/disabled, hooks failing | `weld setup repair` reinstalls the plugin; check `hooks.log` <!-- shell --> |
| grok / codex | Grok Build or Codex CLI missing, signed out, project not trusted, Weld's MCP or hooks not loaded | The check's fix; most are the human's (sign in, trust the project) |
| web | Node.js, pnpm, Chromium, ktx or the glTF validator missing for a three.js game | `weld setup --with web` <!-- human --> |
| ios | Xcode 27.2+ missing or not ready, no Simulator runtime, no App Store Connect key, XcodeBuildMCP not set up | `weld setup --with ios` (macOS; prints the `xcodebuild` commands for the human) <!-- human --> |
| service | node service not running | Restart the service; read `crash/` |

## Log lines

Node logs are JSON lines with `level`, `target`, `message`, `code`, `trace_id`, `work`, `job`. Filter by `"level":"ERROR"` first, then follow one `trace_id`.

## Safe mode

`weld --safe` <!-- shell --> starts the node with hooks, jobs and plugins disabled. If the problem disappears in safe mode, it is in one of those subsystems.
