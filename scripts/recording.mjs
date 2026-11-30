// Recorded games (issue #46): the files under src/game/recordings/ and their index.
//
//   pnpm recording:add [file] [--title "…"] [--difficulty easy|medium|difficult] [--note "…"]
//   pnpm recording:add [file] --replace [id]                 the block takes the place of the listed game of its own
//                                                           course (mode, seed, field, flock), which keeps its id, its
//                                                           place, and its title and difficulty unless given here
//                                                           a block copied from the game's "capture last game" button,
//                                                           from a file or from standard input (paste, then Ctrl-D)
//   pnpm recording:demo --mode pasture --seed 7 [--upright] --title "…" [--max-seconds 240]
//                                                           a run of the demo handler, made here, added the same way
//   pnpm recording:tutorial [--lesson away-easy|come-by-walk-on|easy-does-it|nip-and-tuck|bull-stuff] --seed 7 [--upright] [--id tutorial-away-easy] [--dry-run]
//                                                           a tutorial, made here on its own board by its handler (`LESSONS`):
//                                                           away-easy on the Training Paddock, come-by-walk-on on the
//                                                           Training Field, easy-does-it on the Training Corners, nip-and-tuck on the Ram's Paddock,
//                                                           bull-stuff on the Bulls' Field.
//                                                           `--seeds 1-40 --dry-run` says how each seed goes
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

/** File a checked recording: `<id>.json` and a line in the index. Returns the id: made from `named` when given, else from the title. */
export function fileRecording(dir, recording, title, difficulty, named) {
  mkdirSync(dir, { recursive: true });
  const index = readIndex(dir);
  const same = index.find((e) => JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8')).fingerprint === recording.fingerprint && JSON.stringify(JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8')).log) === JSON.stringify(recording.log));
  if (same) throw new Error(`this game is already in the list as "${same.title}" (${same.id})`);
  const base = slug(named ?? title);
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
  if (args.replace !== undefined) return console.log(replaceRecording(g, dir, r, args, difficulty));
  const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : named ? named : `${r.log.mode} ${r.log.upright ? 'upright' : 'landscape'}, seed ${r.log.seed}`;
  const id = fileRecording(dir, r, title, difficulty);
  console.log(`added "${title}" as ${id}.json: ${difficulty ? `${difficulty}, ` : ''}${describe(g, r)}, fingerprint ${r.fingerprint} (replayed here to the same score and fingerprint)`);
}

/** A game's course: two games of one course are the same game, played twice. */
const courseOf = (log) => JSON.stringify([log.mode, log.seed, !!log.upright, log.sheep ?? null]);

/**
 * `--replace [id]`: put a checked recording in the place of a listed game of the same course, which keeps its id, its
 * place in the list, and its title and difficulty unless `--title` or `--difficulty` says another. With no id, the
 * listed game of that course is found; a game of another course is refused. Returns what to say.
 */
