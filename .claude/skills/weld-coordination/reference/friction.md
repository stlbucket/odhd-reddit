# Reporting friction

Friction is anything about **Weld itself** that cost time: an error, a retry, a workaround, a confusing message, a missing feature you had to work around, a hook that slowed you down, a tool that returned nothing useful.

It is not: bugs in the game, the user's code, or Unreal/Blender problems unrelated to Weld (unless Weld's integration made them worse).

## How

Call `weld_report_friction` with:

- `summary`: one line, specific. "weld_job_submit returned WELD-E2003 'no node' although the PC node was online" beats "jobs broken".
- `fingerprint`: the error code or a stable identifier if you have one (`WELD-E2003`, the tool name, the hook name).
- `context`: what you were doing, what you expected, what happened, the workaround if you found one. No secrets, no prompt text, no personal data.

One report per distinct problem per session. Weld deduplicates and clusters reports, files a GitHub issue, and the improvement agent attempts a fix with a test. A problem is verified fixed when its fingerprint stops recurring.

## When Weld is down

Hooks fail open and show a one-line notice with an error code. Mention it once to the user, suggest they run `weld doctor` in their terminal, and continue. <!-- human --> Report it once the node is back.
