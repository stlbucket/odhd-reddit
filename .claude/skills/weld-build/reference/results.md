# Job results

Every job ends in `succeeded`, `failed` or `cancelled` with an optional `result` object and `error` string. Logs are available with `weld_job_logs`. The examples below are an Unreal game's; web and iOS games' results (smoke `passes` per profile, `state_hash`, budget checks, the iOS manifest and Xcode test counts) are described under "Per engine" in the skill.

## `game.smoke`

A smoke job succeeds when it could run at all; `ok` says whether the tests passed.

```json
{
  "ok": false,
  "summary": "1 of 3 tests failed: MyGame.Functional.Inventory.DropOutside",
  "filter": "MyGame.",
  "passed": 2,
  "failed": 1,
  "not_run": 0,
  "tests": [
    {"path": "MyGame.Functional.Inventory.Drag", "name": "Drag", "state": "Success", "passed": true, "duration_secs": 4.1},
    {"path": "MyGame.Functional.Inventory.DropOutside", "name": "DropOutside", "state": "Fail", "passed": false,
     "duration_secs": 2.3, "errors": ["Expected item count 3, got 4"]}
  ],
  "screenshots": ["/path/on/the/node/Saved/Automation/inventory_open.png"],
  "artifacts": [{"name": "inventory_open.png", "sha256": "…", "size": 183204}],
  "state": {"player": {"hp": 100}},
  "weld_lines": ["WELD_STATE_JSON {\"player\":{\"hp\":100}}"],
  "fatal": [],
  "log_errors": [],
  "exit_code": 0,
  "duration_secs": 212.4,
  "report_dir": "/path/on/the/node/Saved/Automation/Reports",
  "log_path": "/path/on/the/node/Saved/Logs/smoke.log"
}
```

- `fatal` holds crash and assert lines: treat a crash as the first thing to fix.
- `screenshots` are paths on the node that ran the job; `artifacts` are the same images uploaded to the hub. For a job submitted with `work` they show on the Work page, where the human looks at them.

## `build.package`

```json
{
  "ok": true,
  "platform": "Win64",
  "config": "Development",
  "archive_dir": "C:/Games/MyGame/.weld/out/package/Win64",
  "executable": "C:/Games/MyGame/.weld/out/package/Win64/Windows/MyGame.exe",
  "size_bytes": 734003200,
  "duration_secs": 1420.0,
  "log_path": "C:/Games/MyGame/.weld/out/package/Win64/package.log",
  "stages": [{"stage": "build", "secs": 610.2}, {"stage": "cook", "secs": 702.9}]
}
```

A failed package fails the job; its `error` names the first real compile or cook error.

## `test.t1`

The node's configured T1 command decides the shape; Weld adds `exit_code` and `duration_ms`.

```json
{"exit_code": 1, "duration_ms": 248000, "passed": 412, "failed": 2}
```

## `game.snapshot`

The hub's capture of a merge commit (#51). `smoke_ok: false` is still a capture (the page shows how the game looks either way); `build_error` means the screenshots landed but the build zip did not (`WELD-E4043`). `artifacts` lists the uploaded screenshots.

```json
{"commit": "a41c9e2f1b", "platform": "Win64", "packaged": true, "smoke_ok": true,
 "smoke_summary": "3 tests passed", "shots": 2,
 "build": {"name": "Emberfall-Win64-a41c9e2f1b.zip", "sha256": "9f2c0e7d4a1b3c5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6", "size": 412000000}}
```

## Reading logs efficiently

- Start with the first error, not the last.
- Unreal compile errors: look for `error C` / `error:` lines; `LogInit: Error` for startup; `LogCook: Error` for cooking.
- Ignore warnings unless the task is about them.
