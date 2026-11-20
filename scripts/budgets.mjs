#!/usr/bin/env node
// Check the build and smoke results against .weld/budgets.json.
//
//   node scripts/budgets.mjs [--dist dist] [--json]                    # bundle budgets (T1)
//   node scripts/budgets.mjs --smoke result.json --profile mobile      # runtime budgets
//
// Bundle budgets measure dist/ (gzip sizes for JS/CSS, raw sizes for assets). Runtime budgets
// read a smoke result (window.__weld.smokeResult / the WELD_SMOKE_JSON line, saved to a file)
// for the `desktop` or `mobile` profile. Exit 0 = within budget, 1 = over, 2 = usage error.
// `--json` prints {ok, checks[]} for tools.
import { readdirSync, readFileSync, realpathSync, statSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, relative, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const KB = 1024;
/**
 * Engine library chunks (vite.config.ts `codeSplitting.groups`), plus the Draco / Basis decoder
 * scripts three's DRACOLoader and KTX2Loader point at with `new URL(..., import.meta.url)`: Vite
 * emits them next to the bundle whenever src/assets/loaders.ts ships, but the game loads its own
 * copies from public/decoders/ (they are three's code, never the game's).
 */
const VENDOR_CHUNK = /^bundle\/(three|rapier|draco_decoder|draco_wasm_wrapper|basis_transcoder)-/;
/** The splat renderer's chunk (Spark): loaded only when a splat loads (src/assets/splats.ts). */
const SPARK_CHUNK = /^bundle\/spark-/;
/** Gaussian splat files (checked against `splatFileKB`, not `assetFileKB`). */
const SPLAT_EXT = new Set(['.spz', '.splat', '.ply']);
const MB = 1024 * 1024;

/** Every file under `dir`: {path (posix, relative), bytes, gzip (JS/CSS only)}. */
export function measureDist(dir) {
  const files = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else {
        const rel = relative(dir, p).split(sep).join('/');
        const ext = extname(name).toLowerCase();
        const bytes = statSync(p).size;
        const gzip = ext === '.js' || ext === '.css' ? gzipSync(readFileSync(p), { level: 9 }).length : null;
        files.push({ path: rel, ext, bytes, gzip });
      }
    }
  };
  walk(dir);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

const check = (name, actual, limit, unit, detail) => ({
  name,
  actual: Math.round(actual * 100) / 100,
  limit,
  unit,
  ok: limit === undefined || actual <= limit,
  ...(detail ? { detail } : {}),
});

/** Bundle checks for measured files against `budgets.bundle`. */
export function bundleChecks(files, b) {
  // The game's own bundle (dist/bundle/); the decoders under dist/decoders/ load only on demand.
  const allJs = files.filter((f) => f.ext === '.js' && f.path.startsWith('bundle/'));
  // Spark loads on demand (a game's first splat) and has its own budget.
  const spark = allJs.filter((f) => SPARK_CHUNK.test(f.path));
  const js = allJs.filter((f) => !SPARK_CHUNK.test(f.path));
  const gameJs = js.filter((f) => !VENDOR_CHUNK.test(f.path));
  const css = files.filter((f) => f.ext === '.css');
  const assets = files.filter((f) => f.path.startsWith('assets/') && !f.path.split('/').pop().startsWith('.'));
  const biggest = (xs, key) => xs.reduce((m, f) => (f[key] > (m?.[key] ?? -1) ? f : m), null);
  const bigChunk = biggest(js, 'gzip');
  const bigAsset = biggest(assets.filter((f) => !SPLAT_EXT.has(f.ext)), 'bytes');
  const bigSplat = biggest(assets.filter((f) => SPLAT_EXT.has(f.ext)), 'bytes');
  const bigPng = biggest(assets.filter((f) => f.ext === '.png'), 'bytes');
  const sum = (xs, key) => xs.reduce((s, f) => s + f[key], 0);
  return [
    check('js gzip total', sum(js, 'gzip') / KB, b.jsGzipKB, 'KB'),
    check('game js gzip (without three/rapier)', sum(gameJs, 'gzip') / KB, b.gameJsGzipKB, 'KB'),
    check('largest js chunk (gzip)', (bigChunk?.gzip ?? 0) / KB, b.largestChunkGzipKB, 'KB', bigChunk?.path),
    check('css gzip total', sum(css, 'gzip') / KB, b.cssGzipKB, 'KB'),
    check('largest asset file', (bigAsset?.bytes ?? 0) / KB, b.assetFileKB, 'KB', bigAsset?.path),
    check('largest png (use ktx2 for big textures)', (bigPng?.bytes ?? 0) / KB, b.pngFileKB, 'KB', bigPng?.path),
    check('largest splat file (use .spz)', (bigSplat?.bytes ?? 0) / KB, b.splatFileKB, 'KB', bigSplat?.path),
    check('splat renderer js gzip (spark, on demand)', sum(spark, 'gzip') / KB, b.sparkGzipKB, 'KB'),
    check('assets total', sum(assets, 'bytes') / MB, b.assetsTotalMB, 'MB'),
    check('dist total', sum(files, 'bytes') / MB, b.distTotalMB, 'MB'),
    check('file count', files.length, b.files, 'files'),
  ];
}

