# Sheep

A three.js web game (lowpoly style) for desktop and mobile browsers, built with
[Weld](https://weldhq.dev). Vite + TypeScript, Rapier physics, WebGL.

```sh
pnpm install         # exact versions from pnpm-lock.yaml (Node 22.12+, pnpm 10+)
pnpm dev             # dev server with the window.__weld agent bridge
pnpm test            # Vitest (Node)
scripts/t1.sh        # the merge gate: types, lint, tests, build, budgets (no browser)
pnpm build           # production build in dist/ (relative URLs: host it anywhere)
```

`?seed=<n>` replays a game; `?smoke=1&frames=N` (dev server or `pnpm build:smoke`) runs a
deterministic performance check and posts stats on `window.__weld.smokeResult`.

## Dependencies and the lockfile
Versions in `package.json` are exact and `pnpm-lock.yaml` is committed: every machine and
every T1 installs the same packages (`pnpm install --frozen-lockfile`). To upgrade, change
the version in `package.json`, run `pnpm install`, run `scripts/t1.sh`, and commit both files
together with a line in `docs/decisions.md`.
