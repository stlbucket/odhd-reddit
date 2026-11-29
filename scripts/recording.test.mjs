import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { parseArgs, slug } from './recording.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const script = join(root, 'scripts', 'recording.mjs');
const shipped = join(root, 'src', 'game', 'recordings', 'nice-and-easy.json');
const dir = mkdtempSync(join(tmpdir(), 'odhd-recordings-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (args, input) => spawnSync(process.execPath, [script, ...args, '--dir', dir], { input, encoding: 'utf8', cwd: root });

describe('pnpm recording:add', () => {
  it('reads its arguments and names the file after the title', () => {
    expect(parseArgs(['a.json', '--title', 'My game', '--upright'])).toEqual({ _: ['a.json'], title: 'My game', upright: true });
    expect(slug('Kevin: Pasture, 2nd try!')).toBe('kevin-pasture-2nd-try');
    expect(slug('…')).toBe('recording');
  });

  it('files a block under the name its player gave it, unless --title says another, and keeps the name out of the filed game', () => {
    const block = JSON.parse(readFileSync(shipped, 'utf8'));
    const named = JSON.stringify({ ...block, title: '  Trial Champion-0:33 ' });
    const own = mkdtempSync(join(tmpdir(), 'odhd-recordings-named-'));
    try {
      const added = spawnSync(process.execPath, [script, 'add', '--dir', own], { input: named, encoding: 'utf8', cwd: root });
      expect(added.stderr).toBe('');
      expect(added.stdout).toMatch(/named by its player: "Trial Champion-0:33"/);
      expect(JSON.parse(readFileSync(join(own, 'index.json'), 'utf8'))).toEqual([{ id: 'trial-champion-0-33', title: 'Trial Champion-0:33' }]);
      expect(JSON.parse(readFileSync(join(own, 'trial-champion-0-33.json'), 'utf8'))).toEqual(block);
    } finally {
      rmSync(own, { recursive: true, force: true });
    }
  });

  it('files a game with how hard it is, --difficulty, and refuses a difficulty the game does not know', () => {
    const block = readFileSync(shipped, 'utf8');
    const own = mkdtempSync(join(tmpdir(), 'odhd-recordings-hard-'));
    try {
      const wrong = spawnSync(process.execPath, [script, 'add', '--dir', own, '--title', 'Hard', '--difficulty', 'hard'], { input: block, encoding: 'utf8', cwd: root });
      expect(wrong.status).toBe(1);
      expect(wrong.stderr).toMatch(/--difficulty is one of easy, medium, difficult/);
      const added = spawnSync(process.execPath, [script, 'add', '--dir', own, '--title', 'Hard', '--difficulty', 'difficult'], { input: block, encoding: 'utf8', cwd: root });
      expect(added.stderr).toBe('');
      expect(JSON.parse(readFileSync(join(own, 'index.json'), 'utf8'))).toEqual([{ id: 'hard', title: 'Hard', difficulty: 'difficult' }]);
      expect(execFileSync(process.execPath, [script, 'list', '--dir', own], { encoding: 'utf8', cwd: root })).toMatch(/hard: "Hard" \(difficult\)/);
      expect(JSON.parse(readFileSync(join(own, 'hard.json'), 'utf8'))).toEqual(JSON.parse(block));
      // what its player picked in the capture popup, the block's own `difficulty`, when no --difficulty says another
      const other = JSON.parse(block);
      rmSync(own, { recursive: true, force: true });
      const said = spawnSync(process.execPath, [script, 'add', '--dir', own, '--title', 'Said'], { input: JSON.stringify({ ...other, difficulty: 'medium' }), encoding: 'utf8', cwd: root });
      expect(said.stdout).toMatch(/its player says it is: medium/);
      expect(JSON.parse(readFileSync(join(own, 'index.json'), 'utf8'))).toEqual([{ id: 'said', title: 'Said', difficulty: 'medium' }]);
      expect(JSON.parse(readFileSync(join(own, 'said.json'), 'utf8'))).toEqual(other);
    } finally {
      rmSync(own, { recursive: true, force: true });
    }
  }, 60_000);

  it('files a pasted block that replays, and refuses an altered one, a repeat and a cut one', () => {
    const block = readFileSync(shipped, 'utf8');
    // pasted on standard input, with what a console puts round it
    const added = run(['add', '--title', 'A pasted game'], `[replay] ${block}`);
    expect(added.stderr).toBe('');
    expect(added.stdout).toMatch(/added "A pasted game" as a-pasted-game\.json: pasture, seed 568224, upright field/);
    expect(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))).toEqual([{ id: 'a-pasted-game', title: 'A pasted game' }]);
    expect(JSON.parse(readFileSync(join(dir, 'a-pasted-game.json'), 'utf8'))).toEqual(JSON.parse(block));

    const altered = JSON.parse(block);
    altered.log.claimed.score += 1000;
    const file = join(dir, 'altered.txt');
    writeFileSync(file, JSON.stringify(altered));
    const refused = run(['add', file, '--title', 'Altered']);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toMatch(/refused: the replay scored/);

    expect(run(['add', '--title', 'Again'], block).stderr).toMatch(/already in the list as "A pasted game"/);
    expect(run(['add', '--title', 'Cut'], block.slice(0, 200)).stderr).toMatch(/refused: /);
    expect(readdirSync(dir).sort()).toEqual(['a-pasted-game.json', 'altered.txt', 'index.json']);
    expect(execFileSync(process.execPath, [script, 'list', '--dir', dir], { encoding: 'utf8', cwd: root })).toMatch(/a-pasted-game: "A pasted game"/);

    // --replace: only a game of the same course, and not the same game again
    expect(run(['add', '--replace'], block).stderr).toMatch(/already in the list as "A pasted game"/);
    expect(run(['add', '--replace', 'nobody'], block).stderr).toMatch(/refused: no game "nobody"/);
    const elsewhere = readFileSync(join(root, 'src', 'game', 'recordings', 'tutorial-away-easy.json'), 'utf8');
    expect(run(['add', '--replace'], elsewhere).stderr).toMatch(/refused: no game in the list is on this course/);
    expect(run(['add', '--replace', 'a-pasted-game'], elsewhere).stderr).toMatch(/is another course/);
    expect(JSON.parse(readFileSync(join(dir, 'a-pasted-game.json'), 'utf8'))).toEqual(JSON.parse(block));
  }, 60_000);
});
