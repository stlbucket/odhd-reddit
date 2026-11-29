import { describe, expect, it } from 'vitest';
import { checkBlock, DIFFICULTIES } from '../recording';
import { SIM_VERSION } from '../runlog';
import { FILES, RECORDINGS } from './index';
import list from './index.json';

/**
 * The guard (issue #46): every recorded game shipped with the game still replays to the score and the fingerprint it
 * was recorded with. A change to the sim that fails this has changed how a recorded run plays out: either undo it,
 * or bump `SIM_VERSION` (runlog.ts) and, in the same commit, delete the recordings (a demo-handler run can be made
 * again with `pnpm recording:demo`; a person's cannot, so say how many were lost).
 */
describe('the recorded games', () => {
  it('lists every file once, and only files that are there', () => {
    const ids = RECORDINGS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.map((id) => `./${id}.json`).sort()).toEqual(Object.keys(FILES).sort());
    for (const r of RECORDINGS) expect(r.title.trim(), r.id).not.toBe('');
  });

  it('says how hard each one is, and not in its name (owner 2026-11-29)', () => {
    for (const e of list as { id: string; title: string; difficulty?: string }[]) {
      expect(DIFFICULTIES, e.id).toContain(e.difficulty);
      expect(e.title, e.id).not.toMatch(/\s-\s*(easy|medium|difficult)$/i); // (`Nice and Easy` is a name)
    }
  });

  it('has a game for Reddit\'s page to play: Pasture on the upright field (owner 2026-11-25: the one game he recorded, no others)', () => {
    expect(RECORDINGS.some((r) => r.log.mode === 'pasture' && r.log.upright)).toBe(true);
  });

  it.each(RECORDINGS.map((r) => [r.id, r] as const))('%s replays to its score and fingerprint', (_id, r) => {
    expect(r.log.simVersion).toBe(SIM_VERSION);
    const checked = checkBlock({ kind: r.kind, log: r.log, fingerprint: r.fingerprint, note: r.note });
    expect(checked.ok ? 'replays exactly' : checked.message).toBe('replays exactly');
  }, 60_000); // (a flock of 80 over a minute and a quarter takes several seconds while the other tests run)
});