function replaceRecording(g, dir, r, args, difficulty) {
  const index = readIndex(dir);
  const read = (e) => JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8'));
  const same = index.filter((e) => courseOf(read(e).log) === courseOf(r.log));
  const course = `${r.log.mode}, seed ${r.log.seed}, ${r.log.upright ? 'upright' : 'landscape'} field`;
  let entry;
  if (typeof args.replace === 'string') {
    entry = index.find((e) => e.id === args.replace);
    if (!entry) throw new Error(`refused: no game "${args.replace}" in the list`);
    if (!same.includes(entry)) throw new Error(`refused: "${entry.title}" (${entry.id}) is another course, this game is ${course}`);
  } else {
    if (!same.length) throw new Error(`refused: no game in the list is on this course (${course}): add it without --replace`);
    if (same.length > 1) throw new Error(`refused: ${same.length} games in the list are on this course (${same.map((e) => e.id).join(', ')}): say which, --replace <id>`);
    entry = same[0];
  }
  const was = read(entry);
  if (was.fingerprint === r.fingerprint && JSON.stringify(was.log) === JSON.stringify(r.log)) throw new Error(`this game is already in the list as "${entry.title}" (${entry.id})`);
  writeFileSync(join(dir, `${entry.id}.json`), `${JSON.stringify(r)}\n`);
  if (typeof args.title === 'string' && args.title.trim()) entry.title = args.title.trim();
  if (args.difficulty !== undefined && difficulty) entry.difficulty = difficulty;
  writeFileSync(join(dir, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  return `replaced "${entry.title}" (${entry.id}.json), was ${g.recording.lengthOf(was.log.ticks)} with score ${was.log.claimed.score}: ${entry.difficulty ? `${entry.difficulty}, ` : ''}${describe(g, r)}, fingerprint ${r.fingerprint} (replayed here to the same score and fingerprint)`;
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

/** The middle of the sheep still on the field among `sheep`. */
const middle = (sheep) => {
  const left = sheep.filter((q) => !q.down && !q.through);
  return left.length ? { x: left.reduce((a, q) => a + q.pos.x, 0) / left.length, y: left.reduce((a, q) => a + q.pos.y, 0) / left.length } : null;
};

/** A run's strikes and panics so far. */
const tally = (sim) => ({ strikes: sim.run.strikes, panics: sim.run.panics });

/**
 * The tutorials' handlers (owner 2026-11-29), each on its own board, each a short list of commands and when to give them.
 * A handler is asked before every tick, `next(s, t)`, and answers the command to give now, or nothing; `t` is its own
 * memory. `wait`: the seconds before the first command and between a stay there and what follows it.
 *
 *   away-easy         the Training Paddock: away; stay there once the dog is behind the flock (the flock between him
 *                     and the gate, within `--behind` degrees of the line from the gate through the flock); easy;
 *                     then nothing, while the sheep go out of the gate.
 *   come-by-walk-on   the Training Field: come by; stay there once the two groups are moving toward one another (the
 *                     distance between their middles has closed by `--closed` px and is still closing) and the dog is
 *                     most of the way round them (within `--behind` degrees, 60, of behind: from his post by the gate
 *                     his first strides already close them a little); walk on, which pushes them to the gate.
 *   easy-does-it      the Training Corners: come by, at full pace, which panics the group he goes by first into a
 *                     strike; he stays on it until the other group starts to move (`--moved` px), then the arcade
 *                     pad's Easy (the gentle come by at half pace), and he goes by it without a panic; stay there once he has gone
 *                     the whole way round, behind the whole flock, within `--behind` degrees, 12; walk on (`--push`)
 *                     `wait` seconds, 2, later. `shows` refuses a seed that does not go that way.
 *   nip-and-tuck      the Ram's Paddock: come by, which the ram makes a stand-off of; the heel nip once the bar is
 *                     well into the nip zone; come by again a moment after it is over, to go on round them; walk on
 *                     once he is behind the whole flock. `shows` refuses a seed with more than the one nip, or a strike.
 *   bull-stuff        the Bulls' Field: come by (`--round`) at full pace; the arcade pad's Easy once he is close to the
 *                     first group (`--near` px, 150) and it has been moving (`--moved` px, 10) for `--hold` seconds,
 *                     0.75; come by again, full pace, once that corner is rounded (`--past` px, 10, beyond the group
 *                     along the far fence); Easy again once he is close to the second group and it has been moving
 *                     that long; then nothing, and no walk on at
 *                     all, until a bull turns a sheep aside. The recording ends `--after` seconds, 6, after that
 *                     (`until`: the game is not played out), and watched as a tutorial it ends at the bull and the
 *                     player has the dog (src/ui/replay.ts). `shows` refuses a seed where no bull is met after the
 *                     last easy, where one is met before it, or with a strike.
 */
const LESSONS = {
  'away-easy': {
    mode: 'tutorial',
    title: 'Tutorial - Away & Easy',
    note: 'made by pnpm recording:tutorial: away, stay there once behind the flock, easy',
    next(s, t, args) {
      const sim = s.sim;
      if (t.step === 0 && s.runTick >= t.wait) return (t.step = 1), 'away';
      if (t.step === 1) {
        const c = middle(sim.sheep);
        if (!c) return;
        const within = Math.cos((Number(args.behind ?? 12) * Math.PI) / 180);
        const dx = sim.dog.pos.x - c.x, dy = sim.dog.pos.y - c.y, gx = c.x - sim.gate.x, gy = c.y - sim.gate.y;
        if ((dx * gx + dy * gy) / (Math.hypot(dx, dy) * Math.hypot(gx, gy) || 1) >= within) return (t.step = 2), (t.at = s.runTick + t.wait), 'stay_there';
      } else if (t.step === 2 && s.runTick >= t.at) return (t.step = 3), 'easy';
    },
  },
  'come-by-walk-on': {
    mode: 'tutorial2',
    title: 'Tutorial - Come By & Walk On',
    note: 'made by pnpm recording:tutorial: come by, stay there once the two groups are moving toward one another, walk on',
    next(s, t, args) {
      const sim = s.sim;
      if (t.step === 0 && s.runTick >= t.wait) return (t.step = 1), 'come_by';
      if (t.step === 1) {
        // the two groups as they stood at the start: sheep 0-4 and 5-9
        const a = middle(sim.sheep.slice(0, 5)), b = middle(sim.sheep.slice(5));
        if (!a || !b) return;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        t.far = Math.max(t.far ?? d, d);
        const closing = t.was !== undefined && d < t.was;
        t.was = d;
        // …and the dog most of the way round: within `--behind` degrees of the line from the gate through the flock
        const c = middle(sim.sheep);
        const dx = sim.dog.pos.x - c.x, dy = sim.dog.pos.y - c.y, gx = c.x - sim.gate.x, gy = c.y - sim.gate.y;
        const round = (dx * gx + dy * gy) / (Math.hypot(dx, dy) * Math.hypot(gx, gy) || 1) >= Math.cos((Number(args.behind ?? 60) * Math.PI) / 180);
        if (closing && round && t.far - d >= Number(args.closed ?? 25)) return (t.step = 2), (t.at = s.runTick + t.wait), 'stay_there';
      } else if (t.step === 2 && s.runTick >= t.at) return (t.step = 3), 'walk_on';
    },
  },
  'easy-does-it': {
    mode: 'tutorial3',
    title: 'Tutorial - Easy Does It',
    note: 'made by pnpm recording:tutorial: come by at full pace past the first group, easy before the second, stay there once round behind them, and walk on two seconds later',
    next(s, t, args) {
      const sim = s.sim;
      // the two groups as they stood at the start: sheep 0-9 and 10-19
      const mids = [middle(sim.sheep.slice(0, 10)), middle(sim.sheep.slice(10))];
      const far = (m) => (m ? Math.hypot(sim.dog.pos.x - m.x, sim.dog.pos.y - m.y) : Infinity);
      t.stood ??= mids.map((m) => ({ ...m }));
      if (t.step === 0 && s.runTick >= t.wait) return (t.step = 1), 'come_by';
      if (t.step === 1) {
        // the group he goes by first: the one he is first within `--pass` px of
        if (t.first === undefined) { const g = [0, 1].find((i) => far(mids[i]) <= Number(args.pass ?? 150)); if (g !== undefined) t.first = g; return; }
        // …and he stays on the come by until the first group's strike is given and the other group starts to move (its
        // middle `--moved` px from where it stood: less is a ewe's own step as she grazes), then the easy, the arcade pad's Easy on a come by: the gentle flank at half pace
        const other = mids[1 - t.first];
        if (other && Math.hypot(other.x - t.stood[1 - t.first].x, other.y - t.stood[1 - t.first].y) >= Number(args.moved ?? 10) && sim.run.strikes > 0) return (t.step = 2), (t.atEasy = { ...tally(sim) }), ['come_by_easy', undefined, 1];
      } else if (t.step === 2) {
        // round the second group too, the whole of the come by, to behind the whole flock (within `--behind` degrees of the line from the gate through it): stay there
        const c = middle(sim.sheep);
        if (!c) return;
        const dx = sim.dog.pos.x - c.x, dy = sim.dog.pos.y - c.y, gx = c.x - sim.gate.x, gy = c.y - sim.gate.y;
        if ((dx * gx + dy * gy) / (Math.hypot(dx, dy) * Math.hypot(gx, gy) || 1) >= Math.cos((Number(args.behind ?? 12) * Math.PI) / 180)) return (t.step = 3), (t.atPush = { ...tally(sim) }), (t.at = s.runTick + t.wait), 'stay_there';
      } else if (t.step === 3 && s.runTick >= t.at) return (t.step = 4), String(args.push ?? 'walk_on'); // …and `wait` seconds, 2, later, the push
    },
    /** What the lesson is there to show: the first group's strike, and the second group left calm. A run that does not show it is no tutorial. */
    shows(s, t) {
      const end = tally(s.sim);
      const said = `${t.atEasy?.strikes} strike and ${t.atEasy?.panics} panics before the easy, ${t.atPush?.panics - t.atEasy?.panics} panics from the easy to the push, ${end.strikes} strikes and ${end.panics} panics at the end`;
      return { ok: t.atEasy?.strikes === 1 && t.atPush?.panics === t.atEasy.panics && end.strikes === 1, said };
    },
  },
  'nip-and-tuck': {
    mode: 'tutorial4',
    title: 'Tutorial - Nip and Tuck',
    note: 'made by pnpm recording:tutorial: come by into the ram, the heel nip on the green, come by again round behind them, walk on',
    next(s, t, args) {
      const sim = s.sim;
      const so = sim.standoff;
      if (t.step === 0 && s.runTick >= t.wait) return (t.step = 1), 'come_by';
      // the ram faces him: the heel nip once the bar is well into the nip zone, as the demo handler gives it (sim/auto.ts)
      if (so && so.phase === 'bar' && !t.nipped?.has(so) && sim.standoffValue() >= (sim.p.standoffNipAt + 100) / 2) return (t.nipped ??= new Set()).add(so), (t.nips = (t.nips ?? 0) + 1), 'nip';
      // the stand-off is over and the dog is left standing where he bit: come by again, a moment later, to go on round them
      if (t.step === 1 && t.nips && !so) return (t.step = 2), (t.at = s.runTick + t.wait), undefined;
      if (t.step === 2 && !so && s.runTick >= t.at) return (t.step = 3), 'come_by';
      if (t.step === 3 && !so) {
        // …and once he is behind the whole flock (within `--behind` degrees of the line from the gate through it), the push
        const c = middle(sim.sheep);
        if (!c) return;
        const dx = sim.dog.pos.x - c.x, dy = sim.dog.pos.y - c.y, gx = c.x - sim.gate.x, gy = c.y - sim.gate.y;
        if ((dx * gx + dy * gy) / (Math.hypot(dx, dy) * Math.hypot(gx, gy) || 1) >= Math.cos((Number(args.behind ?? 30) * Math.PI) / 180)) return (t.step = 4), String(args.push ?? 'walk_on');
      }
    },
    /** What the lesson is there to show: one stand-off, met on the come by, and won with the nip. */
    shows(s, t) {
      const end = tally(s.sim);
      return { ok: t.nips === 1 && end.strikes === 0, said: `${t.nips ?? 0} nips, ${end.strikes} strikes and ${end.panics} panics at the end` };
    },
  },
  'bull-stuff': {
    mode: 'tutorial5',
    title: 'Tutorial - Bull Stuff',
    note: 'made by pnpm recording:tutorial: come by, easy once the first group moves, come by again past its corner, easy once the second group moves, and then nothing until a bull turns a sheep aside',
    next(s, t, args) {
      const sim = s.sim;
      // a sheep is inside the room the flock gives a bull, where he turns it aside (playback.ts `met`): what the lesson is there to show
      const room = sim.p.r_obstacle + sim.p.bullBerth;
      if (!t.met && sim.sheep.some((q) => !q.through && !q.down && sim.bulls.some((b) => Math.hypot(q.pos.x - b.x, q.pos.y - b.y) < b.r + room))) { t.met = s.runTick; t.metStep = t.step; }
      // the two groups as they stood at the start: sheep 0-9 and 10-19
      const mids = [middle(sim.sheep.slice(0, 10)), middle(sim.sheep.slice(10))];
      const dog = sim.dog.pos;
      const far = (m) => (m ? Math.hypot(dog.x - m.x, dog.y - m.y) : Infinity);
      t.stood ??= mids.map((m) => ({ ...m }));
      const round = String(args.round ?? 'come_by');
      const easy = [`${round}_easy`, undefined, 1]; // the arcade pad's Easy on the flank he is on: half pace
      // he is close to group `g` (`--near` px of its middle) and it is moving for him (its middle `--moved` px from where it stood at `from`)
      const works = (g, from) => mids[g] && far(mids[g]) <= Number(args.near ?? 150) && Math.hypot(mids[g].x - from.x, mids[g].y - from.y) >= Number(args.moved ?? 10);
      // …and `--hold` seconds, 0.75, more: a bit after they start to move, not the moment they do
      const held = (now) => { if (now) t.due ??= s.runTick + Math.round(Number(args.hold ?? 0.75) * 60); return t.due !== undefined && s.runTick >= t.due; };
      if (t.step === 0 && s.runTick >= t.wait) return (t.step = 1), round;
      if (t.step === 1) {
        // the group he comes to first: the one he is first within `--near` px of; easy once it moves
        if (t.first === undefined) { const g = [0, 1].find((i) => far(mids[i]) <= Number(args.near ?? 150)); if (g !== undefined) t.first = g; }
        if (t.first !== undefined && held(works(t.first, t.stood[t.first]))) return (t.step = 2), (t.due = undefined), easy;
      } else if (t.step === 2) {
        // the first corner is rounded: along the far fence, from where the first group stood toward where the other did, he is `--past` px, 10, beyond the first group
        const a = t.stood[t.first], b = t.stood[1 - t.first], m = mids[t.first] ?? a;
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        if (((dog.x - m.x) * (b.x - a.x) + (dog.y - m.y) * (b.y - a.y)) / len >= Number(args.past ?? 10)) return (t.step = 3), (t.from = { ...(mids[1 - t.first] ?? b) }), round;
      } else if (t.step === 3) {
        // close to the sheep again, the second group, and they are moving: easy
        if (held(works(1 - t.first, t.from))) return (t.step = 4), (t.atEasy = s.runTick), easy;
      }
    },
    /** The recording ends `--after` seconds, 6, after the bull is met: watched as a tutorial it ends at the bull (src/ui/replay.ts), and nothing after it is seen. */
    until(s, t, args) {
      return !!t.met && s.runTick >= t.met + Math.round(Number(args.after ?? 6) * 60);
    },
    /** What the lesson is there to show: a bull turns a sheep aside after the last command, not before it. A strike has no stop here, but a seed with one is refused. */
    shows(s, t) {
      const end = tally(s.sim);
      // the bulls are laid for a come by: the group he comes to second stands diagonally opposite the first bull's corner (flock.ts CROSS_BULLS)
      const gt = s.sim.gate, side = (m) => (m.x - gt.x) * gt.tx + (m.y - gt.y) * gt.ty;
      const laid = t.first !== undefined && side(t.stood[t.first]) > side(t.stood[1 - t.first]);
      return { ok: !!t.met && t.metStep === 4 && end.strikes === 0 && laid, said: `${laid ? '' : 'THE BULLS ARE LAID FOR THE OTHER WAY ROUND, '}${t.met ? (t.metStep === 4 ? `met a bull ${((t.met - t.atEasy) / 60).toFixed(1)} s after the last easy` : `met a bull at step ${t.metStep}, ${(t.met / 60).toFixed(1)} s in`) : 'met no bull'}, ${end.strikes} strikes and ${end.panics} panics at the end` };
    },
  },
};

async function tutorial(args) {
  const dir = args.dir ? resolve(args.dir) : DIR;
  const g = await game();
  const lesson = LESSONS[String(args.lesson ?? 'away-easy')];
  if (!lesson) throw new Error(`--lesson is one of ${Object.keys(LESSONS).join(', ')}`);
  const max = Math.round(Number(args['max-seconds'] ?? 120) * 60);
  // --seeds 1-40 with --dry-run: a line for each seed, to pick one from
  const range = typeof args.seeds === 'string' ? args.seeds.split('-').map(Number) : null;
  const seeds = range ? Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i) : [Number(args.seed ?? 1) >>> 0];
  if (range && !args['dry-run']) throw new Error('--seeds only with --dry-run');
  for (const seed of seeds) {
    const s = new g.session.Session(lesson.mode, seed, !!args.upright);
    const t = { step: 0, wait: Math.round(Number(args.wait ?? 2) * 60) };
    s.issue('that_ll_do'); // as the page gives when a game opens (src/ui/app.ts `startMode`)
    // a lesson with an `until` ends its recording there, the game not played out
    while (!s.lastRun && s.runTick < max && !lesson.until?.(s, t, args)) {
      const cmd = lesson.next(s, t, args);
      if (cmd === 'nip') s.heelNip(); // the nip is a button of its own, not a command
      else if (cmd) s.issue(...[cmd].flat()); // a command, or [command, flavour, pace] as the arcade pad's Easy sends it
      if (args.trace && s.runTick % 30 === 0) {
        const at = (m) => (m ? `${Math.round(m.x)},${Math.round(m.y)}` : 'out');
        const n = s.sim.sheep.length / 2;
        console.log(`${(s.runTick / 60).toFixed(1)}s dog ${at(s.sim.dog.pos)} ${s.sim.dog.command}${s.sim.dog.pace ? ` pace ${s.sim.dog.pace}` : ''}${s.sim.standoff ? ` STANDOFF ${s.sim.standoff.phase} ${Math.round(s.sim.standoffValue())}` : ''} | a ${at(middle(s.sim.sheep.slice(0, n)))} b ${at(middle(s.sim.sheep.slice(n)))} | strikes ${s.sim.run.strikes} panics ${s.sim.run.panics} panicking ${s.sim.sheep.filter((q) => q.panic).length} out ${s.sim.sheep.filter((q) => q.through).length} step ${t.step}`);
      }
      s.runTicks(1);
    }
    const run = s.lastRun ?? (lesson.until?.(s, t, args) ? s.runNow() : null);
    if (!run) {
      if (range) { console.log(`seed ${seed}: not ${lesson.until ? 'there' : 'out'} in ${max / 60} s (step ${t.step})`); continue; }
      throw new Error(`${lesson.until ? 'the lesson was not shown on' : 'the sheep were not out of'} ${lesson.mode} seed ${seed} in ${max / 60} s (step ${t.step}): try another seed`);
    }
    const r = g.recording.recordingOf(run, lesson.note);
    const c = r.log.claimed;
    const shows = lesson.shows ? lesson.shows(s, t) : { ok: true, said: '' };
    if (args['dry-run']) { console.log(`${describe(g, r)}, ${c.penned} out, ${c.won ? 'won' : c.bust ? 'BUST' : 'not won'}${shows.said ? `, ${shows.ok ? 'shows it' : 'DOES NOT SHOW IT'} (${shows.said})` : ''}: ${JSON.stringify(r.log.inputs)}`); continue; }
    if (!shows.ok) throw new Error(`${lesson.mode} seed ${seed} does not show the lesson (${shows.said}): try another seed`);
    if (!c.won && !lesson.until) throw new Error(`${lesson.mode} seed ${seed} was not won (${c.penned} out${c.bust ? ', bust' : ''}): try another seed`);
    const checked = g.recording.checkBlock(JSON.parse(JSON.stringify(r)));
    if (!checked.ok) throw new Error(`refused: ${checked.message}`);
    const title = typeof args.title === 'string' ? args.title : lesson.title;
    const id = fileRecording(dir, checked.recording, title, difficultyOf(g, args) ?? 'tutorial', typeof args.id === 'string' ? args.id : undefined);
    console.log(`added "${title}" as ${id}.json: ${describe(g, r)}, fingerprint ${r.fingerprint}`);
  }
}

async function list(args) {
  const dir = args.dir ? resolve(args.dir) : DIR;
  const g = await game();
  for (const e of readIndex(dir)) console.log(`${e.id}: "${e.title}"${e.difficulty ? ` (${e.difficulty})` : ''}: ${describe(g, JSON.parse(readFileSync(join(dir, `${e.id}.json`), 'utf8')))}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const run = { add, demo, tutorial, list }[cmd];
  if (!run) {
    console.error('usage: node scripts/recording.mjs add [file] --title "…" [--difficulty easy|medium|difficult] | demo --mode pasture --seed 7 [--upright] --title "…" | tutorial --seed 7 [--upright] | list');
    process.exit(2);
  }
  run(parseArgs(rest)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
