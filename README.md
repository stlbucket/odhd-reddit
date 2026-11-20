# Sheep

A three.js web game (lowpoly style) for desktop and mobile browsers. Vite + TypeScript, Rapier physics, WebGL.

```sh
pnpm install         # exact versions from pnpm-lock.yaml (Node 22.12+, pnpm 10+)
pnpm dev             # dev server
pnpm test            # Vitest (Node)
pnpm check           # the gate: manifest, types, lint, tests, build (no browser)
pnpm build           # production build in dist/ (relative URLs: host it anywhere)
```

`?seed=<n>` replays a game; `?dev-mode=1` shows the settings and capture buttons.

## Dependencies and the lockfile
Versions in `package.json` are exact and `pnpm-lock.yaml` is committed: every machine
installs the same packages (`pnpm install --frozen-lockfile`). To upgrade, change
the version in `package.json`, run `pnpm install`, run `pnpm check`, and commit both files
together with a line in `docs/decisions.md`.
