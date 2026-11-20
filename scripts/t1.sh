#!/usr/bin/env bash
# T1 gate for Sheep (three.js + Vite). Runs in Node only: no browser, no GPU, so it runs on
# any node and in CI. Steps, each must pass:
#   1. deps        pnpm install --frozen-lockfile (skipped with --no-install)
#   2. manifest    src/assets/manifest.ts matches public/assets/ (scripts/gen-manifest.mjs --check)
#   3. typecheck   tsc --noEmit
#   4. lint        eslint .
#   5. test        vitest run (Node: game logic, physics, the bridge's JSON, the scripts)
#   6. build       vite build (production: the window.__weld bridge must be compiled out)
#   7. budgets     dist/ against .weld/budgets.json `bundle` (scripts/budgets.mjs)
# Runtime budgets (frame time, draw calls) need a real browser: `weld game smoke` / ?smoke=1.
#
# Usage: scripts/t1.sh [--no-install]
# Env: T1_OUT (log dir, default .weld/out/t1). Writes $T1_OUT/t1.json: {ok, steps[{name, ok, secs}]}.
set -uo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
T1_OUT="${T1_OUT:-$PROJECT_DIR/.weld/out/t1}"
INSTALL=1
for arg in "$@"; do
  case "$arg" in
    --no-install) INSTALL=0 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "t1: unknown argument: $arg" >&2; exit 2 ;;
  esac
done

cd "$PROJECT_DIR" || exit 2
mkdir -p "$T1_OUT"
command -v pnpm >/dev/null 2>&1 || { echo "[t1] FAIL: pnpm not found (install Node 22.12+ and pnpm 10+)" >&2; exit 1; }

STEPS_JSON=""
FAILED=""
step() {
  local name="$1"; shift
  local log="$T1_OUT/$name.log" start end ok
  printf '[t1] %-9s ' "$name"
  start=$(date +%s)
  if "$@" >"$log" 2>&1; then ok=true; echo "ok"; else ok=false; echo "FAIL (log: $log)"; tail -n 40 "$log" | sed 's/^/[t1]   /'; fi
  end=$(date +%s)
  STEPS_JSON="${STEPS_JSON:+$STEPS_JSON,}{\"name\":\"$name\",\"ok\":$ok,\"secs\":$((end - start))}"
  [ "$ok" = true ] || FAILED="${FAILED:+$FAILED }$name"
  [ "$ok" = true ]
}

finish() {
  local ok=true
  [ -z "$FAILED" ] || ok=false
  printf '{"ok":%s,"steps":[%s]}\n' "$ok" "$STEPS_JSON" >"$T1_OUT/t1.json"
  if [ "$ok" = true ]; then echo "[t1] PASS"; exit 0; fi
  echo "[t1] FAIL: $FAILED" >&2
  exit 1
}

bridge_stripped() {
  # The dev-only bridge must not ship: no `__weld` in the production bundle.
  if grep -rl "__weld" dist --include='*.js' >/dev/null 2>&1; then
    echo "window.__weld found in dist/ (production build): keep bridge imports behind __WELD_BRIDGE__"
    grep -rl "__weld" dist --include='*.js'
    return 1
  fi
  echo "bridge stripped from dist/"
}

if [ "$INSTALL" = 1 ]; then step deps pnpm install --frozen-lockfile || finish; fi
# Later steps run even when one fails, so one T1 shows every problem; build gates budgets.
step manifest node scripts/gen-manifest.mjs --check
step typecheck pnpm exec tsc --noEmit
step lint pnpm exec eslint .
step test pnpm exec vitest run
if step build pnpm exec vite build; then
  step bridge bridge_stripped
  step budgets node scripts/budgets.mjs
fi
finish
