// Recorded games (issue #46): the files under src/game/recordings/ and their index.
//
//   pnpm recording:add [file] [--title "…"] [--difficulty easy|medium|difficult] [--note "…"]
//                                                           a block copied from the game's "capture last game" button,
//                                                           from a file or from standard input (paste, then Ctrl-D)
//   pnpm recording:demo --mode pasture --seed 7 [--upright] --title "…" [--max-seconds 240]
//                                                           a run of the demo handler, made here, added the same way
//   pnpm recording:list                                     what is in the list
//
// A block is added only when it is a recording of the current SIM_VERSION whose replay, made here in Node, comes to
// the score it claims and to its fingerprint (src/game/recording.ts `checkRecording`). The game's own TypeScript does
// the checking, loaded through Vite, so there is one copy of the rules.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(root, 'src', 'game', 'recordings');

/** `--name value` and `--flag` after the positionals. */
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) out._.push(a);
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) out[a.slice(2)] = argv[++i];
    else out[a.slice(2)] = true;
  }
  return out;
}

export const slug = (title) =>
  title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'recording';

/** The game's modules, as Node can run them. */
async function game() {
  const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const [recording, session] = await Promise.all([server.ssrLoadModule('/src/game/recording.ts'), server.ssrLoadModule('/src/game/session.ts')]);
    return { recording, session };
  } finally {
    await server.close();
  }
}

/** `--difficulty`, when given: one of the three the game knows (src/game/recording.ts `DIFFICULTIES`). Else what the block's player said, `said`. */
const difficultyOf = (g, args, said) => {
  if (args.difficulty === undefined) return said;
  if (!g.recording.isDifficulty(args.difficulty)) throw new Error(`--difficulty is one of ${g.recording.DIFFICULTIES.join(', ')}`);
  return args.difficulty;
};

const readIndex = (dir) => (existsSync(join(dir, 'index.json')) ? JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) : []);

/** File a checked recording: `<id>.json` and a line in the index. Returns the id. */
export function fileRecording(dir, recording, title, difficulty) {
  mkdirSync(dir, { recursive: true });
  const index = readIndex(dir);
  const same = index.find((e) => JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8')).fingerprint === recording.fingerprint && JSON.stringify(JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8')).log) === JSON.stringify(recording.log));
  if (same) throw new Error(`this game is already in the list as "${same.title}" (${same.id})`);
  const base = slug(title);
  let id = base;
  for (let n = 2; id === 'index' || index.some((e) => e.id === id) || existsSync(join(dir, `${id}.json`)); n++) id = `${base}-${n}`;
  writeFileSync(join(dir, `${id}.json`), `${JSON.stringify(recording)}\n`);
  index.push(difficulty ? { id, title, difficulty } : { id, title });
  writeFileSync(join(dir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  return id;
}

const describe = (g, r) => `${r.log.mode}, seed ${r.log.seed}, ${r.log.upright ? 'upright' : 'landscape'} field, ${g.recording.lengthOf(r.log.ticks)}, ${r.log.inputs.length} inputs, score ${r.log.claimed.score}${r.log.demo ? ', demo handler' : ''}, lead-in ${leadIn(g, r)}`;
/** How long the game runs before its first command: a demo or a tutorial skips all of it but two seconds (src/game/playback.ts `LEAD_TICKS`). */
const leadIn = (g, r) => {
  const first = g.recording.firstCommandAt(r.log);
  return first < 0 ? 'none (no commands)' : `${(first / 60).toFixed(1)} s`;
};

async function readStdin() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function add(args) {
  const dir = args.dir ? resolve(args.dir) : DIR;
  const text = args._[0] ? readFileSync(resolve(args._[0]), 'utf8') : await readStdin();
  const g = await game();
  const checked = g.recording.checkRecording(text);
  if (!checked.ok) throw new Error(`refused: ${checked.message}`);
  // the name its player gave it in the capture popup: the title unless --title says another. The same for how hard it is. The filed game has neither (the index does)
  const { title: named, difficulty: said, ...r } = checked.recording;
  const difficulty = difficultyOf(g, args, said);
  if (said) console.log(`its player says it is: ${said}`);
  if (typeof args.note === 'string') r.note = args.note;
  if (named) console.log(`named by its player: "${named}"`);
  const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : named ? named : `${r.log.mode} ${r.log.upright ? 'upright' : 'landscape'}, seed ${r.log.seed}`;
  const id = fileRecording(dir, r, title, difficulty);
  console.log(`added "${title}" as ${id}.json: ${difficulty ? `${difficulty}, ` : ''}${describe(g, r)}, fingerprint ${r.fingerprint} (replayed here to the same score and fingerprint)`);
}

async function demo(args) {
  const dir = args.dir ? resolve(args.dir) : DIR;
  const g = await game();
  const mode = String(args.mode ?? 'pasture');
  const seed = Number(args.seed ?? 1) >>> 0;
  const s = new g.session.Session(mode, seed, !!args.upright);
  s.setDemo(true);
  const max = Math.round(Number(args['max-seconds'] ?? 240) * 60);
  while (!s.lastRun && s.runTick < max) s.runTicks(1);
  if (!s.lastRun) throw new Error(`the demo handler did not finish ${mode} seed ${seed} in ${max / 60} s: try another seed or a larger --max-seconds`);
  const r = g.recording.recordingOf(s.lastRun, 'made by pnpm recording:demo: the demo handler, not a person');
  if (args['dry-run']) return console.log(describe(g, r));
  const checked = g.recording.checkBlock(JSON.parse(JSON.stringify(r)));
  if (!checked.ok) throw new Error(`refused: ${checked.message}`);
  const title = typeof args.title === 'string' ? args.title : `Demo: ${mode} ${args.upright ? 'upright' : 'landscape'}, seed ${seed}`;
  const id = fileRecording(dir, checked.recording, title, difficultyOf(g, args));
  console.log(`added "${title}" as ${id}.json: ${describe(g, r)}, fingerprint ${r.fingerprint}`);
}

async function list(args) {
  const dir = args.dir ? resolve(args.dir) : DIR;
  const g = await game();
  for (const e of readIndex(dir)) console.log(`${e.id}: "${e.title}"${e.difficulty ? ` (${e.difficulty})` : ''}: ${describe(g, JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8')))}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const run = { add, demo, list }[cmd];
  if (!run) {
    console.error('usage: node scripts/recording.mjs add [file] --title "…" [--difficulty easy|medium|difficult] | demo --mode pasture --seed 7 [--upright] --title "…" | list');
    process.exit(2);
  }
  run(parseArgs(rest)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
