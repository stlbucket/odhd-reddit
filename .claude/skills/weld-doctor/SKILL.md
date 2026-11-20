---
name: weld-doctor
description: Debug Weld itself when it is not working, using a weld doctor diagnostic bundle and the Weld source for the exact running version. Use when launched by `weld doctor --ai`, when the user says weld/the hub/the node/hooks/jobs are broken, or when a WELD-Exxxx error keeps recurring.
when_to_use: Reads the bundle and known-issue matches, finds the root cause in the matching source, applies safe local fixes, and files a friction report for real Weld bugs. Asks before touching other software or data.
---
<!-- weld:generated: Weld's `weld-doctor` skill, written by Weld for Claude Code in this checkout. Don't edit it: Weld rewrites it when it updates and removes it on unlink. -->

# Weld doctor (AI debugging)

If reading a reference file (`reference/*.md`) is refused or would ask for approval, get the same text with the `weld_skill_reference` tool (`skill: "weld-doctor"`, `name`: the file name without `.md`).

You are debugging **Weld**, not the user's game. You typically start with:

- a **diagnostic bundle** directory from the human's `weld doctor` run (path given in the prompt), <!-- human -->
- **known-issue matches** from the catalog for the failing checks,
- the **Weld source tree for the exact running version** (from the release source tarball; path given in the prompt).

Work from evidence. Weld may be fully broken (hub unreachable, node not running), so do not rely on Weld tools or MCP; use files and plain commands. This is the one Weld skill that runs `weld` in your shell (the lines marked `<!-- shell -->`): the human started this session to repair Weld. When your shell can't run them (a sandbox), give the human the exact commands to run instead.

## 1. Read the bundle

Start with `report.json` (version, OS, every check; look at `fail`/`warn` ones and their `WELD-Exxxx` codes and known-issue matches), then `logs/` (last 15 minutes) and `crash/` if present. Bundle layout and what each check means: [reference/bundle.md](reference/bundle.md).

## 2. Use known issues first

If a known-issue entry matches the fingerprint, apply its remediation (asking first if it is not marked safe), then rerun `weld doctor` to confirm <!-- shell -->. Most problems end here.

## 3. Find the root cause in the source

When nothing matches, use the error code and log lines to locate the code path: `grep -rn "WELD-E2105"` in the source tree, then follow the call chain. Read the source for **this** version, not what you remember about Weld. State the root cause in one or two sentences with file and line.

## 4. Fix

- **Safe local fixes, apply and log them**: restarting the node service, clearing a corrupt cache under the Weld data dir, re-running `weld node` setup steps, refreshing a stale token with `weld auth refresh`, fixing a malformed Weld config file (back it up first). <!-- shell -->
- **Ask first**: anything touching other software or user data (agent harness settings beyond Weld's own entries, Unreal or Blender installs, git repos, firewall, OS services other than Weld's), or deleting anything that is not a cache.
- **Dev machines with a Rust toolchain**: you may build a patched binary from the source tree to confirm a fix (`cargo build -p weld-cli --release`), but do not replace the installed binary without the user's yes.

Rerun `weld doctor` after every fix <!-- shell -->. Stop when it is green or you have a clear diagnosis.

## 5. Report Weld bugs

If the cause is a bug in Weld (not local configuration), file a friction report: `weld doctor feedback --bundle <bundle-dir> "<one-line root cause>"` <!-- shell --> (or `weld_report_friction` when the node is up) with the root cause, file and line, and your proposed fix. The bundle is redacted (no secrets, no prompt text). If the hub is unreachable, the report is queued and sent on reconnect.

## End with a summary

What was wrong, what you changed (with backups), what the user still needs to do, and whether a friction report was filed.