/** Runtime checks for a smoke result against one `budgets.runtime.<profile>`. */
export function runtimeChecks(result, r) {
  const checks = [
    check('smoke ok (no console errors)', result.ok ? 0 : 1, 0, 'errors', result.ok ? undefined : (result.errors ?? []).slice(0, 5).join(' | ')),
    check('frame time p95', result.frameMs?.p95 ?? Infinity, r.frameP95Ms, 'ms'),
    check('cpu time p95', result.cpuMs?.p95 ?? Infinity, r.cpuP95Ms, 'ms'),
    check('draw calls (max)', result.drawCalls?.max ?? Infinity, r.drawCalls, 'calls'),
    check('triangles (max)', result.triangles?.max ?? Infinity, r.triangles, 'tris'),
    check('textures', result.memory?.textures ?? Infinity, r.textures, 'textures'),
    check('geometries', result.memory?.geometries ?? Infinity, r.geometries, 'geometries'),
  ];
  // Only Chromium reports the JS heap; first-frame time is absent when the bridge never saw one.
  if (result.memory?.jsHeapUsedMB != null) checks.push(check('js heap', result.memory.jsHeapUsedMB, r.jsHeapMB, 'MB'));
  if (result.firstFrameMs != null) checks.push(check('first frame', result.firstFrameMs, r.firstFrameMs, 'ms'));
  return checks;
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function main(argv) {
  const json = argv.includes('--json');
  const budgetsPath = arg(argv, '--budgets') ?? join(root, '.weld', 'budgets.json');
  const usage = (msg) => {
    console.error(`budgets: ${msg}`);
    process.exit(2);
  };
  if (!existsSync(budgetsPath)) usage(`${budgetsPath} not found`);
  const budgets = JSON.parse(readFileSync(budgetsPath, 'utf8'));
  let checks;
  const smoke = arg(argv, '--smoke');
  if (smoke) {
    const profile = arg(argv, '--profile') ?? 'mobile';
    const r = budgets.runtime?.[profile];
    if (!r) usage(`no runtime budget for profile "${profile}" (have: ${Object.keys(budgets.runtime ?? {}).join(', ')})`);
    if (!existsSync(smoke)) usage(`${smoke} not found`);
    let result = JSON.parse(readFileSync(smoke, 'utf8'));
    if (result.smokeResult) result = result.smokeResult;
    checks = runtimeChecks(result, r);
  } else {
    const dist = arg(argv, '--dist') ?? join(root, 'dist');
    if (!existsSync(dist)) usage(`${dist} not found: run \`pnpm build\` first`);
    checks = bundleChecks(measureDist(dist), budgets.bundle ?? {});
  }
  const ok = checks.every((c) => c.ok);
  if (json) {
    console.log(JSON.stringify({ ok, checks }, null, 2));
  } else {
    for (const c of checks) {
      const lim = c.limit === undefined ? 'no budget' : `${c.limit} ${c.unit}`;
      console.log(`${c.ok ? 'ok  ' : 'OVER'} ${c.name}: ${c.actual} ${c.unit} (budget ${lim})${c.detail ? ` [${c.detail}]` : ''}`);
    }
    console.log(ok ? 'budgets: within budget' : 'budgets: OVER BUDGET');
  }
  process.exit(ok ? 0 : 1);
}

// Run as a script (realpath: a symlinked temp or home dir must still match).
if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) main(process.argv.slice(2));
